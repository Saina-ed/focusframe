export type Layout = "Key ideas" | "Step by step" | "Question & answer" | "Mind map";
export type Note = {
  id: string;
  title: string;
  text: string;
  topic: string;
  color: string;
  question: string;
};
export type RecallFeedback = { correct: string[]; missed: string[]; misconceptions: string[] };
export type RecallSummary = { score: number; createdAt: string };
export type RecallResult = RecallSummary & { id: string; feedback: RecallFeedback };
export type Document = {
  id: string;
  title: string;
  subject: string;
  notes: Note[];
  views: Record<string, number>;
  created: string;
  opened: string;
  layout: Layout;
  confidence: Record<string, string>;
  recall?: Record<string, RecallSummary>;
  guestRecallAttempts?: (RecallResult & { noteId: string; answer: string })[];
};
export const recallAnswerLimit = 4000;
export const layouts: Layout[] = ["Key ideas", "Step by step", "Question & answer"];
export const biologyNotes: Note[] = [
  [
    "What is photosynthesis?",
    "Plants convert light energy into chemical energy stored in glucose.",
    "The basics",
    "blue",
    "What is photosynthesis?",
  ],
  [
    "Where does it happen?",
    "Photosynthesis takes place in chloroplasts. They contain the green pigment chlorophyll.",
    "Inside the leaf",
    "green",
    "Where does photosynthesis take place?",
  ],
  [
    "The word equation",
    "Carbon dioxide + water → glucose + oxygen. Light energy and chlorophyll are needed.",
    "The basics",
    "blue",
    "What is the word equation for photosynthesis?",
  ],
  [
    "The light reactions",
    "Chlorophyll absorbs light energy. This powers reactions that release oxygen and store energy for making glucose.",
    "Light & energy",
    "lavender",
    "What happens when chlorophyll absorbs light?",
  ],
  [
    "Making carbohydrates",
    "Carbon dioxide is used to make carbohydrates using energy from the light reactions. This stage is called the Calvin cycle.",
    "Making glucose",
    "peach",
    "How is carbon dioxide used to make carbohydrates?",
  ],
  [
    "Role of chlorophyll",
    "Chlorophyll absorbs light, providing the energy needed for photosynthesis.",
    "Inside the leaf",
    "green",
    "What is the role of chlorophyll?",
  ],
  [
    "Limiting factors",
    "Light intensity, carbon dioxide concentration and temperature can limit the rate of photosynthesis.",
    "Limiting factors",
    "yellow",
    "Name three limiting factors of photosynthesis.",
  ],
  [
    "Effect of light intensity",
    "More light increases the rate until another factor becomes limiting. The rate then levels off.",
    "Limiting factors",
    "yellow",
    "Why does increasing light eventually stop increasing the rate?",
  ],
  [
    "Testing photosynthesis",
    "Measure oxygen production in pondweed. Change one factor and keep the others constant for a fair test.",
    "Investigating",
    "peach",
    "How could you investigate the rate of photosynthesis?",
  ],
].map((n, i) => ({
  id: `note-${i}`,
  title: n[0] ?? "",
  text: n[1] ?? "",
  topic: n[2] ?? "",
  color: n[3] ?? "blue",
  question: n[4] ?? "",
}));
export function makeDocument(
  title: string,
  subject: string,
  notes: Note[],
  layout: Layout = "Key ideas",
): Document {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    title,
    subject,
    notes,
    views: {},
    created: now,
    opened: now,
    layout,
    confidence: {},
  };
}
export function sampleDocuments(): Document[] {
  const names = [
    ["Photosynthesis", "Biology"],
    ["Cell Structure", "Biology"],
    ["Energy Transfers", "Physics"],
    ["Quadratic Equations", "Mathematics"],
  ];
  const content = [
    biologyNotes,
    [
      "Animal cells have a nucleus, cytoplasm and cell membrane.",
      "Plant cells also have a cell wall, chloroplasts and a permanent vacuole.",
      "The nucleus contains genetic material and controls cell activities.",
      "Mitochondria are the site of aerobic respiration.",
    ],
    [
      "Energy can be stored in kinetic, thermal, chemical and gravitational stores.",
      "Energy is conserved: it cannot be created or destroyed.",
      "Energy transfers occur by heating, waves, electric currents and forces.",
      "Efficiency is useful energy output divided by total energy input.",
    ],
    [
      "A quadratic equation contains a squared variable.",
      "Factorise an expression by finding two numbers whose product and sum match.",
      "For x² + 5x + 6 = 0, write (x + 2)(x + 3) = 0.",
      "Each factor can equal zero, so x = −2 or x = −3.",
    ],
  ];
  return names.map(([title, subject], i) => {
    const raw = content[i];
    const notes =
      i === 0
        ? biologyNotes
        : (raw as string[]).map((text, j) => ({
            id: `note-${j}`,
            title: [
              [],
              ["Animal cell structures", "Plant cell structures", "The nucleus", "Mitochondria"],
              ["Energy stores", "Conservation of energy", "Energy transfer pathways", "Efficiency"],
              ["Quadratic equations", "Factorisation", "Factoring an example", "Solving for x"],
            ][i]?.[j],
            text,
            topic: title,
            color: ["green", "blue", "peach", "lavender"][j],
            question: `What do you remember about “${text.split(/\s+/).slice(0, 4).join(" ")}”?`,
          }));
    const d = makeDocument(
      title ?? "Lesson",
      subject ?? "Other",
      notes.map((n) => ({
        ...n,
        title: n.title ?? "Key concept",
        topic: n.topic ?? "Lesson",
        color: n.color ?? "blue",
      })),
    );
    d.id = `sample-${i}`;
    if (i === 0)
      d.views = { "note-0": 2, "note-1": 1, "note-2": 1, "note-3": 1, "note-4": 1, "note-5": 1 };
    return d;
  });
}
export function sourceSentences(text: string) {
  return text
    .split(/\n+|(?<=[.!?])\s+/)
    .map((line) => line.trim())
    .filter(Boolean);
}

export function generateNotes(text: string, density: string): Note[] {
  const source = text.trim();
  if (!source) return [];
  const wordLimit = density === "Concise" ? 45 : density === "Detailed" ? 22 : 32;
  const wordCount = source.split(/\s+/).length;
  const maxNotes = Math.min(10, Math.ceil(wordCount / wordLimit));
  const size = Math.ceil(wordCount / maxNotes);
  const groups: string[] = [];
  let group = "";
  let length = 0;
  for (const sentence of sourceSentences(source)) {
    const words = sentence.split(/\s+/);
    if (group && length + words.length > size && groups.length < maxNotes - 1) {
      groups.push(group);
      group = "";
      length = 0;
    }
    group = group ? `${group}\n${sentence}` : sentence;
    length += words.length;
  }
  if (group) groups.push(group);
  const colors = ["blue", "green", "lavender", "peach", "yellow"];
  return groups.map((content, index) => {
    const title = content
      .split(/\s+/)
      .slice(0, 6)
      .join(" ")
      .slice(0, 110)
      .replace(/[.!?:,;]$/, "");
    return {
      id: `note-${index}`,
      title,
      text: content,
      topic: "Key idea",
      color: colors[index % colors.length]!,
      question: `What do you remember about “${title}”?`,
    };
  });
}

export function quizAfter(index: number, length: number) {
  return (index + 1) % 4 === 0 && index + 1 < length;
}

const fillerWords = new Set([
  "about",
  "also",
  "and",
  "are",
  "been",
  "being",
  "can",
  "could",
  "does",
  "each",
  "from",
  "had",
  "has",
  "have",
  "into",
  "its",
  "may",
  "more",
  "most",
  "must",
  "other",
  "such",
  "than",
  "that",
  "the",
  "their",
  "them",
  "then",
  "these",
  "they",
  "this",
  "those",
  "through",
  "used",
  "using",
  "was",
  "were",
  "what",
  "when",
  "where",
  "which",
  "while",
  "will",
  "with",
  "would",
]);
const alternateForms: Record<string, string> = {
  nuclei: "nucleus",
  mitochondrion: "mitochondria",
  contained: "contain",
  contains: "contain",
  controls: "control",
  controlling: "control",
  releases: "release",
  releasing: "release",
};

function recallKey(word: string) {
  const lower = word.toLowerCase().normalize("NFKC");
  return (
    alternateForms[lower] ??
    (lower.length > 3 && lower.endsWith("s") && !/(ss|us|is)$/.test(lower)
      ? lower.slice(0, -1)
      : lower)
  );
}

export function recallTerms(text: string) {
  return [...text.matchAll(/[\p{L}\p{N}]+/gu)]
    .filter(
      ([term]) => !fillerWords.has(term.toLowerCase()) && (term.length > 1 || /\p{N}/u.test(term)),
    )
    .map(([term]) => ({ term, key: recallKey(term) }));
}

function recallPoints(text: string) {
  return sourceSentences(text).flatMap((fact) => {
    const items = fact.match(
      /^(.+?\b(?:have|has|include[sd]?|contain[sd]?|such as|consist of)\s+)(.+)$/i,
    );
    if (!items) return [{ fact, target: fact, partial: true }];
    const parts = items[2]!
      .split(/,\s*|\s+(?:and|or)\s+/i)
      .map((part) => part.replace(/^(?:and|or)\s+/i, "").trim())
      .filter(Boolean);
    if (parts.length < 2 || parts.some((part) => part.split(/\s+/).length > 7)) {
      return [{ fact, target: fact, partial: true }];
    }
    return parts.map((part) => ({
      fact: `${items[1]}${part.replace(/[.!?]$/, "")}.`,
      target: part,
      partial: false,
    }));
  });
}

export function gradeRecall(answer: string, reference: string, expected?: string[]) {
  const feedback: RecallFeedback = { correct: [], missed: [], misconceptions: [] };
  const answerKeys = new Set(recallTerms(answer).map(({ key }) => key));
  const points =
    expected?.map((term) => ({ fact: term, target: term, partial: false })) ??
    recallPoints(reference);
  let earned = 0;
  for (const { fact, target, partial } of points) {
    const terms = new Map(recallTerms(target).map(({ term, key }) => [key, term]));
    const matched = [...terms].filter(([key]) => answerKeys.has(key)).map(([, term]) => term);
    if (!terms.size) {
      if (answer.trim().toLowerCase() === target.trim().toLowerCase()) {
        earned += 1;
        feedback.correct.push(fact);
      } else {
        feedback.missed.push(fact);
      }
    } else {
      if (matched.length === terms.size) {
        earned += 1;
        feedback.correct.push(fact);
      } else {
        if (partial && matched.length) {
          earned += matched.length / terms.size;
          feedback.correct.push(matched.join(", "));
        }
        feedback.missed.push(fact);
      }
    }
  }
  return { feedback, score: points.length ? Math.round((100 * earned) / points.length) : 0 };
}

export function evaluateAnswer(answer: string, model: string) {
  const result = gradeRecall(answer, model);
  return { good: result.score >= 50, matches: result.feedback.correct };
}

export function estimateRecall(answer: string, note: Note) {
  return gradeRecall(answer, note.text);
}
