# Screenshot To Site

Implement exactly the screenshot and nothing else

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/d1e51682-e486-4e7c-b774-39ea88d63f40).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Use Node.js 24 and Bun. From this directory:

```sh
bun install --frozen-lockfile
FOCUS_BACKEND_URL=http://127.0.0.1:3100 bun run dev
```

For account features, start the existing Flask app in the sibling `flask-be`
directory. It needs a PostgreSQL `DATABASE_URL`, a `JWT_SECRET` of at least
32 bytes, and a `GROQ_API_KEY` for note and quiz generation. Apply the SQL
files in `flask-be/migrations` in filename order, then start Flask with
`python app.py`. The guest workspace works on its own.

## Vercel

Deploy this frontend repository as a **TanStack Start** project with no
custom output directory. Vercel uses the existing Nitro build integration.
Set the server environment variable `FOCUS_BACKEND_URL` to the public HTTPS
origin of the deployed Flask app, for each Vercel environment that uses an
account workspace. The frontend forwards its same-origin `/api/*` requests
there and keeps the session token in an HttpOnly cookie.

Deploy Flask as a separate service. Install `flask-be/requirements.txt`,
apply the migrations, and run `gunicorn --bind "0.0.0.0:${PORT:-3100}" app:app`
from `flask-be`. Set the three backend environment variables there. Check
`/api/health` on the Vercel deployment to verify the connection.

### Password reset email

Apply Flask migration `005_password_recovery.sql` before deploying the updated
backend. Set `PUBLIC_APP_URL` to the public frontend origin, such as
`https://focus.example.com`. Set `SMTP_HOST` and `SMTP_FROM` on the Flask
service. For authenticated SMTP, also set `SMTP_USER` and `SMTP_PASSWORD`
in the service's secrets. Use `SMTP_SECURITY=starttls` for port 587 or
`SMTP_SECURITY=ssl` for port 465. `SMTP_PORT` overrides those defaults.
Reset links expire after 30 minutes and a completed reset signs out
previous sessions.

On the Canvas, choose **Start eye tracking**, allow camera access, and
click each of the nine calibration targets five times while looking at it.
EyeTrax uses the webcam on localhost or HTTPS. Its model assets load when
you start tracking, and camera frames and gaze stay in the browser.

### Adaptive reading cues

Sustained off-target gaze highlights the last-read card after 3 seconds, switches
to a simpler layout after 13 seconds, and pauses study after 30 seconds.
Three qualifying looks away within 30 seconds can also simplify the layout.
Scattered gaze only prompts when paired with disrupted reading, with a pop-up
at 8 seconds and a centered note at 20 seconds. When gaze is unreliable, EyeTrax
uses head direction relative to the center calibration target. Five seconds of
face absence or eye closure pauses study. Returning offers a short recap.

These intervals and the signal thresholds are product defaults in
`src/features/focus/gaze-rules.ts` and `src/features/focus/gaze-observation.ts`.
Tune them using real webcam sessions and different lighting and reading conditions.
