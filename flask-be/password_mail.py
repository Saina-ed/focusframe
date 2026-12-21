import os
import smtplib
import ssl
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from email.message import EmailMessage
from threading import BoundedSemaphore
from urllib.parse import urlencode, urlsplit


@dataclass(frozen=True)
class MailSettings:
    app_url: str
    host: str
    port: int
    security: str
    sender: str
    user: str
    password: str


worker = ThreadPoolExecutor(max_workers=2, thread_name_prefix="password-mail")
delivery_slots = BoundedSemaphore(8)


def mail_settings():
    app_url = os.getenv("PUBLIC_APP_URL", "").rstrip("/")
    host = os.getenv("SMTP_HOST", "")
    sender = os.getenv("SMTP_FROM", "")
    security = os.getenv("SMTP_SECURITY", "starttls").lower()
    user = os.getenv("SMTP_USER", "")
    password = os.getenv("SMTP_PASSWORD", "")
    origin = urlsplit(app_url)
    local = origin.scheme == "http" and origin.hostname in {"localhost", "127.0.0.1", "::1"}
    if (not host or not sender or not origin.hostname or (origin.scheme != "https" and not local)
            or origin.username is not None or origin.path or origin.query or origin.fragment
            or security not in {"ssl", "starttls"} or bool(user) != bool(password)):
        raise ValueError("Password reset email is not configured")
    port = int(os.getenv("SMTP_PORT", "465" if security == "ssl" else "587"))
    if not 0 < port <= 65535:
        raise ValueError("Invalid SMTP port")
    return MailSettings(app_url, host, port, security, sender, user, password)


def send_reset_email(settings, email, token):
    message = EmailMessage()
    message["From"] = settings.sender
    message["To"] = email
    message["Subject"] = "Reset your Focus Frame password"
    link = f"{settings.app_url}/auth?mode=reset#{urlencode({'token': token})}"
    message.set_content(
        f"Open this link to choose a new password:\n\n{link}\n\n"
        "The link expires in 30 minutes. If you did not request this, you can ignore this email."
    )
    context = ssl.create_default_context()
    connection = (
        smtplib.SMTP_SSL(settings.host, settings.port, timeout=10, context=context)
        if settings.security == "ssl"
        else smtplib.SMTP(settings.host, settings.port, timeout=10)
    )
    with connection as smtp:
        if settings.security == "starttls":
            smtp.starttls(context=context)
        if settings.user:
            smtp.login(settings.user, settings.password)
        smtp.send_message(message)


def queue_reset_email(settings, email, token, on_failure):
    if not delivery_slots.acquire(blocking=False):
        return False

    def deliver():
        try:
            send_reset_email(settings, email, token)
        except (OSError, ValueError):
            on_failure()
        finally:
            delivery_slots.release()

    try:
        worker.submit(deliver)
    except RuntimeError:
        delivery_slots.release()
        return False
    return True
