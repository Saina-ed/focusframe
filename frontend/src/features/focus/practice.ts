import type { QuestionDifficulty } from "./api";
import { recallTerms, sourceSentences, type Note } from "./model";

export type QuestionType = "Short answer" | "Multiple choice" | "Mix";
export type PracticeQuestion = {
  prompt: string;
  ideas: number[];
  answer: string;
  expected?: string[];
  options?: string[];
  hint: string;
};

function shuffle<T>(items: T[], seed: number) {
  const shuffled = [...items];
  let value = seed + 1;
  for (let index = shuffled.length - 1; index > 0; index--) {
    value = (value * 9301 + 49297) % 233280;
    const next = Math.floor((value / 233280) * (index + 1));
    [shuffled[index], shuffled[next]] = [shuffled[next]!, shuffled[index]!];
  }
  return shuffled;
}

export function buildQuestions(
  notes: Note[],
  ideas: number[],
  count: number,
  difficulty: QuestionDifficulty,
  type: QuestionType,
): PracticeQuestion[] {
  const choices = new Map(
    notes.flatMap(({ text }) => recallTerms(text)).map(({ key, term }) => [key, term]),
  );
  const candidates = ideas.map((idea) =>
    sourceSentences(notes[idea]!.text).flatMap((fact) => {
      const predicate = fact.match(
        /\b(?:have|has|is|are|include[sd]?|contain[sd]?|convert[s]?|release[s]?)\s+/i,
      );
      const detail = predicate
        ? recallTerms(fact.slice(predicate.index! + predicate[0].length))
        : [];
      const terms = new Map([...detail, ...recallTerms(fact)].map(({ key, term }) => [key, term]));
      const entries = [...terms];
      return entries.map(([key, term], index) => ({
        idea,
        fact,
        key,
        term,
        second: entries[index + 1]?.[1],
      }));
    }),
  );
  const questions: PracticeQuestion[] = [];
  const prompts = new Set<string>();
  const rounds = Math.max(0, ...candidates.map((ideas) => ideas.length));
  for (let round = 0; round < rounds && questions.length < count; round++) {
    for (const rows of candidates) {
      const candidate = rows[round];
      if (!candidate) continue;
      const { idea, fact, key, term, second } = candidate;
      const multiple = type === "Multiple choice" || (type === "Mix" && questions.length % 2 === 1);
      const harder = difficulty === "Harder" || (difficulty === "Mixed" && round % 2 === 1);
      const expected = !multiple && harder && second ? [term, second] : [term];
      const blanks = fact.replace(/[\p{L}\p{N}]+/gu, (word) =>
        expected.some((item) => item.toLowerCase() === word.toLowerCase()) ? "_____" : word,
      );
      const prompt = `Complete the note\u2019s statement. “${blanks}”`;
      if (prompts.has(prompt)) continue;
      prompts.add(prompt);
      const distractors = multiple
        ? shuffle(
            [...choices].filter(([choice]) => choice !== key).map(([, value]) => value),
            idea + round,
          ).slice(0, 3)
        : [];
      questions.push({
        prompt,
        ideas: [idea + 1],
        answer: fact,
        expected,
        hint: expected.map((answer) => `${Array.from(answer).slice(0, 2).join("")}…`).join(", "),
        ...(distractors.length
          ? { options: shuffle([term, ...distractors], idea + round + 3) }
          : {}),
      });
      if (questions.length === count) break;
    }
  }
  return questions;
}
