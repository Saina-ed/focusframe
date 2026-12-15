// Timing values are product defaults in milliseconds. Tune them against real study sessions.
export const gazeTiming = {
  highlight: 3_000,
  nudge: 13_000,
  pause: 30_000,
  missingFace: 5_000,
  closedEyes: 5_000,
  scatterNudge: 8_000,
  scatterCenter: 20_000,
  repeatedLook: 1_250,
  repeatWindow: 30_000,
  repeatCount: 3,
  settle: 1_000,
  sampleGap: 500,
  cooldown: 8_000,
} as const;

export type GazeCue = "none" | "highlight" | "popup" | "nudge" | "center" | "paused" | "recap";
export type GazeKind =
  "reading" | "forward" | "eye-away" | "head-away" | "no-face" | "eyes-closed" | "unknown";
export type GazeObservation = {
  at: number;
  kind: GazeKind;
  point?: { x: number; y: number; region: string | null };
};

type PointSample = NonNullable<GazeObservation["point"]> & { at: number };
const scanWindow = 2_500;
const scanInterval = 200;

function scanInterruptsReading(points: PointSample[]) {
  if (points.length < 8) return false;
  const cells = new Set<string>();
  const visits = new Map<string, number>();
  let empty = 0;
  let jumps = 0;
  let lastRegion: string | null = null;
  let lastPoint = points[0]!;
  for (const point of points) {
    if (point.region === null) empty++;
    if (point.region && point.region !== lastRegion) {
      visits.set(point.region, (visits.get(point.region) ?? 0) + 1);
    }
    lastRegion = point.region;
    cells.add(`${Math.floor(point.x * 4)},${Math.floor(point.y * 4)}`);
    if (Math.hypot(point.x - lastPoint.x, point.y - lastPoint.y) >= 0.18) {
      jumps++;
      lastPoint = point;
    }
  }
  const revisits = [...visits.values()].reduce((sum, count) => sum + count - 1, 0);
  return cells.size >= 3 && jumps >= 3 && (empty >= 3 || revisits >= 2);
}

export class GazeRules {
  cue: GazeCue = "none";
  private lastFrame: number | null = null;
  private awayMs = 0;
  private awayGapMs = 0;
  private missingMs = 0;
  private closedMs = 0;
  private readingMs = 0;
  private unknownMs = 0;
  private looksAway: number[] = [];
  private countedLook = false;
  private samples: PointSample[] = [];
  private scatterMs = 0;
  private scattered = false;
  private dismissedUntil = 0;

  reset(dismissedUntil = 0) {
    this.cue = "none";
    this.lastFrame = null;
    this.clearRuns();
    this.looksAway = [];
    this.dismissedUntil = dismissedUntil;
  }

  private clearRuns() {
    this.awayMs =
      this.awayGapMs =
      this.missingMs =
      this.closedMs =
      this.readingMs =
      this.unknownMs =
        0;
    this.countedLook = false;
    this.samples = [];
    this.scatterMs = 0;
    this.scattered = false;
  }

  observe({ at, kind, point }: GazeObservation): GazeCue {
    if (this.lastFrame !== null && at <= this.lastFrame) return this.cue;
    const elapsed = this.lastFrame === null ? 0 : at - this.lastFrame;
    this.lastFrame = at;
    if (elapsed > gazeTiming.sampleGap) this.clearRuns();
    const dt = elapsed > gazeTiming.sampleGap ? 0 : elapsed;

    const reading = kind === "reading" || kind === "forward";
    const away = kind === "eye-away" || kind === "head-away";
    this.readingMs = reading ? this.readingMs + dt : 0;
    this.missingMs = kind === "no-face" ? this.missingMs + dt : 0;
    this.closedMs = kind === "eyes-closed" ? this.closedMs + dt : 0;
    this.unknownMs = kind === "unknown" ? this.unknownMs + dt : 0;

    // A blink or briefly unreliable frame can interrupt gaze without counting as a look away.
    if (away) {
      this.awayMs += dt;
      this.awayGapMs = 0;
    } else {
      this.awayGapMs += dt;
    }
    if (this.awayGapMs >= 350) {
      this.awayMs = 0;
      this.countedLook = false;
    }
    this.looksAway = this.looksAway.filter((look) => at - look < gazeTiming.repeatWindow);
    if (away && !this.countedLook && this.awayMs >= gazeTiming.repeatedLook) {
      this.looksAway.push(at);
      this.countedLook = true;
    }

    if (point && at - (this.samples.at(-1)?.at ?? -Infinity) >= scanInterval) {
      this.samples = this.samples.filter((sample) => at - sample.at <= scanWindow);
      this.samples.push({ ...point, at });
      this.scattered = scanInterruptsReading(this.samples);
    }
    if (!point && at - (this.samples.at(-1)?.at ?? -Infinity) > gazeTiming.sampleGap) {
      this.samples = [];
      this.scattered = false;
    }
    this.scatterMs = this.scattered ? this.scatterMs + dt : 0;

    if (this.cue === "recap") return this.cue;
    if (this.cue === "paused") {
      if (this.readingMs >= gazeTiming.settle) this.cue = "recap";
      return this.cue;
    }
    if (
      this.missingMs >= gazeTiming.missingFace ||
      this.closedMs >= gazeTiming.closedEyes ||
      (away && this.awayMs >= gazeTiming.pause)
    ) {
      this.cue = "paused";
      return this.cue;
    }
    if (this.cue === "center") return this.cue;

    if (at < this.dismissedUntil) return this.cue;
    if (this.scatterMs >= gazeTiming.scatterCenter) this.cue = "center";
    else if (
      away &&
      (this.awayMs >= gazeTiming.nudge || this.looksAway.length >= gazeTiming.repeatCount)
    ) {
      this.cue = "nudge";
    } else if (this.scatterMs >= gazeTiming.scatterNudge && this.cue !== "nudge") {
      this.cue = "popup";
    } else if (away && this.awayMs >= gazeTiming.highlight && this.cue === "none") {
      this.cue = "highlight";
    } else if (
      this.cue !== "nudge" &&
      ((this.readingMs >= gazeTiming.settle && !this.scattered) ||
        this.unknownMs >= gazeTiming.sampleGap)
    ) {
      this.cue = "none";
    }
    return this.cue;
  }
}
