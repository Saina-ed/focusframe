const cookieName = "focus_session";
const routes: Record<string, RegExp> = {
  GET: /^(health|profile|notes(?:\/\d+)?|sessions)$/,
  POST: /^(signin|signup|signout|forgot-password|reset-password|generate-notes|generate-questions|notes\/\d+\/(?:sessions|recall-feedback)|sessions\/\d+\/end)$/,
  PATCH: /^notes\/\d+(?:\/progress)?$/,
  DELETE: /^notes\/\d+$/,
};

function json(payload: object, status: number, headers?: Record<string, string>) {
  return Response.json(payload, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

function sessionCookie(url: URL, token: string, age: number) {
  const secure = url.protocol === "https:" || process.env["VERCEL"] === "1" ? "; Secure" : "";
  return `${cookieName}=${encodeURIComponent(token)}; Path=/api; HttpOnly; SameSite=Lax; Max-Age=${age}${secure}`;
}

export async function handleFocusApi(request: Request, url: URL) {
  const route = url.pathname.slice("/api/".length);
  if (!routes[request.method]?.test(route)) return json({ error: "Unknown endpoint." }, 404);

  if (
    request.method !== "GET" &&
    (request.headers.get("Sec-Fetch-Site") === "cross-site" ||
      (request.headers.has("Origin") && request.headers.get("Origin") !== url.origin))
  ) {
    return json({ error: "Request origin is not allowed." }, 403);
  }

  const clearCookie = { "Set-Cookie": sessionCookie(url, "", 0) };
  if (route === "signout") return json({ ok: true }, 200, clearCookie);

  const authenticating = route === "signin" || route === "signup";
  const recovering = route === "forgot-password" || route === "reset-password";
  const cookie = request.headers
    .get("Cookie")
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${cookieName}=`))
    ?.slice(cookieName.length + 1);
  const guestProfile = {
    user: null,
    message: "Sign in or create an account to view your profile.",
  };
  if (route === "profile" && !cookie) return json(guestProfile, 200);
  if (!authenticating && !recovering && route !== "health" && !cookie) {
    return json({ error: "Sign in to access your workspace." }, 401);
  }

  const origin = process.env["FOCUS_BACKEND_URL"];
  if (!origin) return json({ error: "The Flask backend has not been configured." }, 503);

  try {
    const headers = new Headers();
    for (const name of ["Accept", "Content-Type"]) {
      const value = request.headers.get(name);
      if (value) headers.set(name, value);
    }
    if (cookie && !authenticating && !recovering)
      headers.set("Authorization", `Bearer ${decodeURIComponent(cookie)}`);

    const upstream = await fetch(new URL(`/${route}${url.search}`, origin), {
      method: request.method,
      headers,
      body: request.body ? await request.arrayBuffer() : null,
      redirect: "error",
      signal: AbortSignal.timeout(50_000),
    });

    if (authenticating && upstream.ok) {
      const { token } = (await upstream.json()) as { token?: string };
      if (!token) return json({ error: "The backend did not return a session." }, 502);
      return json({ ok: true }, upstream.status, {
        "Set-Cookie": sessionCookie(url, token, 86400),
      });
    }
    if (route === "profile" && upstream.status === 401) {
      return json(guestProfile, 200, clearCookie);
    }
    if (route === "reset-password" && upstream.ok) {
      return json({ ok: true }, upstream.status, clearCookie);
    }
    if (upstream.status === 401 && !authenticating && !recovering) {
      return json(
        { error: "Your session has expired. Sign in again to continue." },
        401,
        clearCookie,
      );
    }
    if (
      upstream.status >= 500 &&
      !upstream.headers.get("Content-Type")?.includes("application/json")
    ) {
      return json({ error: "The Flask backend could not complete the request." }, 502);
    }

    const responseHeaders = new Headers({ "Cache-Control": "no-store" });
    for (const name of ["Content-Type", "X-User-Text-Id"]) {
      const value = upstream.headers.get(name);
      if (value) responseHeaders.set(name, value);
    }
    return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
  } catch {
    return json({ error: "The Flask backend could not be reached. Try again shortly." }, 502);
  }
}
