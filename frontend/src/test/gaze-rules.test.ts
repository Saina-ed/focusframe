import { describe, expect, it } from "vitest";
import { gazeKind } from "@/features/focus/gaze-observation";
import { GazeRules, type GazeKind, type GazeObservation } from "@/features/focus/gaze-rules";

function clock() {
  const rules = new GazeRules();
  let at = 0;
  return {
    rules,
    play(ms: number, kind: GazeKind, point?: (index: number) => GazeObservation["point"]) {
      for (let index = 0; index < ms / 100; index++) {
        const sample = point?.(index);
        at += 100;
        rules.observe({ at, kind, ...(sample ? { point: sample } : {}) });
      }
      return rules.cue;
    },
    gap(ms: number) {
      at += ms;
    },
  };
}

describe("Focus Frame gaze rules", () => {
  it("highlights, reformats, then pauses only once sustained gaze crosses each threshold", () => {
    const gaze = clock();
    expect(gaze.play(3_000, "eye-away")).toBe("none");
    expect(gaze.play(100, "eye-away")).toBe("highlight");
    expect(gaze.play(9_900, "eye-away")).toBe("highlight");
    expect(gaze.play(100, "eye-away")).toBe("nudge");
    expect(gaze.play(16_900, "head-away")).toBe("nudge");
    expect(gaze.play(100, "head-away")).toBe("paused");
    expect(gaze.play(1_000, "reading")).toBe("recap");
  });

  it("ignores short glances and nudges on the third distinct sustained look away", () => {
    const gaze = clock();
    for (let index = 0; index < 8; index++) {
      expect(gaze.play(300, "eye-away")).toBe("none");
      expect(gaze.play(700, "reading")).toBe("none");
    }
    for (let index = 0; index < 2; index++) {
      expect(gaze.play(1_500, "eye-away")).toBe("none");
      expect(gaze.play(1_000, "reading")).toBe("none");
    }
    expect(gaze.play(1_500, "eye-away")).toBe("nudge");
  });

  it.each(["no-face", "eyes-closed"] as const)(
    "pauses on sustained %s and offers a recap on return",
    (kind) => {
      const gaze = clock();
      expect(gaze.play(1_000, "reading")).toBe("none");
      expect(gaze.play(4_900, kind)).toBe("none");
      expect(gaze.play(100, kind)).toBe("paused");
      expect(gaze.play(900, "forward")).toBe("paused");
      expect(gaze.play(100, "forward")).toBe("recap");
    },
  );

  it("does not treat an interrupted camera stream as face absence", () => {
    const gaze = clock();
    expect(gaze.play(2_000, "no-face")).toBe("none");
    gaze.gap(35_000);
    expect(gaze.play(100, "no-face")).toBe("none");
    expect(gaze.play(2_000, "unknown")).toBe("none");
  });

  it("uses dispersion only when the reading pattern also breaks", () => {
    const gaze = clock();
    const scan = (index: number, sameNote: boolean) => {
      const corner = Math.floor(index / 2) % 4;
      return {
        x: corner % 2 ? 0.82 : 0.15,
        y: corner < 2 ? 0.15 : 0.8,
        region: sameNote ? "note-0" : corner % 2 ? "note-0" : null,
      };
    };
    expect(gaze.play(22_000, "reading", (index) => scan(index, true))).toBe("none");
    expect(gaze.play(10_000, "reading", (index) => scan(index, false))).toBe("popup");
    expect(gaze.play(12_000, "reading", (index) => scan(index, false))).toBe("center");
  });

  it("uses head direction as fallback and distinguishes turns from eye-only looks", () => {
    const forward = { yaw: 0, pitch: 0, leftEye: 0.25, rightEye: 0.26 };
    const turned = { ...forward, yaw: 0.45 };
    expect(gazeKind(forward, forward, true)).toBe("reading");
    expect(gazeKind(forward, forward, false)).toBe("eye-away");
    expect(gazeKind(turned, forward, undefined)).toBe("head-away");
    expect(gazeKind(forward, forward, undefined)).toBe("forward");
    expect(gazeKind(null, forward, undefined)).toBe("no-face");
    expect(gazeKind({ ...forward, leftEye: 0.08, rightEye: 0.08 }, forward, undefined)).toBe(
      "eyes-closed",
    );
  });
});
