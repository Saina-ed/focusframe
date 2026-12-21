import { afterEach, describe, expect, it, vi } from "vitest";
import { handleFocusApi } from "@/lib/focus-api.server";

function proxy(path: string, options: RequestInit) {
  const url = new URL(path, "https://focus.example");
  return handleFocusApi(new Request(url, options), url);
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Focus workspace API", () => {
  it("returns a successful guest profile without forwarding to Flask", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const response = await proxy("/api/profile", {});
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ user: null });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("forwards anonymous password recovery requests and clears the session after reset", async () => {
    vi.stubEnv("FOCUS_BACKEND_URL", "https://flask.example");
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ message: "Check your email." }, { status: 202 }))
      .mockResolvedValueOnce(Response.json({ ok: true }));
    vi.stubGlobal("fetch", fetch);
    const requested = await proxy("/api/forgot-password", { method: "POST" });
    const reset = await proxy("/api/reset-password", { method: "POST" });
    expect(requested.status).toBe(202);
    expect(fetch.mock.calls.map(([url]) => String(url))).toEqual([
      "https://flask.example/forgot-password",
      "https://flask.example/reset-password",
    ]);
    expect(reset.headers.get("Set-Cookie")).toContain("Max-Age=0");
  });

  it("forwards the JSON response format and bearer token to Flask", async () => {
    vi.stubEnv("FOCUS_BACKEND_URL", "https://flask.example");
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json({ id: 42 }));
    vi.stubGlobal("fetch", fetch);

    const response = await proxy("/api/generate-notes", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Cookie: "focus_session=test-token",
        Origin: "https://focus.example",
      },
      body: JSON.stringify({ query: "Energy is conserved." }),
    });

    expect(String(fetch.mock.calls[0]?.[0])).toBe("https://flask.example/generate-notes");
    const headers = new Headers(fetch.mock.calls[0]?.[1]?.headers);
    expect(headers.get("Accept")).toBe("application/json");
    expect(headers.get("Authorization")).toBe("Bearer test-token");
    expect(await response.json()).toEqual({ id: 42 });
  });

  it("sets an HttpOnly session cookie and keeps the JWT out of the JSON response", async () => {
    vi.stubEnv("FOCUS_BACKEND_URL", "https://flask.example");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ token: "server-token" })));

    const response = await proxy("/api/signin", { method: "POST" });

    expect(response.headers.get("Set-Cookie")).toMatch(
      /focus_session=server-token; Path=\/api; HttpOnly; SameSite=Lax; Max-Age=86400; Secure/,
    );
    expect(await response.json()).toEqual({ ok: true });
  });

  it("forwards authenticated recall attempts on the document route", async () => {
    vi.stubEnv("FOCUS_BACKEND_URL", "https://flask.example");
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json({ score: 50 }));
    vi.stubGlobal("fetch", fetch);
    const body = JSON.stringify({ note_id: "note-0", answer: "Energy is conserved." });
    const response = await proxy("/api/notes/42/recall-feedback", {
      method: "POST",
      headers: { Cookie: "focus_session=test-token", "Content-Type": "application/json" },
      body,
    });
    const [url, upstream] = fetch.mock.calls[0]!;
    expect(String(url)).toBe("https://flask.example/notes/42/recall-feedback");
    expect(new Headers(upstream?.headers).get("Authorization")).toBe("Bearer test-token");
    expect(new TextDecoder().decode(upstream?.body as ArrayBuffer)).toBe(body);
    expect(await response.json()).toEqual({ score: 50 });
  });
});
