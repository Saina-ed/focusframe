import { useState, useEffect, useRef, useCallback } from "react";
import { Link } from "@tanstack/react-router";
import {
  Eye,
  ArrowLeft,
  RotateCcw,
  Moon,
  Sun,
  Settings2,
  Layers,
  ChevronDown,
  ShieldCheck,
  Check,
  Leaf,
  Maximize2,
  Minimize2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useFocus } from "./store";
import { EyeTrackingControls } from "./eye-tracking";
import { GazeIntervention } from "./gaze-intervention";
import { useEyeTracking } from "./use-eye-tracking";
import { useCanvasFullscreen } from "./use-canvas-fullscreen";
import { Shell, SubjectIcon } from "./shell";
import { RevisionStudy } from "./revision-study";
import { Diagram } from "./note-diagram";
import { layouts, type Document, type Note, type Layout } from "./model";

const gazeCollapseDelayMs = 5_000;

export function Canvas({
  documentId,
  initialMode,
}: {
  documentId?: string | undefined;
  initialMode?: string | undefined;
}) {
  const { documents, loading } = useFocus();
  const doc = documentId ? documents.find((item) => item.id === documentId) : documents[0];
  if (loading || !doc) {
    return (
      <Shell>
        <div className="empty-state">
          <Layers size={35} />
          <h2>{documentId ? "This document is unavailable." : "Your canvas is empty."}</h2>
          <Button asChild>
            <Link to="/create">Create notes</Link>
          </Button>
        </div>
      </Shell>
    );
  }
  return <CanvasStudy key={doc.id} doc={doc} initialMode={initialMode} />;
}

function CanvasStudy({ doc, initialMode }: { doc: Document; initialMode?: string | undefined }) {
  const { user, dark, tracking, update, editDocument, checkRecall, startSession, endSession } =
    useFocus();
  const [mode, setMode] = useState(initialMode === "revision" ? "revision" : "notes");
  const [focus, setFocus] = useState<string | null>(null);
  const [mouseNote, setMouseNote] = useState<string | null>(null);
  const [gazeTargetId, setGazeTargetId] = useState<string | null>(null);
  const [collapseSeconds, setCollapseSeconds] = useState(0);
  const [dwell, setDwell] = useState<string | null>(null);
  const [last, setLast] = useState(0);
  const [swipe, setSwipe] = useState(false);
  const [current, setCurrent] = useState(0);
  const fullscreen = useCanvasFullscreen();
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const reels = useRef<HTMLDivElement>(null);
  const reelIndex = useRef(0);
  const [insights, setInsights] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [resetMessage, setResetMessage] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [sessionSaved, setSessionSaved] = useState(false);
  const [savingSession, setSavingSession] = useState(false);
  const closeSession = useRef<() => Promise<void>>(async () => {});
  const gazeTarget = useRef<string | null>(null);
  const canvasContent = useRef<HTMLElement>(null);
  const lastReadNote = useRef(doc.notes[0]?.id);
  const activeId = doc.id;
  const covered = doc.notes.filter((n) => (doc.views[n.id] || 0) > 0).length;
  const percent = doc.notes.length ? Math.round((covered / doc.notes.length) * 100) : 0;
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const selectNote = useCallback(
    (index: number) => {
      lastReadNote.current = doc.notes[index]?.id;
      setLast(index);
    },
    [doc.notes],
  );
  const viewed = useCallback(
    (index: number) => {
      const note = doc.notes[index];
      if (!note) return;
      selectNote(index);
      void editDocument(doc, { viewed: note.id }).catch(() => {});
    },
    [doc, editDocument, selectNote],
  );
  const cancelDwell = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setDwell(null);
  }, []);
  function enter(index: number) {
    if (!tracking) return;
    cancelDwell();
    const note = doc.notes[index];
    if (!note) return;
    setDwell(note.id);
    timer.current = setTimeout(() => {
      timer.current = null;
      setFocus(note.id);
      setDwell(null);
      viewed(index);
    }, 1000);
  }
  const leave = useCallback(() => {
    cancelDwell();
    setFocus(null);
  }, [cancelDwell]);
  useEffect(() => {
    if (!swipe || mode !== "notes") return;
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const step =
        e.key === "ArrowDown" || e.key === "ArrowRight"
          ? 1
          : e.key === "ArrowUp" || e.key === "ArrowLeft"
            ? -1
            : 0;
      if (!step) return;
      e.preventDefault();
      scrollToReel(current + step);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- scrollToReel only reads current
  }, [swipe, current, mode]);
  function scrollToReel(index: number) {
    const target = Math.max(0, Math.min(doc.notes.length - 1, index));
    const child = reels.current?.children[target] as HTMLElement | undefined;
    // Scroll only the reel container, never the page around it.
    if (child) reels.current?.scrollTo({ top: child.offsetTop, behavior: "smooth" });
  }
  useEffect(() => {
    const root = reels.current;
    if (!swipe || !root || mode !== "notes") return;
    reelIndex.current = current;
    root.scrollTop = (root.children[current] as HTMLElement | undefined)?.offsetTop ?? 0;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const index = Number((entry.target as HTMLElement).dataset["reelIndex"]);
          if (index === reelIndex.current) continue;
          reelIndex.current = index;
          setCurrent(index);
          viewed(index);
        }
      },
      { root, threshold: 0.6 },
    );
    Array.from(root.children).forEach((child) => observer.observe(child));
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- current is the initial scroll position
  }, [swipe, doc.notes.length, viewed, mode]);
  const gaze = useEyeTracking((id) => {
    if (mode !== "notes" || swipe || !tracking || mouseNote !== null) return;
    if (id === gazeTarget.current) return;
    gazeTarget.current = id;
    setGazeTargetId(id);
    const isQA = doc.layout === "Question & answer";
    if (isQA) leave();
    if (id && (isQA || id !== focus)) enter(doc.notes.findIndex((note) => note.id === id));
    else cancelDwell();
  });
  const { status: gazeStatus, stop: stopEyeTracking } = gaze;
  useEffect(() => {
    gazeTarget.current = null;
    setGazeTargetId(null);
    setMouseNote(null);
    leave();
  }, [mode, swipe, tracking, gazeStatus, doc.layout, leave]);
  const gazeControlsCards =
    mode === "notes" &&
    !swipe &&
    tracking &&
    gazeStatus === "tracking" &&
    doc.layout !== "Question & answer";
  const lookingAwayFromOpenNote = gazeControlsCards && focus !== null && gazeTargetId !== focus;
  useEffect(() => {
    if (!lookingAwayFromOpenNote) {
      setCollapseSeconds(0);
      return;
    }
    const deadline = performance.now() + gazeCollapseDelayMs;
    let countdownTimer: ReturnType<typeof setTimeout> | undefined;
    const tick = () => {
      if (gazeTarget.current === focus) return;
      const remainingMs = deadline - performance.now();
      if (remainingMs <= 0) {
        setFocus((current) => (current === focus ? null : current));
        return;
      }
      const remainingSeconds = Math.ceil(remainingMs / 1_000);
      setCollapseSeconds(remainingSeconds);
      const nextTickMs = remainingMs - (remainingSeconds - 1) * 1_000;
      countdownTimer = setTimeout(tick, Math.ceil(nextTickMs));
    };
    tick();
    return () => clearTimeout(countdownTimer);
  }, [focus, lookingAwayFromOpenNote]);
  const studyPaused = gaze.cue === "paused" || gaze.cue === "recap";
  useEffect(() => {
    const id = lastReadNote.current;
    if (gaze.cue !== "nudge" || !id) return;
    canvasContent.current
      ?.querySelector(`[data-gaze-note="${CSS.escape(id)}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [gaze.cue]);

  useEffect(() => {
    if (!tracking && gazeStatus !== "idle") stopEyeTracking();
  }, [tracking, gazeStatus, stopEyeTracking]);

  useEffect(() => {
    if (studyPaused) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [studyPaused]);
  useEffect(() => {
    setSessionSaved(false);
    setSeconds(0);
  }, [activeId, mode]);
  useEffect(() => {
    if (studyPaused || sessionSaved) return;
    if (!user) {
      void startSession(activeId, mode);
      return;
    }
    let cancelled = false;
    let closing: Promise<void> | null = null;
    const started = Promise.resolve().then(() => (cancelled ? null : startSession(activeId, mode)));
    void started.catch(() => {});
    const finish = () => {
      closing ??= started
        .then(async (id) => {
          if (id !== null) await endSession(id);
        })
        .catch((error) => {
          closing = null;
          throw error;
        });
      return closing;
    };
    const finishSilently = () => {
      void finish().catch(() => {});
    };
    closeSession.current = finish;
    window.addEventListener("pagehide", finishSilently);
    return () => {
      cancelled = true;
      window.removeEventListener("pagehide", finishSilently);
      finishSilently();
    };
  }, [activeId, mode, user, studyPaused, sessionSaved, startSession, endSession]);
  async function saveSession() {
    if (sessionSaved || savingSession) return;
    setSavingSession(true);
    try {
      if (user) {
        await closeSession.current();
      } else {
        update((s) => ({
          ...s,
          sessions: [
            {
              title: doc.title,
              covered,
              total: doc.notes.length,
              date: new Date().toISOString(),
              seconds,
            },
            ...s.sessions,
          ].slice(0, 30),
        }));
      }
      setSessionSaved(true);
    } catch {
      // The workspace displays the sync error.
    } finally {
      setSavingSession(false);
    }
  }
  function setLayout(layout: Layout) {
    void editDocument(doc, { layout }).catch(() => {});
    setMouseNote(null);
    leave();
  }
  const activeNote = doc.notes[current];
  if (!activeNote)
    return (
      <Shell>
        <div className="empty-state">This lesson has no notes yet.</div>
      </Shell>
    );
  const interruptedNote = doc.notes[last] ?? activeNote;
  const intervention = (
    <GazeIntervention
      cue={gaze.cue}
      note={interruptedNote}
      next={doc.notes[last + 1]}
      dismiss={() => gaze.resetCue(true)}
    />
  );
  function toggleFullscreen() {
    void fullscreen.toggle();
  }

  function renderNote(note: Note, index: number, isSwipe = false) {
    const isQA = doc.layout === "Question & answer";
    const open =
      isSwipe ||
      (gazeControlsCards ? (mouseNote ?? focus) === note.id : Boolean(expanded[note.id]));
    const visible = !isQA || revealed[note.id];
    const showCountdown = lookingAwayFromOpenNote && focus === note.id && collapseSeconds > 0;
    return (
      <article
        key={note.id}
        tabIndex={isSwipe ? undefined : 0}
        aria-label={note.title}
        data-gaze-reading="note"
        data-gaze-note={note.id}
        aria-expanded={isSwipe ? undefined : open}
        className={`note-card ${note.color} ${open ? "" : "collapsed"} ${(mouseNote ?? focus) === note.id ? "focused" : ""} ${gaze.cue === "highlight" && note.id === interruptedNote.id ? "gaze-highlight" : ""}`}
        onMouseEnter={isSwipe || gaze.status === "tracking" ? undefined : () => enter(index)}
        onMouseLeave={isSwipe || gaze.status === "tracking" ? undefined : leave}
        onFocus={isSwipe || gaze.status === "tracking" ? undefined : () => enter(index)}
        onBlur={isSwipe || gaze.status === "tracking" ? undefined : leave}
        onClick={
          isSwipe
            ? undefined
            : () => {
                if (gazeControlsCards) {
                  leave();
                  setMouseNote(open ? null : note.id);
                  if (mouseNote !== null) {
                    gazeTarget.current = null;
                    setGazeTargetId(null);
                  }
                  if (!open) viewed(index);
                  return;
                }
                setExpanded((state) => ({ ...state, [note.id]: !state[note.id] }));
                if (isQA && gazeStatus === "tracking" && !open) {
                  setRevealed((state) => ({ ...state, [note.id]: true }));
                }
                if (dwell || focus !== note.id) {
                  leave();
                  setFocus(note.id);
                  viewed(index);
                }
              }
        }
      >
        {showCountdown ? (
          <span
            className="note-collapse-countdown"
            role="timer"
            aria-label="Time until note closes"
          >
            {collapseSeconds}s
          </span>
        ) : (
          <span className="note-number">{String(index + 1).padStart(2, "0")}</span>
        )}
        {dwell === note.id && (
          <svg className="dwell-ring" viewBox="0 0 24 24">
            <circle cx="12" cy="12" r="10" />
          </svg>
        )}
        <h3>{isQA ? note.question : note.title}</h3>
        {!open ? null : visible ? (
          <>
            <p>{note.text}</p>
            {doc.id === "sample-0" && <Diagram index={index} />}
          </>
        ) : (
          <Button
            variant="outline"
            size="sm"
            className="mt-2"
            onClick={(e) => {
              e.stopPropagation();
              setRevealed((r) => ({ ...r, [note.id]: true }));
            }}
          >
            <Eye />
            Reveal explanation
          </Button>
        )}
        {open && (doc.views[note.id] ?? 0) > 0 && (
          <div className="note-card-footer">
            <span />
            <Check size={12} />
          </div>
        )}
      </article>
    );
  }
  return (
    <Shell contentRef={fullscreen.target} canvasExpanded={fullscreen.active}>
      <header className="canvas-top">
        <div className="canvas-title">
          <SubjectIcon subject={doc.subject} />
          <div>
            <h1 title={doc.title}>{doc.title}</h1>
            <p>
              GCSE {doc.subject} <span> / Your learning canvas</span>
            </p>
          </div>
        </div>
        <div className="canvas-top-actions">
          <div className="segmented">
            <Button
              size="sm"
              variant="ghost"
              className={mode === "notes" ? "selected" : ""}
              onClick={() => setMode("notes")}
            >
              Note-taking
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className={mode === "revision" ? "selected" : ""}
              onClick={() => {
                setMode("revision");
              }}
            >
              Revision
            </Button>
          </div>
          <EyeTrackingControls gaze={gaze} enabled={tracking} />
          {mode === "revision" && gaze.status === "tracking" && (
            <span className={`gaze-pill ${gaze.cue === "none" ? "" : "away"}`} role="status">
              <span className="dot" />
              Eye tracking on · {gaze.cue === "none" ? "focused" : "looking away"}
            </span>
          )}
          <Button
            size="sm"
            variant="outline"
            onClick={toggleFullscreen}
            aria-label={fullscreen.active ? "Exit fullscreen" : "Enter fullscreen"}
          >
            {fullscreen.active ? <Minimize2 /> : <Maximize2 />}
            {fullscreen.active ? "Exit fullscreen" : "Fullscreen"}
          </Button>
          <Button asChild variant="ghost" size="icon" className="canvas-settings" title="Settings">
            <Link to="/settings">
              <Settings2 />
            </Link>
          </Button>
        </div>
      </header>
      <span className="canvas-gaze-pointer" ref={gaze.pointer} aria-hidden="true" hidden />
      {mode === "notes" && (
        <div className="canvas-toolbar">
          <div className="toolbar-group">
            <Button asChild variant="ghost" size="icon" title="Back to dashboard">
              <Link
                to="/"
                onClick={() => {
                  if (!user) void saveSession();
                }}
              >
                <ArrowLeft />
              </Link>
            </Button>
            <div className="segmented layout-buttons" role="group" aria-label="Canvas layout">
              {layouts.map((l) => (
                <Button
                  key={l}
                  size="sm"
                  variant="ghost"
                  aria-pressed={doc.layout === l}
                  className={doc.layout === l ? "selected" : ""}
                  onClick={() => setLayout(l)}
                >
                  {l}
                </Button>
              ))}
            </div>
            <Button
              variant="ghost"
              size="icon"
              title={dark ? "Switch to light theme" : "Switch to dark theme"}
              onClick={() => update((s) => ({ ...s, dark: !s.dark }))}
            >
              {dark ? <Sun /> : <Moon />}
            </Button>
          </div>
          <div className="toolbar-group">
            <Button
              variant={swipe ? "default" : "outline"}
              onClick={() => {
                setSwipe(!swipe);
                if (!swipe) viewed(current);
                leave();
              }}
            >
              <Layers />
              {swipe ? "Exit swipe view" : "Swipe view"}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              title="Reset layout"
              onClick={() => {
                setLayout("Key ideas");
                setRevealed({});
                setExpanded({});
                gaze.resetCue(true);
                setCurrent(0);
                setResetMessage(true);
                setTimeout(() => setResetMessage(false), 2000);
              }}
            >
              <RotateCcw />
            </Button>
          </div>
        </div>
      )}
      <main ref={canvasContent} className={mode === "notes" ? "canvas-content" : undefined}>
        {mode === "revision" && (
          <>
            {(gaze.cue === "paused" || gaze.cue === "recap" || gaze.cue === "center") &&
              intervention}
            <RevisionStudy
              doc={doc}
              cue={gaze.cue}
              tracking={gaze.status === "tracking"}
              signedIn={Boolean(user)}
              checkRecall={(note, answer, attemptId) => checkRecall(doc, note, answer, attemptId)}
              onIdeaChange={selectNote}
              onViewed={viewed}
              dismissCue={() => gaze.resetCue(true)}
              setConfidence={(noteId, value) =>
                void editDocument(doc, { confidence: { [noteId]: value } }).catch(() => {})
              }
            />
          </>
        )}

        {mode === "notes" && (
          <>
            {intervention}
            {resetMessage && (
              <p className="notice" role="status">
                Your layout is reset. Your progress is still saved.
              </p>
            )}
            {swipe ? (
              <section className="swipe-stage">
                <div className="swipe-counter">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setSwipe(false);
                      if (!user) void saveSession();
                    }}
                  >
                    <ArrowLeft />
                    Back to canvas
                  </Button>
                  <span>
                    {current + 1} / {doc.notes.length}
                  </span>
                </div>
                <div className="reels" ref={reels} aria-label="Notes, scroll for the next one">
                  {doc.notes.map((note, index) => (
                    <div className="reel" key={note.id} data-reel-index={index}>
                      {renderNote(note, index, true)}
                      {index === doc.notes.length - 1 ? (
                        <Button
                          variant="outline"
                          className="w-full mt-4"
                          onClick={() => {
                            void saveSession();
                            setInsights(true);
                            setSwipe(false);
                          }}
                        >
                          Finish session <Check />
                        </Button>
                      ) : (
                        <button
                          type="button"
                          className="reel-hint"
                          onClick={() => scrollToReel(index + 1)}
                        >
                          Scroll for next <ChevronDown size={14} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            ) : (
              <>
                <div className="canvas-caption">
                  <span>
                    {doc.notes.length} notes · {doc.layout}
                  </span>
                </div>
                <div
                  data-gaze-tracking={gazeStatus === "tracking" || undefined}
                  className={`canvas-note-layout ${doc.layout === "Step by step" ? "steps-layout" : doc.layout === "Mind map" ? "mindmap-layout" : "note-grid"} ${focus ? "has-focus" : ""} ${gaze.cue === "nudge" ? "gaze-reading-layout" : ""}`}
                >
                  {doc.layout === "Mind map" && (
                    <div className="mindmap-center">
                      <Leaf size={20} className="inline mr-2" />
                      {doc.title}
                      <svg viewBox="0 0 500 35" className="w-full h-7 mt-2" aria-hidden="true">
                        <path
                          d="M250 0v12M80 32V12h340v20M250 12v20"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1"
                        />
                      </svg>
                    </div>
                  )}
                  {doc.notes.map((note, index) => renderNote(note, index))}
                </div>
              </>
            )}
          </>
        )}
        <div className={mode === "revision" ? "canvas-content" : undefined}>
          <section className="insights-toggle">
            <Button variant="ghost" onClick={() => setInsights(!insights)}>
              <span className="flex items-center gap-2">
                <Eye size={16} />
                Session insights
              </span>
              <ChevronDown className={insights ? "rotate-180" : ""} />
            </Button>
            {insights && (
              <div className="insights-body">
                <div className="insight-stats">
                  <div>
                    <strong>{covered}</strong>
                    <span>Cards viewed</span>
                  </div>
                  <div>
                    <strong>{doc.notes.length - covered}</strong>
                    <span>Not yet viewed</span>
                  </div>
                  <div>
                    <strong>
                      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
                    </strong>
                    <span>Session duration</span>
                  </div>
                  <div>
                    <strong>{percent}%</strong>
                    <span>Revision progress</span>
                  </div>
                </div>
                <div className="flex justify-between items-center">
                  <p className="privacy-line">
                    <ShieldCheck size={13} />
                    Eye data stays on this device.
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={sessionSaved || savingSession}
                    onClick={() => void saveSession()}
                  >
                    {sessionSaved ? "Session saved" : savingSession ? "Saving…" : "Save session"}
                  </Button>
                </div>
              </div>
            )}
          </section>
          <footer className="canvas-status">
            <span>
              {studyPaused
                ? "Study paused"
                : mode === "revision"
                  ? "Revision mode · A little recall goes a long way."
                  : "Note-taking mode · Follow along at your own pace."}
            </span>
            <span>
              {gaze.status === "tracking"
                ? "EyeTrax · Camera on"
                : tracking
                  ? "Mouse dwell enabled"
                  : "Focus tracking off"}
            </span>
          </footer>
        </div>
      </main>
    </Shell>
  );
}
