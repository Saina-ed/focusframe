import { createContext } from "react";
import type { Document, Note, RecallResult } from "./model";
import type { Account, DocumentChange, Lesson, StudySession } from "./api";

export type FocusState = {
  documents: Document[];
  user: Account | null;
  dark: boolean;
  tracking: boolean;
  sessions: StudySession[];
};

export type FocusStore = FocusState & {
  update: (fn: (state: FocusState) => FocusState) => void;
  loading: boolean;
  syncError: string;
  authenticate: (email: string, password: string, name?: string) => Promise<void>;
  signOut: () => Promise<void>;
  createDocument: (lesson: Lesson) => Promise<Document>;
  editDocument: (doc: Document, change: DocumentChange) => Promise<void>;
  checkRecall: (
    doc: Document,
    note: Note,
    answer: string,
    attemptId: string,
  ) => Promise<RecallResult>;
  removeDocument: (doc: Document) => Promise<void>;
  startSession: (docId: string, action: string) => Promise<number | null>;
  endSession: (id: number) => Promise<void>;
};

// Keep context identity outside the refreshable provider/component module.
// A live update must not give existing providers and refreshed consumers
// different context objects.
export const FocusContext = createContext<FocusStore | null>(null);
