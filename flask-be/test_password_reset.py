import os
import unittest
from hashlib import sha256
from unittest.mock import patch

from app import app
from password_mail import mail_settings, send_reset_email


class PasswordResetTest(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.dict(os.environ, {
            "PUBLIC_APP_URL": "https://focus.example",
            "SMTP_HOST": "smtp.example",
            "SMTP_SECURITY": "starttls",
            "SMTP_PORT": "587",
            "SMTP_FROM": "support@focus.example",
            "SMTP_USER": "smtp-user",
            "SMTP_PASSWORD": "local-test-password",
        }))
        self.client = app.test_client()

    def test_forgot_response_is_identical_for_known_and_unknown_email(self):
        email = "student@example.com"
        with patch("app.get_neon_db") as db, patch("app.queue_reset_email", return_value=True) as queue:
            conn = db.return_value.__enter__.return_value
            conn.execute.return_value.fetchone.side_effect = [{"id": 1, "email": email}, None]
            known = self.client.post("/forgot-password", json={"email": email})
            unknown = self.client.post("/forgot-password", json={"email": "other@example.com"})
        self.assertEqual(known.status_code, 202)
        self.assertEqual(unknown.status_code, 202)
        self.assertEqual(known.json, unknown.json)
        queue.assert_called_once()
        _, to, token, _ = queue.call_args.args
        self.assertEqual(to, email)
        self.assertEqual(conn.execute.call_args_list[0].args[1][0], sha256(token.encode()).hexdigest())

    def test_smtp_negotiates_tls_before_login_and_sends_a_frontend_link(self):
        with patch("password_mail.smtplib.SMTP") as connect:
            send_reset_email(mail_settings(), "student@example.com", "test-token")
        smtp = connect.return_value.__enter__.return_value
        self.assertEqual([call[0] for call in smtp.method_calls], ["starttls", "login", "send_message"])
        body = smtp.send_message.call_args.args[0].get_content()
        self.assertIn("https://focus.example/auth?mode=reset#token=test-token", body)

    def test_invalid_token_does_not_change_the_password(self):
        with patch("app.get_neon_db") as db, patch("app.bcrypt.hashpw") as hash_password:
            conn = db.return_value.__enter__.return_value
            conn.execute.return_value.fetchone.return_value = None
            response = self.client.post("/reset-password", json={"token": "x" * 43, "password": "new-password"})
        self.assertEqual(response.status_code, 400)
        hash_password.assert_not_called()
