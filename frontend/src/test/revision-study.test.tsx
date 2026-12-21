import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { focusApi } from "@/features/focus/api";
import { sampleDocuments, type Note } from "@/features/focus/model";
import { RevisionStudy } from "@/features/focus/revision-study";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderRevision(signedIn = false, doc = sampleDocuments()[0]!) {
  const onViewed = vi.fn();
  const setConfidence = vi.fn();
  render(
    <RevisionStudy
      doc={doc}
      cue="none"
      tracking={false}
      signedIn={signedIn}
      checkRecall={(note: Note, answer, id) => focusApi.recallFeedback(doc.id, note.id, answer, id)}
      onIdeaChange={() => {}}
      onViewed={onViewed}
      dismissCue={() => {}}
      setConfidence={setConfidence}
    />,
  );
  return { doc, onViewed, setConfidence };
}

describe("Revision study", () => {
  it("counts the first revealed note and saves the Partly rating", () => {
    const { doc, onViewed, setConfidence } = renderRevision();

    fireEvent.click(screen.getByRole("button", { name: "Show me the note" }));
    fireEvent.click(screen.getByRole("button", { name: /Partly Comes back soon/ }));

    expect(onViewed).toHaveBeenCalledExactlyOnceWith(0);
    expect(setConfidence).toHaveBeenCalledExactlyOnceWith(doc.notes[0]!.id, "partly");
  });

  it("shows saved recall feedback and retries the same attempt after a service error", async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(Response.json({ error: "Try again shortly." }, { status: 502 }))
      .mockResolvedValueOnce(
        Response.json({
          score: 50,
          feedback: {
            correct: ["Light is converted to chemical energy."],
            missed: ["Glucose stores the energy."],
            misconceptions: [],
          },
        }),
      );
    vi.stubGlobal("fetch", fetch);
    const { doc, onViewed, setConfidence } = renderRevision(true, {
      ...sampleDocuments()[0]!,
      id: "42",
    });
    const answer = "Light is converted to chemical energy.";
    const check = screen.getByRole("button", { name: "Check my answer" });
    fireEvent.change(screen.getByRole("textbox", { name: "Your answer" }), {
      target: { value: answer },
    });
    fireEvent.click(check);
    await screen.findByRole("alert");
    expect(screen.getByRole("textbox", { name: "Your answer" })).toHaveValue(answer);
    fireEvent.click(check);

    expect(await screen.findByRole("heading", { name: "What you got right" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "What you missed" })).toBeInTheDocument();
    expect(screen.getByText("Glucose stores the energy.")).toBeInTheDocument();
    expect(onViewed).toHaveBeenCalledExactlyOnceWith(0);
    expect(setConfidence).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Partly Comes back soon/ }));
    expect(setConfidence).toHaveBeenCalledExactlyOnceWith(doc.notes[0]!.id, "partly");
    expect(fetch).toHaveBeenCalledTimes(2);
    const [path, request] = fetch.mock.calls[0]!;
    expect(path).toBe("/api/notes/42/recall-feedback");
    expect(JSON.parse(request?.body as string)).toMatchObject({
      note_id: doc.notes[0]!.id,
      answer,
      attempt_id: expect.any(String),
    });
    expect(fetch.mock.calls[1]![1]?.body).toBe(request?.body);
  });

  it("uses scores for unrated ideas and honors a student's saved rating", () => {
    const doc = sampleDocuments()[1]!;
    const score = (value: number) => ({ score: value, createdAt: "2026-01-01T00:00:00Z" });
    renderRevision(false, {
      ...doc,
      recall: { "note-0": score(100), "note-1": score(40), "note-2": score(0) },
      confidence: { "note-2": "know" },
    });

    expect(screen.getByRole("heading", { name: doc.notes[1]!.title })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /The nucleus Got it/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
    expect(screen.getByRole("heading", { name: doc.notes[3]!.title })).toBeInTheDocument();
  });

  it("requests the chosen count and difficulty for account multiple choice", async () => {
    const fetch = vi.fn(async () =>
      Response.json(
        Array.from({ length: 5 }, (_, i) => ({
          question: `Practice question ${i + 1}?`,
          idea: i + 1,
          options: ["A", "B", "C", "D"],
          correct_answer: "A",
        })),
      ),
    );
    vi.stubGlobal("fetch", fetch);
    renderRevision(true);

    fireEvent.click(screen.getByRole("button", { name: /Practice questions/ }));
    fireEvent.click(screen.getByRole("button", { name: "Generate questions" }));
    fireEvent.click(screen.getByRole("button", { name: "Harder" }));
    fireEvent.click(screen.getByRole("button", { name: "Multiple choice" }));
    fireEvent.click(screen.getByRole("button", { name: "Generate 5 questions" }));

    await screen.findByRole("heading", { name: "Practice question 1?" });
    expect(screen.getByText("Practice · Question 1 of 5")).toBeInTheDocument();
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        "/api/generate-questions",
        expect.objectContaining({
          body: expect.stringContaining('"idea_sequence":[1,2,3,4,5]'),
        }),
      ),
    );
  });

  it("uses different notes for local practice and shows the missing point", async () => {
    renderRevision(false, sampleDocuments()[1]!);
    fireEvent.click(screen.getByRole("button", { name: /Practice questions/ }));
    fireEvent.click(screen.getByRole("button", { name: "Generate questions" }));
    fireEvent.click(screen.getByRole("button", { name: "3" }));
    fireEvent.click(screen.getByRole("button", { name: "Harder" }));
    fireEvent.click(screen.getByRole("button", { name: "Generate 3 questions" }));
    await screen.findByRole("heading", { name: /Animal cells have a _____, _____/ });
    fireEvent.change(screen.getByRole("textbox", { name: "Your answer" }), {
      target: { value: "nucleus" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Check my answer" }));
    expect(screen.getByRole("heading", { name: "50% recalled" })).toBeInTheDocument();
    expect(screen.getByText("cytoplasm", { exact: true })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Next question" }));
    expect(screen.getByRole("heading", { name: /Plant cells also have/ })).toBeInTheDocument();
  });
});
