import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  Plus,
  Sparkles,
  FileText,
  Clock3,
  BookOpen,
  ChevronRight,
  ShieldCheck,
  MoreHorizontal,
  Leaf,
  Sun,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import learningImage from "@/assets/chrome-learning.jpg";
import { useFocus } from "./store";
import { Shell, PageHeader, SubjectIcon } from "./shell";
import type { Document } from "./model";
export function Progress({ value }: { value: number }) {
  return (
    <div className="progress-track">
      <progress value={value} max={100} aria-label="Learning progress" />
    </div>
  );
}
export function DocumentCard({ doc, actions }: { doc: Document; actions?: React.ReactNode }) {
  const covered = Object.values(doc.views).filter((v) => v > 0).length;
  const percent = Math.round((covered / doc.notes.length) * 100);
  return (
    <article className="document-card">
      <div className="doc-card-top">
        <SubjectIcon subject={doc.subject} />
        <span className="subject-tag">GCSE {doc.subject}</span>
      </div>
      <h3>{doc.title}</h3>
      <div className="doc-details">
        <FileText size={11} />
        {doc.notes.length} notes<span>·</span>
        <span>{doc.layout}</span>
      </div>
      <div className="doc-progress-label">
        <span>Revision progress</span>
        <span>{percent}%</span>
      </div>
      <Progress value={percent} />
      <div className="doc-footer">
        <span>
          Opened{" "}
          {new Date(doc.opened).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
        </span>
        <Link to="/canvas" search={{ doc: doc.id }}>
          Continue <ArrowRight size={13} />
        </Link>
      </div>
      {actions}
    </article>
  );
}
export function Dashboard() {
  const { documents, user, sessions } = useFocus();
  const docs = [...documents].sort((a, b) => b.opened.localeCompare(a.opened)).slice(0, 3);
  const today = new Date();
  const dailySeconds = new Map<string, number>();
  for (const session of sessions) {
    const day = new Date(session.date).toDateString();
    dailySeconds.set(day, (dailySeconds.get(day) ?? 0) + (session.seconds ?? 0));
  }
  const week = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6 + index);
    return { date, seconds: dailySeconds.get(date.toDateString()) ?? 0 };
  });
  const weeklyMinutes = Math.floor(week.reduce((total, day) => total + day.seconds, 0) / 60);
  const maxSeconds = Math.max(60, ...week.map((day) => day.seconds));
  return (
    <Shell>
      <PageHeader title="Home" eyebrow="Home" />
      <main className="page-content dashboard-content">
        <div className="page-intro">
          <div>
            <h1>
              Good afternoon{user ? `, ${user.name.split(" ")[0]}` : ""}{" "}
              <Sun className="inline ml-1 text-muted-foreground" size={25} />
            </h1>
            <p>A fresh space to think clearly. What will you learn today?</p>
          </div>
          <Button asChild>
            <Link to="/create">
              <Plus />
              Create new notes
            </Link>
          </Button>
        </div>
        <section className="welcome-banner">
          <img
            src={learningImage}
            width={1536}
            height={768}
            alt="Sculptural silver book with cobalt blue page edges"
          />
          <div className="welcome-copy">
            <span className="eyebrow">
              <Sparkles size={12} /> YOUR PERSONAL LEARNING SPACE
            </span>
            <h2>
              FOCUS FRAME<span>LEARN YOUR WAY.</span>
            </h2>
            <p>Turn big ideas into small steps, and make learning feel lighter.</p>
            {docs[0] ? (
              <Link to="/canvas" search={{ doc: docs[0].id }}>
                Continue learning <ArrowRight size={14} />
              </Link>
            ) : (
              <Link to="/create">
                Create notes <ArrowRight size={14} />
              </Link>
            )}
          </div>
        </section>
        <section className="metrics">
          <div className="metric">
            <span className="metric-icon">
              <FileText size={19} />
            </span>
            <div>
              <strong>{documents.length}</strong>
              <small>Learning documents</small>
            </div>
            <span className="trend">Your library</span>
          </div>
          <div className="metric">
            <span className="metric-icon">
              <Clock3 size={19} />
            </span>
            <div>
              <strong>
                {weeklyMinutes}
                <span className="text-sm font-normal ml-1">min</span>
              </strong>
              <small>Study time in the past 7 days</small>
            </div>
            <span className="trend">A little every day</span>
          </div>
          <div className="metric">
            <span className="metric-icon">
              <BookOpen size={19} />
            </span>
            <div>
              <strong>{sessions.length}</strong>
              <small>Saved sessions</small>
            </div>
            <span className="trend">Keep it going</span>
          </div>
        </section>
        <section>
          <div className="section-heading">
            <div>
              <h2>Continue learning</h2>
              <p>Pick up right where your curiosity left off.</p>
            </div>
            <Link to="/history">
              View all documents <ArrowRight size={13} />
            </Link>
          </div>
          <div className="document-grid dashboard-docs">
            {docs.map((doc) => (
              <DocumentCard key={doc.id} doc={doc} />
            ))}
          </div>
          {!docs.length && (
            <p className="text-muted-foreground">Create notes to add your first document.</p>
          )}
        </section>
        <div className="dashboard-lower">
          <section>
            <div className="section-heading">
              <h2>Recent study</h2>
              <Link to="/revision">
                View all <ChevronRight size={13} />
              </Link>
            </div>
            <div className="session-list">
              {!sessions.length && (
                <p className="p-4 text-muted-foreground">Your saved sessions will appear here.</p>
              )}
              {sessions.slice(0, 3).map((session, i) => {
                const detail = new Date(session.date).toLocaleDateString("en-GB", {
                  day: "numeric",
                  month: "short",
                });
                return (
                  <Link
                    to="/revision"
                    key={session.id ?? `${session.date}-${i}`}
                    className="session-row"
                  >
                    <SubjectIcon
                      subject={
                        documents.find((doc) => doc.title === session.title)?.subject ?? "Other"
                      }
                    />
                    <div>
                      <strong>{session.title}</strong>
                      <p>{detail}</p>
                    </div>
                    <span className="session-score">
                      {session.covered} / {session.total} covered
                    </span>
                  </Link>
                );
              })}
            </div>
          </section>
          <section>
            <div className="section-heading">
              <h2>Daily study time</h2>
              <span className="text-xs text-muted-foreground">Past 7 days</span>
            </div>
            <div className="activity-panel">
              <div className="activity-chart">
                {week.map(({ date, seconds }, index) => (
                  <div className="activity-day" key={date.toDateString()}>
                    <span className="sr-only">
                      {date.toLocaleDateString("en-GB", { weekday: "long" })},{" "}
                      {Math.floor(seconds / 60)} minutes
                    </span>
                    <div
                      aria-hidden="true"
                      className={`activity-bar ${index === 6 ? "today" : ""}`}
                      style={{ height: Math.max(2, (seconds / maxSeconds) * 62) }}
                      title={`${Math.floor(seconds / 60)} min`}
                    />
                    <span aria-hidden="true">
                      {date.toLocaleDateString("en-GB", { weekday: "short" })}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </section>
        </div>
        <footer className="page-footer">
          <span>
            <ShieldCheck size={12} />
            Your learning is yours. Eye data stays on this device.
          </span>
          <span>
            Made for your mind. Built for your pace. <Leaf size={11} />
          </span>
        </footer>
      </main>
    </Shell>
  );
}
