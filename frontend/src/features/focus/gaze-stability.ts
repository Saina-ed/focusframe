export type GazePoint = { x: number; y: number };

const blinkHoldMs = 180;
const targetSettleMs = 120;
const offTargetSettleMs = 220;
const deadZonePx = 14;
const jumpDistancePx = 96;

function median(a: number, b: number, c: number) {
  return a + b + c - Math.min(a, b, c) - Math.max(a, b, c);
}

export class GazeSmoother {
  private samples: GazePoint[] = [];
  private position: GazePoint | null = null;
  private lastSampleAt = -Infinity;
  private followingJump = false;

  reset() {
    this.samples = [];
    this.position = null;
    this.lastSampleAt = -Infinity;
    this.followingJump = false;
  }

  update(sample: GazePoint | null, at: number): GazePoint | null {
    const elapsed = at - this.lastSampleAt;
    if (elapsed > blinkHoldMs) this.reset();
    if (!sample) return this.position;
    if (elapsed <= 0) return this.position;

    this.lastSampleAt = at;
    this.samples.push(sample);
    if (this.samples.length > 3) this.samples.shift();

    const [first, second, third] = this.samples;
    const center =
      first && second && third
        ? {
            x: median(first.x, second.x, third.x),
            y: median(first.y, second.y, third.y),
          }
        : (first ?? sample);

    if (!this.position) {
      this.position = center;
      return center;
    }

    const dx = center.x - this.position.x;
    const dy = center.y - this.position.y;
    const distance = Math.hypot(dx, dy);
    if (distance <= deadZonePx) {
      this.followingJump = false;
      return this.position;
    }

    // Wait for a cluster of samples before following a large jump.
    const agreementRadius = Math.max(34, Math.min(90, distance * 0.3));
    const agreeing =
      this.samples.length === 3 &&
      this.samples.every(
        (point) => Math.hypot(point.x - center.x, point.y - center.y) <= agreementRadius,
      );
    if (!agreeing) {
      this.followingJump = false;
      if (distance >= jumpDistancePx) return this.position;
    } else if (distance >= jumpDistancePx) {
      this.followingJump = true;
    }
    const timeConstant = this.followingJump ? 29 : agreeing ? 125 : 245;
    const weight = (1 - Math.exp(-elapsed / timeConstant)) * ((distance - deadZonePx) / distance);
    this.position = {
      x: this.position.x + dx * weight,
      y: this.position.y + dy * weight,
    };
    return this.position;
  }
}

export class GazeTarget {
  private current: string | null = null;
  private pending: { id: string | null; since: number } | null = null;
  private lastSampleAt = -Infinity;

  reset() {
    this.current = null;
    this.pending = null;
    this.lastSampleAt = -Infinity;
  }

  hold() {
    this.pending = null;
    return this.current;
  }

  update(id: string | null, at: number) {
    if (at - this.lastSampleAt > blinkHoldMs) this.reset();
    this.lastSampleAt = at;
    if (id === this.current) return this.hold();
    if (!this.pending || id !== this.pending.id) {
      this.pending = { id, since: at };
    } else if (at - this.pending.since >= (id === null ? offTargetSettleMs : targetSettleMs)) {
      this.current = id;
      this.pending = null;
    }
    return this.current;
  }
}
