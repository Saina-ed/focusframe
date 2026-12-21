FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=3100 \
    WEB_CONCURRENCY=2

WORKDIR /app

COPY requirements.txt ./
RUN python -m pip install --no-cache-dir -r requirements.txt \
    && useradd --system --uid 10001 --no-create-home app

COPY app.py password_mail.py ./
COPY migrations/ ./migrations/

USER app
EXPOSE 3100

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s \
    CMD ["python", "-c", "import os, urllib.request; urllib.request.urlopen('http://127.0.0.1:' + os.environ['PORT'] + '/health', timeout=2).close()"]

CMD ["gunicorn", "--no-control-socket", "--timeout", "60", "app:app"]
