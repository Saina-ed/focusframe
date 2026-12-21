import { useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import {
  focusApi,
  isUnauthorized,
  type Account,
  type DocumentChange,
  type Lesson,
  type StudySession,
} from "./api";
import {
  estimateRecall,
  generateNotes,
  makeDocument,
  sampleDocuments,
  type Document,
  type Note,
  type RecallResult,
} from "./model";
import { FocusContext, type FocusState } from "./context";

const initial: FocusState = {
  documents: [],
  user: null,
  dark: false,
  tracking: true,
  sessions: [],
};
const guestKey = "focus-frame-demo";

function setDocument(documents: Document[], doc: Document) {
  return documents.some((item) => item.id === doc.id)
    ? documents.map((item) => (item.id === doc.id ? doc : item))
    : [doc, ...documents];
}

function recordRecall(doc: Document, noteId: string, result: RecallResult) {
  const previous = doc.recall?.[noteId];
  if (previous && Date.parse(previous.createdAt) > Date.parse(result.createdAt)) return doc;
  const { score, createdAt } = result;
  return { ...doc, recall: { ...doc.recall, [noteId]: { score, createdAt } } };
}

export function FocusProvider({ children }: { children: ReactNode }) {
  const [guest, setGuest] = useState(initial);
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<Account | null>(null);
  const [documents, setDocuments] = useState<Document[]>([]);
  const [sessions, setSessions] = useState<StudySession[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncError, setSyncError] = useState("");
  const version = useRef(0);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const accountId = user?.id;

  const loadAccount = useCallback(async (current: number) => {
    const profile = await focusApi.profile();
    if (current !== version.current) return;
    setUser(profile);
    if (!profile) return;
    const [docs, history] = await Promise.all([focusApi.documents(), focusApi.sessions()]);
    if (current === version.current) {
      setDocuments(docs);
      setSessions(history);
    }
  }, []);

  const resetAccount = useCallback(() => {
    version.current += 1;
    queue.current = Promise.resolve();
    setUser(null);
    setDocuments([]);
    setSessions([]);
  }, []);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(guestKey);
      setGuest(
        raw
          ? { ...initial, ...JSON.parse(raw), user: null }
          : { ...initial, documents: sampleDocuments() },
      );
    } catch {
      setGuest({ ...initial, documents: sampleDocuments() });
    }
    setReady(true);

    const current = ++version.current;
    void loadAccount(current)
      .catch((error) => {
        if (current !== version.current) return;
        if (isUnauthorized(error)) {
          setUser(null);
          return;
        }
        setSyncError(error instanceof Error ? error.message : "Could not load the workspace.");
      })
      .finally(() => {
        if (current === version.current) setLoading(false);
      });
    return () => {
      version.current += 1;
    };
  }, [loadAccount]);

  useEffect(() => {
    if (!ready) return;
    document.documentElement.classList.toggle("dark", guest.dark);
    try {
      localStorage.setItem(guestKey, JSON.stringify(guest));
    } catch {
      // A restricted storage mode still allows this tab's guest workspace to work.
    }
  }, [guest, ready]);

  async function authenticate(email: string, password: string, name?: string) {
    const current = ++version.current;
    let signedIn = false;
    setLoading(true);
    setSyncError("");
    try {
      await focusApi.authenticate(email, password, name);
      signedIn = true;
      await loadAccount(current);
    } catch (error) {
      if (!signedIn) throw error;
      if (isUnauthorized(error)) setUser(null);
      setSyncError(error instanceof Error ? error.message : "Could not load the workspace.");
    } finally {
      if (current === version.current) setLoading(false);
    }
  }

  async function signOut() {
    await focusApi.signOut();
    resetAccount();
    setLoading(false);
    setSyncError("");
  }

  const sync = useCallback(
    <T,>(work: () => Promise<T>, apply: (value: T) => void) => {
      const current = version.current;
      const run = queue.current.then(async () => {
        if (current !== version.current) return;
        const value = await work();
        if (current === version.current) apply(value);
      });
      queue.current = run.catch(() => {});
      return run.catch((error: unknown) => {
        if (current === version.current) {
          if (isUnauthorized(error)) resetAccount();
          setSyncError(error instanceof Error ? error.message : "Could not sync the workspace.");
        }
        throw error;
      });
    },
    [resetAccount],
  );

  async function createDocument(lesson: Lesson) {
    if (accountId !== undefined) {
      const current = version.current;
      try {
        const doc = await focusApi.generate(lesson);
        if (current !== version.current)
          throw new Error("Your account changed. Please reopen your workspace.");
        setDocuments((docs) => setDocument(docs, doc));
        return doc;
      } catch (error) {
        if (current === version.current && isUnauthorized(error)) resetAccount();
        throw error;
      }
    }
    const notes = generateNotes(lesson.query, lesson.density).map((note) => ({
      ...note,
      topic: lesson.topic || note.topic,
    }));
    const doc = makeDocument(lesson.title, lesson.subject, notes, lesson.layout);
    setGuest((state) => ({ ...state, documents: setDocument(state.documents, doc) }));
    return doc;
  }

  async function editDocument(doc: Document, change: DocumentChange) {
    if (accountId !== undefined) {
      return sync(
        () => focusApi.edit(doc.id, change),
        (updated) => {
          setDocuments((docs) => setDocument(docs, updated));
        },
      );
    }
    setGuest((state) => ({
      ...state,
      documents: state.documents.map((item) =>
        item.id === doc.id
          ? {
              ...item,
              title: change.title ?? item.title,
              layout: change.layout ?? item.layout,
              views: change.viewed
                ? { ...item.views, [change.viewed]: (item.views[change.viewed] ?? 0) + 1 }
                : item.views,
              confidence: { ...item.confidence, ...change.confidence },
            }
          : item,
      ),
    }));
  }

  async function checkRecall(doc: Document, note: Note, answer: string, attemptId: string) {
    if (accountId !== undefined) {
      let result: RecallResult | undefined;
      setSyncError("");
      await sync(
        () => focusApi.recallFeedback(doc.id, note.id, answer, attemptId),
        (graded) => {
          result = graded;
          setDocuments((docs) =>
            docs.map((item) => (item.id === doc.id ? recordRecall(item, note.id, graded) : item)),
          );
        },
      );
      if (!result) throw new Error("Your account changed. Please reopen your workspace.");
      return result;
    }

    const result = {
      ...estimateRecall(answer, note),
      id: attemptId,
      createdAt: new Date().toISOString(),
    };
    setGuest((state) => ({
      ...state,
      documents: state.documents.map((item) =>
        item.id === doc.id && !item.guestRecallAttempts?.some(({ id }) => id === attemptId)
          ? {
              ...recordRecall(item, note.id, result),
              guestRecallAttempts: [
                ...(item.guestRecallAttempts ?? []),
                { ...result, noteId: note.id, answer },
              ],
            }
          : item,
      ),
    }));
    return result;
  }

  async function removeDocument(doc: Document) {
    if (accountId !== undefined) {
      return sync(
        () => focusApi.remove(doc.id),
        () => {
          setDocuments((docs) => docs.filter((item) => item.id !== doc.id));
        },
      );
    }
    setGuest((state) => ({
      ...state,
      documents: state.documents.filter((item) => item.id !== doc.id),
    }));
  }

  const startSession = useCallback(
    async (docId: string, action: string) => {
      const opened = new Date().toISOString();
      const markOpened = (docs: Document[]) =>
        docs.map((doc) => (doc.id === docId ? { ...doc, opened } : doc));
      if (accountId === undefined) {
        setGuest((state) => ({ ...state, documents: markOpened(state.documents) }));
        return null;
      }
      let id: number | null = null;
      await sync(
        () => focusApi.startSession(docId, action),
        (historyId) => {
          id = historyId;
          setDocuments(markOpened);
        },
      );
      return id;
    },
    [accountId, sync],
  );

  const endSession = useCallback(
    (id: number) =>
      sync(
        () => focusApi.endSession(id),
        (session) => {
          if (session)
            setSessions((history) => [
              session,
              ...history.filter((item) => item.id !== session.id),
            ]);
        },
      ),
    [sync],
  );

  return (
    <FocusContext.Provider
      value={{
        ...guest,
        user,
        update: setGuest,
        loading,
        syncError,
        documents: user ? documents : guest.documents,
        sessions: user ? sessions : guest.sessions,
        authenticate,
        signOut,
        createDocument,
        editDocument,
        checkRecall,
        removeDocument,
        startSession,
        endSession,
      }}
    >
      {children}
    </FocusContext.Provider>
  );
}

export function useFocus() {
  const store = useContext(FocusContext);
  if (!store) throw new Error("FocusProvider required");
  return store;
}
