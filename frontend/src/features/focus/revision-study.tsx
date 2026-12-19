import { useEffect, useMemo, useRef, useState } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { focusApi, type QuestionDifficulty } from "./api";
import type { GazeCue } from "./gaze-rules";
import {
  evaluateAnswer,
  recallAnswerLimit,
  type Document,
  type Note,
  type RecallResult,
} from "./model";
import { Diagram } from "./note-diagram";

// Portal dialogs into the fullscreen canvas, or they render behind it.
function fullscreenContainer() {
  if (typeof document === "undefined") return undefined;
  return (
    (document.fullscreenElement as HTMLElement | null) ??
    document.querySelector<HTMLElement>(".app-shell[data-canvas-expanded] > .main-shell") ??
    undefined
  );
}

export type IdeaStatus = "got" | "partly" | "notyet" | "new";
const statusFromConfidence: Record<string, IdeaStatus> = {
  know: "got",
  partly: "partly",
  review: "notyet",
};
const confidenceFromStatus = { got: "know", partly: "partly", notyet: "review" } as const;
const statusLabel: Record<IdeaStatus | "now", string> = {
  got: "Got it",
  partly: "Partly",
  notyet: "Not yet",
  new: "New",
  now: "Now",
};
const priority: Record<IdeaStatus, number> = { notyet: 0, partly: 50, new: 100, got: 101 };
type CheckRecall = (note: Note, answer: string, attemptId: string) => Promise<RecallResult>;

type Difficulty = QuestionDifficulty;
type QuestionType = "Short answer" | "Multiple choice" | "Mix";
type PracticeQuestion = {
  prompt: string;
  ideas: number[];
  answer: string;
  options?: string[];
  hint: string;
};
type PracticeSet = { id: string; title: string; questions: PracticeQuestion[]; hints: boolean };

function listIdeas(numbers: number[]) {
  if (numbers.length <= 1) return numbers.join("");
  return `${numbers.slice(0, -1).join(", ")} and ${numbers[numbers.length - 1]}`;
}

function firstWords(text: string, count = 4) {
  const words = text.trim().split(/\s+/);
  return words.length > count ? `${words.slice(0, count).join(" ")}...` : text;
}

function shuffle<T>(items: T[], seed: number) {
  const out = [...items];
  let s = seed + 1;
  for (let i = out.length - 1; i > 0; i--) {
    s = (s * 9301 + 49297) % 233280;
    const j = Math.floor((s / 233280) * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

function buildQuestions(
  notes: Note[],
  ideas: number[],
  count: number,
  difficulty: Difficulty,
  type: QuestionType,
): PracticeQuestion[] {
  if (!ideas.length) return [];
  return Array.from({ length: count }, (_, i) => {
    const index = ideas[i % ideas.length]!;
    const note = notes[index]!;
    const harder = difficulty === "Harder" || (difficulty === "Mixed" && i % 2 === 1);
    const prompt = harder
      ? `Explain “${note.title}” in your own words, and say when it would matter.`
      : note.question || `What do you remember about “${note.title}”?`;
    const multiple = type === "Multiple choice" || (type === "Mix" && i % 2 === 1);
    const others = [...new Set(notes.map((n) => n.text))].filter((text) => text !== note.text);
    const options =
      multiple && others.length >= 1
        ? shuffle([note.text, ...shuffle(others, i).slice(0, 3)], index + i)
        : undefined;
    return {
      prompt: multiple ? note.question || `Which best describes “${note.title}”?` : prompt,
      ideas: [index + 1],
      answer: note.text,
      ...(options ? { options } : {}),
      hint: firstWords(note.text),
    };
  });
}

export function RevisionStudy({
  doc,
  cue,
  tracking,
  signedIn,
  checkRecall,
  setConfidence,
  onIdeaChange,
  onViewed,
  dismissCue,
}: {
  doc: Document;
  cue: GazeCue;
  tracking: boolean;
  signedIn: boolean;
  checkRecall: CheckRecall;
  setConfidence: (noteId: string, value: "know" | "partly" | "review") => void;
  onIdeaChange: (index: number) => void;
  onViewed: (index: number) => void;
  dismissCue: () => void;
}) {
  const priorities = doc.notes.map((note) => {
    const score = doc.recall?.[note.id]?.score;
    const status: IdeaStatus =
      score === undefined
        ? (statusFromConfidence[doc.confidence[note.id] ?? ""] ?? "new")
        : score === 0
          ? "notyet"
          : score === 100
            ? "got"
            : "partly";
    return { status, rank: score === undefined || score === 100 ? priority[status] : score };
  });
  const statuses = priorities.map(({ status }) => status);
  const order = doc.notes
    .map((_, i) => i)
    .sort((a, b) => priorities[a]!.rank - priorities[b]!.rank || a - b);
  const [view, setView] = useState<"idea" | "practice">("idea");
  const [current, setCurrent] = useState(() => order[0] ?? 0);
  const [visited, setVisited] = useState<number[]>([]);
  const quickIdeas = order.slice(0, 4);
  const quickSet: PracticeSet = useMemo(
    () => ({
      id: "quick",
      title: "Quick set",
      questions: buildQuestions(doc.notes, quickIdeas, 4, "Mixed", "Short answer"),
      hints: true,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- rebuild only when the ideas change
    [doc.notes, quickIdeas.join(",")],
  );
  const [sets, setSets] = useState<PracticeSet[]>([]);
  const [activeSet, setActiveSet] = useState<PracticeSet | null>(null);
  const [generating, setGenerating] = useState(false);
  const counts = {
    got: statuses.filter((s) => s === "got").length,
    partly: statuses.filter((s) => s === "partly").length,
    notyet: statuses.filter((s) => s === "notyet").length,
    new: statuses.filter((s) => s === "new").length,
  };
  const lookingAway = tracking && cue !== "none";

  useEffect(() => {
    if (view === "idea") onIdeaChange(current);
  }, [current, onIdeaChange, view]);

  function open(index: number) {
    setView("idea");
    setActiveSet(null);
    setCurrent(index);
  }

  function rate(status: Exclude<IdeaStatus, "new">) {
    const note = doc.notes[current];
    if (!note) return;
    setConfidence(note.id, confidenceFromStatus[status]);
    advance();
  }

  function advance() {
    const seen = [...visited, current];
    const next = order.find((index) => !seen.includes(index));
    setVisited(next === undefined ? [] : seen);
    open(next ?? order.find((index) => index !== current) ?? current);
  }

  const readySets = [quickSet, ...sets].filter((set) => set.questions.length);

  return (
    <div className="revision-layout">
      <aside className={`revision-sidebar ${lookingAway ? "dimmed" : ""}`}>
        <div className="revision-sidebar-head">
          <span className="revision-eyebrow muted">Key ideas</span>
          <p>
            {counts.got} got it · {counts.partly} partly · {counts.notyet} not yet · {counts.new}{" "}
            new
          </p>
        </div>
        <ol className="idea-list">
          {doc.notes.map((note, index) => {
            const active = view === "idea" && index === current;
            const badge = active ? "now" : statuses[index]!;
            return (
              <li key={note.id}>
                <button
                  type="button"
                  className={`idea-item ${active ? "active" : ""}`}
                  aria-current={active ? "step" : undefined}
                  onClick={() => open(index)}
                >
                  <span className="idea-number">{index + 1}</span>
                  <span className="idea-title">{note.title}</span>
                  <span className={`status-badge ${badge}`}>{statusLabel[badge]}</span>
                </button>
              </li>
            );
          })}
        </ol>
        <div className="revision-sidebar-foot">
          <button
            type="button"
            className={`practice-card ${view === "practice" ? "active" : ""}`}
            onClick={() => {
              setView("practice");
              setActiveSet(null);
            }}
          >
            <span className="practice-card-head">
              <strong>Practice questions</strong>
              <span className="ready-pill">{readySets.length} ready</span>
            </span>
            <span>Test if you can use your notes, not just remember them.</span>
          </button>
          <p className="revision-footnote">Ideas that need more practice come back first.</p>
        </div>
      </aside>
      <section className="revision-main" data-gaze-reading="quiz">
        {view === "idea" && doc.notes[current] ? (
          <IdeaRecall
            key={doc.notes[current]!.id}
            doc={doc}
            index={current}
            lookingAway={lookingAway}
            signedIn={signedIn}
            checkRecall={checkRecall}
            dismissCue={dismissCue}
            markViewed={() => onViewed(current)}
            rate={rate}
            advance={advance}
          />
        ) : activeSet ? (
          <PracticeRun key={activeSet.id} set={activeSet} done={() => setActiveSet(null)} />
        ) : (
          <PracticeHub
            notes={doc.notes}
            statuses={statuses}
            sets={readySets}
            generating={generating}
            start={setActiveSet}
            generate={async (options) => {
              setGenerating(true);
              try {
                const set = await createSet(doc.notes, options, signedIn);
                setSets((all) => [set, ...all]);
                setActiveSet(set);
              } finally {
                setGenerating(false);
              }
            }}
          />
        )}
      </section>
    </div>
  );
}

function IdeaRecall({
  doc,
  index,
  lookingAway,
  signedIn,
  checkRecall,
  dismissCue,
  markViewed,
  rate,
  advance,
}: {
  doc: Document;
  index: number;
  lookingAway: boolean;
  signedIn: boolean;
  checkRecall: CheckRecall;
  dismissCue: () => void;
  markViewed: () => void;
  rate: (status: Exclude<IdeaStatus, "new">) => void;
  advance: () => void;
}) {
  const note = doc.notes[index]!;
  const [answer, setAnswer] = useState("");
  const [shown, setShown] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  const [attemptId, setAttemptId] = useState<string>();
  const [result, setResult] = useState<RecallResult>();
  const show = () => {
    setShown(true);
    markViewed();
    dismissCue();
  };
  async function check() {
    const submitted = answer.trim();
    if (checking || !submitted) return;
    const id = attemptId ?? crypto.randomUUID();
    setAttemptId(id);
    setChecking(true);
    setError("");
    try {
      setResult(await checkRecall(note, submitted, id));
      show();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not check your answer. Try again.");
    } finally {
      setChecking(false);
    }
  }
  function next(status?: Exclude<IdeaStatus, "new">) {
    setAnswer("");
    setShown(false);
    setResult(undefined);
    setAttemptId(undefined);
    setError("");
    if (status) rate(status);
    else advance();
  }
  return (
    <div className="revision-panel">
      {lookingAway && !shown && (
        <div className="hint-banner" role="status">
          <div>
            <strong>Lost your place? No problem.</strong>
            <p>Here is a hint: it starts with “{firstWords(note.text)}”</p>
          </div>
          <Button variant="outline" size="lg" onClick={show} disabled={checking}>
            Show me the note
          </Button>
        </div>
      )}
      <span className="revision-eyebrow">
        Idea {index + 1} of {doc.notes.length}
      </span>
      <h2 className="revision-title">{note.title}</h2>
      {!shown ? (
        <>
          <p className="revision-prompt">
            What do you remember about this? A rough answer is fine.
          </p>
          <textarea
            className="revision-answer"
            aria-label="Your answer"
            placeholder="Type what you remember..."
            value={answer}
            maxLength={recallAnswerLimit}
            readOnly={checking}
            onChange={(e) => {
              setAnswer(e.target.value);
              setAttemptId(undefined);
              setError("");
            }}
          />
          {error && <p role="alert">{error}</p>}
          <div className="revision-actions">
            <Button size="lg" onClick={() => void check()} disabled={checking || !answer.trim()}>
              {checking ? "Checking…" : "Check my answer"}
            </Button>
            {!lookingAway && (
              <Button size="lg" variant="outline" onClick={show} disabled={checking}>
                Show me the note
              </Button>
            )}
            <Button
              size="lg"
              variant="ghost"
              className="skip"
              onClick={() => next()}
              disabled={checking}
            >
              Skip for now
            </Button>
          </div>
        </>
      ) : (
        <>
          {answer.trim() && (
            <div className="answer-box">
              <span className="revision-eyebrow muted">Your answer</span>
              <p>{answer}</p>
            </div>
          )}
          {result && <RecallFeedback result={result} signedIn={signedIn} />}
          <div className="note-box">
            <span className="revision-eyebrow">The note</span>
            <p>{note.text}</p>
            {doc.id === "sample-0" && <Diagram index={index} />}
          </div>
          {result ? (
            <div className="revision-actions">
              <Button size="lg" onClick={() => next()}>
                {doc.notes.length === 1 ? "Try again" : "Next idea"}
              </Button>
            </div>
          ) : (
            <>
              <h3 className="rating-title">How well did you know it?</h3>
              <div className="rating-row">
                <button type="button" className="rating got" onClick={() => next("got")}>
                  <strong>Got it</strong>
                  <span>Seen less often</span>
                </button>
                <button type="button" className="rating partly" onClick={() => next("partly")}>
                  <strong>Partly</strong>
                  <span>Comes back soon</span>
                </button>
                <button type="button" className="rating notyet" onClick={() => next("notyet")}>
                  <strong>Not yet</strong>
                  <span>Comes back first</span>
                </button>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

function RecallFeedback({ result, signedIn }: { result: RecallResult; signedIn: boolean }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const { correct, missed, misconceptions } = result.feedback;
  const sections = [
    {
      title: signedIn ? "What you got right" : "Points your answer matched",
      points: correct,
      empty: "No key points recalled yet.",
    },
    {
      title: signedIn ? "What you missed" : "Points to review",
      points: missed,
      empty: "You covered all the key points.",
    },
    { title: "Misconceptions to revisit", points: misconceptions, empty: "" },
  ];
  return (
    <section className="recall-feedback" aria-label="Recall feedback" aria-live="polite">
      <h3 ref={heading} tabIndex={-1}>
        {result.score}% recalled
      </h3>
      {!signedIn && <p>On-device estimate based on keyword matches.</p>}
      {sections
        .filter(({ points, empty }) => points.length || empty)
        .map(({ title, points, empty }) => (
          <div className="note-box" key={title}>
            <h4>{title}</h4>
            {points.length ? (
              <ul>
                {points.map((point, index) => (
                  <li key={index}>{point}</li>
                ))}
              </ul>
            ) : (
              <p>{empty}</p>
            )}
          </div>
        ))}
    </section>
  );
}

type GenerateOptions = {
  ideas: number[];
  count: number;
  difficulty: Difficulty;
  type: QuestionType;
  hints: boolean;
};

async function createSet(
  notes: Note[],
  options: GenerateOptions,
  signedIn: boolean,
): Promise<PracticeSet> {
  const id = `set-${Date.now()}`;
  const title = `${options.difficulty} set`;
  if (signedIn && options.type === "Multiple choice") {
    try {
      const context = options.ideas
        .map((i) => `${notes[i]!.title}\n${notes[i]!.text}`)
        .join("\n\n");
      const generated = await focusApi.questions(context, options.count, options.difficulty);
      if (generated.length === options.count) {
        return {
          id,
          title,
          hints: options.hints,
          questions: generated.map((q) => ({
            prompt: q.question,
            ideas: options.ideas.map((i) => i + 1),
            answer: q.correct_answer,
            options: q.options,
            hint: firstWords(q.correct_answer, 3),
          })),
        };
      }
    } catch {
      // Fall back to questions built from the notes on this device.
    }
  }
  return {
    id,
    title,
    hints: options.hints,
    questions: buildQuestions(
      notes,
      options.ideas,
      options.count,
      options.difficulty,
      options.type,
    ),
  };
}

function PracticeHub({
  notes,
  statuses,
  sets,
  generating,
  start,
  generate,
}: {
  notes: Note[];
  statuses: IdeaStatus[];
  sets: PracticeSet[];
  generating: boolean;
  start: (set: PracticeSet) => void;
  generate: (options: GenerateOptions) => Promise<void>;
}) {
  const [dialog, setDialog] = useState(false);
  return (
    <div className="revision-panel">
      <span className="revision-eyebrow">Practice</span>
      <h2 className="revision-title">Practice questions</h2>
      <p className="revision-prompt">
        Questions that check whether you can use your notes, not just remember them.
      </p>
      <div className="generate-card">
        <div>
          <strong>Generate new questions</strong>
          <p>Choose how many, how hard, and which ideas.</p>
        </div>
        <Button size="lg" onClick={() => setDialog(true)}>
          Generate questions
        </Button>
      </div>
      {sets.length > 0 && (
        <>
          <span className="revision-eyebrow muted section-label">Ready for you</span>
          <div className="set-list">
            {sets.map((set) => {
              const ideas = [...new Set(set.questions.flatMap((q) => q.ideas))].sort(
                (a, b) => a - b,
              );
              return (
                <div className="set-row" key={set.id}>
                  <div>
                    <strong>
                      {set.title} · {set.questions.length} questions
                    </strong>
                    <p>
                      {ideas.length > 1 ? "Mixes ideas" : "Idea"} {listIdeas(ideas)} · Made from
                      your notes
                    </p>
                  </div>
                  <Button size="lg" variant="outline" onClick={() => start(set)}>
                    Start
                  </Button>
                </div>
              );
            })}
          </div>
        </>
      )}
      <GenerateDialog
        open={dialog}
        onOpenChange={setDialog}
        notes={notes}
        statuses={statuses}
        generating={generating}
        generate={async (options) => {
          await generate(options);
          setDialog(false);
        }}
      />
    </div>
  );
}

function Choice({
  selected,
  onClick,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      className={`choice ${selected ? "selected" : ""}`}
      aria-pressed={selected}
      onClick={onClick}
    >
      {selected && <Check size={16} strokeWidth={3} />}
      {children}
    </button>
  );
}

const difficultyHelp: Record<Difficulty, string> = {
  Easier: "Easier questions check what the note says.",
  Mixed: "Mixed has some recall and some application questions.",
  Harder: "Harder questions ask you to apply and explain ideas.",
};

function GenerateDialog({
  open,
  onOpenChange,
  notes,
  statuses,
  generating,
  generate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  notes: Note[];
  statuses: IdeaStatus[];
  generating: boolean;
  generate: (options: GenerateOptions) => Promise<void>;
}) {
  const needsWork = statuses
    .map((s, i) => (s === "notyet" || s === "partly" ? i : -1))
    .filter((i) => i >= 0);
  const [which, setWhich] = useState<"needs" | "all" | "pick">(needsWork.length ? "needs" : "all");
  const [picked, setPicked] = useState<number[]>([]);
  const [count, setCount] = useState<number | "custom">(5);
  const [custom, setCustom] = useState(8);
  const [difficulty, setDifficulty] = useState<Difficulty>("Mixed");
  const [type, setType] = useState<QuestionType>("Short answer");
  const [hints, setHints] = useState(true);
  const all = notes.map((_, i) => i);
  const ideas = which === "needs" ? needsWork : which === "all" ? all : picked;
  const total = count === "custom" ? Math.max(1, Math.min(30, Math.trunc(custom) || 1)) : count;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="generate-dialog" container={fullscreenContainer()}>
        <DialogTitle>Generate practice questions</DialogTitle>
        <DialogDescription>Based only on your notes.</DialogDescription>
        <div className="dialog-field">
          <h4>Which ideas?</h4>
          <div className="choice-row">
            {needsWork.length > 0 && (
              <Choice selected={which === "needs"} onClick={() => setWhich("needs")}>
                Needs work first
              </Choice>
            )}
            <Choice selected={which === "all"} onClick={() => setWhich("all")}>
              All {notes.length} ideas
            </Choice>
            <Choice selected={which === "pick"} onClick={() => setWhich("pick")}>
              Pick ideas...
            </Choice>
          </div>
          {which === "pick" && (
            <div className="choice-row compact">
              {notes.map((note, i) => (
                <Choice
                  key={note.id}
                  selected={picked.includes(i)}
                  onClick={() =>
                    setPicked((p) => (p.includes(i) ? p.filter((x) => x !== i) : [...p, i].sort()))
                  }
                >
                  {i + 1}. {note.title}
                </Choice>
              ))}
            </div>
          )}
          <p className="dialog-help">
            {ideas.length
              ? `Covers ${ideas.length === 1 ? "idea" : "ideas"} ${listIdeas(ideas.map((i) => i + 1))}.`
              : "Pick at least one idea."}
          </p>
        </div>
        <div className="dialog-field">
          <h4>How many questions?</h4>
          <div className="choice-row">
            {[3, 5, 10, 15].map((n) => (
              <Choice key={n} selected={count === n} onClick={() => setCount(n)}>
                {n}
              </Choice>
            ))}
            <Choice selected={count === "custom"} onClick={() => setCount("custom")}>
              Custom
            </Choice>
            {count === "custom" && (
              <input
                type="number"
                min={1}
                max={30}
                aria-label="Number of questions"
                className="custom-count"
                value={custom}
                onChange={(e) => setCustom(Number(e.target.value))}
              />
            )}
          </div>
        </div>
        <div className="dialog-field">
          <h4>Difficulty</h4>
          <div className="choice-row">
            {(["Easier", "Mixed", "Harder"] as const).map((d) => (
              <Choice key={d} selected={difficulty === d} onClick={() => setDifficulty(d)}>
                {d}
              </Choice>
            ))}
          </div>
          <p className="dialog-help">{difficultyHelp[difficulty]}</p>
        </div>
        <div className="dialog-field">
          <h4>Question type</h4>
          <div className="choice-row">
            {(["Short answer", "Multiple choice", "Mix"] as const).map((t) => (
              <Choice key={t} selected={type === t} onClick={() => setType(t)}>
                {t}
              </Choice>
            ))}
          </div>
        </div>
        <div className="dialog-toggle">
          <div>
            <h4>Allow hints</h4>
            <p className="dialog-help">A hint shows the first words of the note.</p>
          </div>
          <Switch checked={hints} onCheckedChange={setHints} aria-label="Allow hints" />
        </div>
        <div className="dialog-actions">
          <Button
            size="lg"
            disabled={!ideas.length || generating}
            onClick={() => void generate({ ideas, count: total, difficulty, type, hints })}
          >
            {generating ? "Generating…" : `Generate ${total} questions`}
          </Button>
          <Button size="lg" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <span className="dialog-help">Takes a few seconds</span>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function PracticeRun({ set, done }: { set: PracticeSet; done: () => void }) {
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState("");
  const [checked, setChecked] = useState(false);
  const [hint, setHint] = useState(false);
  const [score, setScore] = useState(0);
  const question = set.questions[index];

  if (!question) {
    return (
      <div className="revision-panel">
        <span className="revision-eyebrow">Practice · Finished</span>
        <h2 className="revision-title">Nice work.</h2>
        <p className="revision-prompt">
          You got {score} of {set.questions.length} questions right or close.
        </p>
        <div className="revision-actions">
          <Button size="lg" onClick={done}>
            Back to practice
          </Button>
        </div>
      </div>
    );
  }

  const correct = question.options
    ? answer === question.answer
    : evaluateAnswer(answer, question.answer).good;
  function next() {
    setIndex((i) => i + 1);
    setAnswer("");
    setChecked(false);
    setHint(false);
  }
  return (
    <div className="revision-panel">
      <div className="practice-head">
        <span className="revision-eyebrow">
          Practice · Question {index + 1} of {set.questions.length}
        </span>
        <span className="progress-dashes" aria-hidden="true">
          {set.questions.map((_, i) => (
            <span key={i} className={i <= index ? "on" : ""} />
          ))}
        </span>
      </div>
      <h2 className="revision-title question">{question.prompt}</h2>
      <p className="question-meta">
        {question.ideas.length > 1 ? "Mixes ideas" : "From idea"} {listIdeas(question.ideas)} ·
        Based on your notes
      </p>
      {hint && !checked && <p className="hint-line">Hint: it starts with “{question.hint}”</p>}
      {question.options ? (
        <div className="option-list">
          {question.options.map((option) => (
            <button
              type="button"
              key={option}
              disabled={checked}
              className={`option ${answer === option ? "selected" : ""} ${checked && option === question.answer ? "right" : ""} ${checked && answer === option && option !== question.answer ? "wrong" : ""}`}
              onClick={() => setAnswer(option)}
            >
              {option}
            </button>
          ))}
        </div>
      ) : (
        <textarea
          className="revision-answer"
          aria-label="Your answer"
          placeholder="Explain it in your own words..."
          value={answer}
          readOnly={checked}
          onChange={(e) => setAnswer(e.target.value)}
        />
      )}
      {checked && (
        <div className={`note-box ${correct ? "" : "warn"}`}>
          <span className="revision-eyebrow">{correct ? "Nicely done" : "From your notes"}</span>
          <p>{question.answer}</p>
        </div>
      )}
      <div className="revision-actions">
        {checked ? (
          <Button size="lg" onClick={next}>
            {index + 1 === set.questions.length ? "Finish" : "Next question"}
          </Button>
        ) : (
          <>
            <Button
              size="lg"
              disabled={!answer.trim()}
              onClick={() => {
                setChecked(true);
                if (correct) setScore((s) => s + 1);
              }}
            >
              Check my answer
            </Button>
            {set.hints && !hint && (
              <Button size="lg" variant="outline" onClick={() => setHint(true)}>
                Give me a hint
              </Button>
            )}
          </>
        )}
        {!checked && (
          <Button size="lg" variant="ghost" className="skip" onClick={next}>
            Skip for now
          </Button>
        )}
      </div>
    </div>
  );
}
