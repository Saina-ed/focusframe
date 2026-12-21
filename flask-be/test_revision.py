import json
import os
import unittest
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import MagicMock, patch
from uuid import UUID

from app import app, generate_token


class RevisionRoutesTest(unittest.TestCase):
    def setUp(self):
        env = patch.dict(os.environ, {"JWT_SECRET": "test-secret-for-local-tests-only-123"})
        env.start()
        self.addCleanup(env.stop)
        self.enterContext(patch("app.session_is_current", return_value=True))
        self.client = app.test_client()
        self.headers = {
            "Accept": "application/json",
            "Authorization": f"Bearer {generate_token(1, 'student@example.com')}",
        }

    def test_partly_rating_is_saved_with_existing_ratings(self):
        workspace = {"confidence": {"note-0": "know"}}
        conn = MagicMock()
        selected, updated = MagicMock(), MagicMock()
        selected.fetchone.return_value = {
            "title": "Energy", "workspace": workspace, "total_notes": 2, "completed_notes": 1,
        }
        updated.fetchone.return_value = {"id": 42, "workspace": workspace}
        conn.execute.side_effect = [selected, updated]

        with patch("app.get_neon_db") as db:
            db.return_value.__enter__.return_value = conn
            response = self.client.patch(
                "/notes/42", json={"confidence": {"note-1": "partly"}}, headers=self.headers
            )

        self.assertEqual(response.status_code, 200)
        saved = conn.execute.call_args.args[1][1].obj
        self.assertEqual(saved["confidence"], {"note-0": "know", "note-1": "partly"})

    def test_question_count_and_difficulty_and_legacy_default(self):
        for options, count in (({"count": 5, "difficulty": "Harder"}, 5), ({}, 3)):
            with self.subTest(options=options), patch("app.generate_content") as generate:
                questions = [
                    {"question": f"Question {i}?", "options": ["a", "b", "c", "d"], "correct_answer": "a"}
                    for i in range(count)
                ]
                generate.return_value = SimpleNamespace(choices=[
                    SimpleNamespace(message=SimpleNamespace(content=json.dumps(questions)))
                ])
                response = self.client.post(
                    "/generate-questions",
                    json={"context": "Energy cannot be created or destroyed.", **options},
                    headers=self.headers,
                )
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.json, questions)
                prompt = generate.call_args.args[0]
                self.assertIn(f"Generate exactly {count}", prompt)
                if options:
                    self.assertIn("apply ideas in a simple scenario", prompt)

    def test_invalid_question_options_are_rejected_before_generation(self):
        with patch("app.generate_content") as generate:
            for options in ({"count": 0}, {"count": 31}, {"count": True}, {"difficulty": ["Harder"]}):
                with self.subTest(options=options):
                    response = self.client.post(
                        "/generate-questions",
                        json={"context": "Energy.", **options},
                        headers=self.headers,
                    )
                    self.assertEqual(response.status_code, 400)
            generate.assert_not_called()

    def test_questions_follow_the_requested_idea_order(self):
        first = {"question": "What stores energy?", "options": ["a", "b", "c", "d"], "correct_answer": "a", "idea": 1}
        second = {**first, "question": "How is energy transferred?", "idea": 2}
        with patch("app.generate_content") as generate:
            def model_output(questions):
                return SimpleNamespace(choices=[SimpleNamespace(
                    message=SimpleNamespace(content=json.dumps(questions))
                )])
            generate.side_effect = [model_output([first, second]), model_output([first, first])]
            payload = {"context": "Idea 1: Stores. Idea 2: Transfers.", "count": 2, "idea_sequence": [1, 2]}
            accepted = self.client.post("/generate-questions", json=payload, headers=self.headers)
            rejected = self.client.post("/generate-questions", json=payload, headers=self.headers)
        self.assertEqual(accepted.json, [first, second])
        self.assertEqual(rejected.status_code, 502)

    def test_generated_notes_fall_back_to_source_excerpts_when_the_model_adds_facts(self):
        source = "Photosynthesis uses chlorophyll to make glucose. It requires sunlight and water."
        with patch("app.get_neon_db") as db, patch("app.generate_content") as generate:
            conn = db.return_value.__enter__.return_value
            conn.execute.return_value.fetchone.return_value = {"id": 42}
            generate.return_value = SimpleNamespace(choices=[SimpleNamespace(
                message=SimpleNamespace(content=json.dumps([
                    {"title": "Photosynthesis", "content": ["The light reactions release oxygen."]},
                ]))
            )])
            response = self.client.post("/generate-notes", json={"query": source}, headers=self.headers)
        self.assertEqual(response.status_code, 201)
        notes = conn.execute.call_args.args[1][3].obj
        self.assertEqual(len(notes), 1)
        self.assertEqual(" ".join(notes[0]["content"]), source)

    def test_recall_feedback_grades_the_saved_note_and_saves_one_attempt(self):
        note = {"title": "Energy", "content": ["Energy is conserved.", "Energy can be transferred."]}
        attempt_id = UUID("11111111-1111-4111-8111-111111111111")
        answer = "Energy is conserved."
        payload = {"note_id": "note-0", "answer": answer, "attempt_id": str(attempt_id)}
        feedback = {"correct": [note["content"][0]], "missed": [note["content"][1]], "misconceptions": []}
        saved = {
            "id": attempt_id, "note_id": "note-0", "answer": answer,
            "feedback": feedback, "created_at": datetime(2026, 1, 1, tzinfo=timezone.utc),
        }
        with patch("app.get_neon_db") as db, patch("app.generate_content") as generate:
            conn = db.return_value.__enter__.return_value
            conn.execute.return_value.fetchone.side_effect = [
                {"note": note, "id": None}, {"note": note}, saved, {"note": note, **saved},
            ]
            generate.return_value = SimpleNamespace(choices=[
                SimpleNamespace(message=SimpleNamespace(content=json.dumps(feedback)))
            ])
            response = self.client.post("/notes/42/recall-feedback", json=payload, headers=self.headers)
            retry = self.client.post("/notes/42/recall-feedback", json=payload, headers=self.headers)

        self.assertEqual(response.status_code, 201)
        self.assertEqual(retry.status_code, 200)
        self.assertEqual(response.json, retry.json)
        self.assertEqual(response.json["score"], 50)
        self.assertEqual(response.json["feedback"], feedback)
        generate.assert_called_once()
        self.assertEqual(json.loads(generate.call_args.args[1]), {"note": note, "answer": answer})
        initial, _, insert, update, _ = [call.args for call in conn.execute.call_args_list]
        self.assertEqual(initial[1], (0, attempt_id, 42, 1))
        self.assertEqual(insert[1][:4], (42, attempt_id, "note-0", answer))
        self.assertEqual(update[1][0].obj, {"note-0": {"score": 50, "createdAt": "2026-01-01T00:00:00+00:00"}})

    def test_recall_checks_ownership_before_grading(self):
        with patch("app.get_neon_db") as db, patch("app.generate_content") as generate:
            conn = db.return_value.__enter__.return_value
            conn.execute.return_value.fetchone.return_value = None
            response = self.client.post(
                "/notes/42/recall-feedback",
                json={"note_id": "note-0", "answer": "Energy is conserved."},
                headers=self.headers,
            )
        self.assertEqual(response.status_code, 404)
        self.assertEqual(conn.execute.call_args.args[1][-2:], (42, 1))
        generate.assert_not_called()


if __name__ == "__main__":
    unittest.main()
