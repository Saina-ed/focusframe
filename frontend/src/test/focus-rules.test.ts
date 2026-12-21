import { describe, expect, it } from "vitest";
import {
  biologyNotes,
  estimateRecall,
  evaluateAnswer,
  generateNotes,
  quizAfter,
  sampleDocuments,
} from "@/features/focus/model";

describe("Focus Frame learning rules", () => {
  it("places recall quizzes after note 4 and note 8, excluding the final note", () => {
    expect(biologyNotes.map((_, i) => i).filter((i) => quizAfter(i, 9))).toEqual([3, 7]);
  });

  it("makes notes only from the supplied photosynthesis material", () => {
    const source =
      "Photosynthesis uses chlorophyll to make glucose. It requires sunlight and water.";
    const notes = generateNotes(source, "Balanced");
    expect(notes).toHaveLength(1);
    expect(notes[0]!.text).toBe(
      "Photosynthesis uses chlorophyll to make glucose.\nIt requires sunlight and water.",
    );
    expect(notes[0]!.title).not.toContain("light reactions");
  });

  it("credits the nucleus and identifies the missing cell structures", () => {
    const note = sampleDocuments()[1]!.notes[0]!;
    const partial = estimateRecall(
      "The nucleus controls the cell and mitochondria release energy",
      note,
    );
    expect(partial.score).toBe(33);
    expect(partial.feedback.correct).toEqual(["Animal cells have a nucleus."]);
    expect(partial.feedback.missed).toEqual([
      "Animal cells have cytoplasm.",
      "Animal cells have cell membrane.",
    ]);
    expect(estimateRecall("There is a cell membrane, a nucleus, and cytoplasm.", note).score).toBe(
      100,
    );
  });

  it("gives no credit to an unrelated answer", () => {
    const reference = "Chlorophyll absorbs light energy for photosynthesis.";
    expect(evaluateAnswer("I like football", reference).good).toBe(false);
    expect(evaluateAnswer("Chlorophyll absorbs light energy", reference).good).toBe(true);
  });
});
