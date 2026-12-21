import type { Document, Layout, RecallResult, RecallSummary } from "./model";

export type Account = { id: number; name: string; email: string };
export type StudySession = {
  id?: number;
  title: string;
  covered: number;
  total: number;
  date: string;
  seconds?: number;
};
export type DocumentChange = {
  title?: string;
  layout?: Layout;
  viewed?: string;
  confidence?: Record<string, "know" | "partly" | "review">;
};
export type Lesson = {
  title: string;
  subject: string;
  query: string;
  topic: string;
  layout: Layout;
  density: string;
};
export type Question = {
  question: string;
  options: string[];
  correct_answer: string;
  idea?: number;
};
export type QuestionDifficulty = "Easier" | "Mixed" | "Harder";

type ApiDocument = {
  id: number;
  title: string;
  notes: { title: string; content: string[] }[];
  created_at: string;
  last_opened_at: string | null;
  workspace: {
    subject?: string;
    topic?: string;
    layout?: Layout;
    views?: Record<string, number>;
    confidence?: Record<string, string>;
    recall?: Record<string, RecallSummary>;
  };
};
type ApiSession = {
  id: number;
  title: string;
  started_at: string;
  duration_seconds: number;
  covered: number;
  total: number;
};

class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export function isUnauthorized(error: unknown) {
  return error instanceof ApiError && error.status === 401;
}

async function request<T>(path: string, options?: RequestInit & { json?: object }): Promise<T> {
  const { json, ...init } = options ?? {};
  const headers = new Headers({ Accept: "application/json" });
  if (json) headers.set("Content-Type", "application/json");
  const response = await fetch(`/api/${path}`, {
    ...init,
    headers,
    ...(json ? { body: JSON.stringify(json) } : {}),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || result === null) {
    throw new ApiError(
      result?.error ?? "The workspace service could not complete the request.",
      response.status,
    );
  }
  return result as T;
}

function documentFromApi(row: ApiDocument): Document {
  const { workspace } = row;
  const colors = ["blue", "green", "lavender", "peach", "yellow"];
  return {
    id: String(row.id),
    title: row.title,
    subject: workspace.subject || "Other",
    notes: row.notes.map(({ title, content }, index) => ({
      id: `note-${index}`,
      title,
      text: content.join("\n"),
      topic: workspace.topic || "Key idea",
      color: colors[index % colors.length] ?? "blue",
      question: `What can you explain about ${title.replace(/[?!.]+$/, "")}?`,
    })),
    created: new Date(row.created_at).toISOString(),
    opened: new Date(row.last_opened_at || row.created_at).toISOString(),
    layout: workspace.layout ?? "Key ideas",
    views: workspace.views ?? {},
    confidence: workspace.confidence ?? {},
    recall: workspace.recall ?? {},
  };
}

function sessionFromApi(row: ApiSession): StudySession {
  return {
    id: row.id,
    title: row.title,
    covered: row.covered,
    total: row.total,
    date: new Date(row.started_at).toISOString(),
    seconds: row.duration_seconds,
  };
}

export const focusApi = {
  authenticate: (email: string, password: string, name?: string) =>
    request(name === undefined ? "signin" : "signup", {
      method: "POST",
      json: { email, password, name },
    }),
  async profile() {
    const { user } = await request<{ user: Account | null }>("profile");
    return user && { ...user, name: user.name || user.email.split("@")[0] || "Student" };
  },
  forgotPassword: (email: string) =>
    request<{ message: string }>("forgot-password", { method: "POST", json: { email } }),
  resetPassword: (token: string, password: string) =>
    request<{ ok: boolean }>("reset-password", { method: "POST", json: { token, password } }),
  signOut: () => request("signout", { method: "POST" }),
  async documents() {
    return (await request<ApiDocument[]>("notes?detail=1")).map(documentFromApi);
  },
  async generate(lesson: Lesson) {
    return documentFromApi(
      await request<ApiDocument>("generate-notes", { method: "POST", json: lesson }),
    );
  },
  async edit(id: string, change: DocumentChange) {
    return documentFromApi(
      await request<ApiDocument>(`notes/${id}`, { method: "PATCH", json: change }),
    );
  },
  recallFeedback: (id: string, noteId: string, answer: string, attemptId: string) =>
    request<RecallResult>(`notes/${id}/recall-feedback`, {
      method: "POST",
      json: { note_id: noteId, answer, attempt_id: attemptId },
    }),
  remove: (id: string) => request(`notes/${id}`, { method: "DELETE" }),
  async sessions() {
    return (await request<ApiSession[]>("sessions")).map(sessionFromApi);
  },
  async startSession(id: string, action: string) {
    return (
      await request<{ history_id: number }>(`notes/${id}/sessions`, {
        method: "POST",
        json: { action },
      })
    ).history_id;
  },
  async endSession(id: number) {
    const row = await request<ApiSession>(`sessions/${id}/end`, {
      method: "POST",
      keepalive: true,
    });
    return sessionFromApi(row);
  },
  questions: (
    context: string,
    count: number,
    difficulty: QuestionDifficulty,
    ideaSequence?: number[],
  ) =>
    request<Question[]>("generate-questions", {
      method: "POST",
      json: { context, count, difficulty, idea_sequence: ideaSequence },
    }),
};
