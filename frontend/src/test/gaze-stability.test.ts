import { describe, expect, it } from "vitest";
import { gazeReadingTarget } from "@/features/focus/gaze-observation";
import { GazeSmoother, GazeTarget } from "@/features/focus/gaze-stability";

describe("Gaze stability", () => {
  it("suppresses jitter and rejects a one-frame jump", () => {
    const gaze = new GazeSmoother();
    const center = { x: 500, y: 400 };
    gaze.update(center, 0);
    const offsets = [15, -20, 9, 2, -14, 13, -7, 4, -2, 0];

    offsets.forEach((offset, index) => {
      const result = gaze.update({ x: center.x + offset, y: center.y - offset }, (index + 1) * 33);
      expect(Math.hypot(result!.x - center.x, result!.y - center.y)).toBeLessThan(8);
    });
    const outlier = gaze.update({ x: 1_100, y: 800 }, 363);
    expect(Math.hypot(outlier!.x - center.x, outlier!.y - center.y)).toBeLessThan(8);
  });

  it("holds near a fixation through moderate noise and two stray frames", () => {
    const gaze = new GazeSmoother();
    const center = { x: 500, y: 400 };
    gaze.update(center, 0);
    const offsets = [30, -45, 39, 48, -42, -35, 38, -44, 20, 0];

    offsets.forEach((offset, index) => {
      const result = gaze.update({ x: center.x + offset, y: center.y - offset }, (index + 1) * 33);
      expect(Math.hypot(result!.x - center.x, result!.y - center.y)).toBeLessThan(14);
    });
    const held = gaze.update(center, 363);
    for (const [x, at] of [
      [920, 396],
      [935, 429],
    ] as const) {
      expect(gaze.update({ x, y: 690 }, at)).toBe(held);
    }
    expect(gaze.update(center, 462)).toBe(held);
  });

  it.each([16, 33, 66])("responds to a sustained look with %d ms frames", (frameMs) => {
    const gaze = new GazeSmoother();
    gaze.update({ x: 400, y: 300 }, 0);
    const destination = { x: 700, y: 450 };
    let result;
    for (let at = frameMs; at <= 200; at += frameMs) {
      result = gaze.update(destination, at);
    }
    expect(Math.hypot(result!.x - destination.x, result!.y - destination.y)).toBeLessThan(55);
  });

  it("follows a deliberate shift even when samples around the new point are noisy", () => {
    const gaze = new GazeSmoother();
    gaze.update({ x: 400, y: 300 }, 0);
    const destination = { x: 725, y: 450 };
    const offsets = [-35, 45, -30, 39, -19, 15, 0, -10, 5, 0];
    for (const [index, offset] of offsets.entries()) {
      gaze.update({ x: destination.x + offset, y: destination.y + offset / 2 }, (index + 1) * 33);
    }
    const position = gaze.update(destination, 363)!;
    expect(Math.hypot(position.x - destination.x, position.y - destination.y)).toBeLessThan(35);
  });

  it("holds the pointer during a blink and reacquires after signal loss", () => {
    const gaze = new GazeSmoother();
    const point = gaze.update({ x: 100, y: 200 }, 0);
    expect(gaze.update(null, 120)).toBe(point);
    expect(gaze.update(null, 181)).toBeNull();
    expect(gaze.update({ x: 880, y: 640 }, 210)).toEqual({ x: 880, y: 640 });
    expect(gaze.update({ x: 70, y: 80 }, 500)).toEqual({ x: 70, y: 80 });
  });

  it("does not switch notes on isolated hits or a blink", () => {
    const target = new GazeTarget();
    expect(target.update("first", 0)).toBeNull();
    expect(target.update("first", 120)).toBe("first");
    expect(target.update("second", 153)).toBe("first");
    expect(target.update("first", 186)).toBe("first");
    expect(target.update(null, 219)).toBe("first");
    expect(target.update("first", 252)).toBe("first");
    expect(target.update("second", 285)).toBe("first");
    expect(target.hold()).toBe("first");
    expect(target.update("second", 410)).toBe("first");
    expect(target.update("second", 530)).toBe("second");
    expect(target.update("third", 750)).toBeNull();
  });

  it("keeps a settled note through brief off-card noise and releases a sustained look away", () => {
    const target = new GazeTarget();
    target.update("first", 0);
    expect(target.update("first", 120)).toBe("first");
    expect(target.update(null, 150)).toBe("first");
    expect(target.update(null, 300)).toBe("first");
    expect(target.update("first", 330)).toBe("first");
    expect(target.update(null, 360)).toBe("first");
    expect(target.update(null, 480)).toBe("first");
    expect(target.update(null, 580)).toBeNull();
  });

  it("tolerates a near miss around an active note and gives direct hits priority", () => {
    const canvas = document.createElement("section");
    const first = document.createElement("article");
    const second = document.createElement("article");
    first.dataset["gazeReading"] = "note";
    second.dataset["gazeReading"] = "note";
    const bounds = {
      x: 100,
      y: 100,
      width: 200,
      height: 120,
      left: 100,
      right: 300,
      top: 100,
      bottom: 220,
    };
    first.getBoundingClientRect = () => ({ ...bounds, toJSON: () => bounds });
    canvas.append(first, second);
    document.body.append(canvas);
    try {
      expect(gazeReadingTarget(canvas, { x: 322, y: 170 }, first)).toBe(first);
      expect(gazeReadingTarget(second, { x: 322, y: 170 }, first)).toBe(second);
      expect(gazeReadingTarget(canvas, { x: 360, y: 170 }, first)).toBeNull();
      expect(gazeReadingTarget(null, { x: 322, y: 170 }, first)).toBeNull();
      first.remove();
      expect(gazeReadingTarget(canvas, { x: 322, y: 170 }, first)).toBeNull();
    } finally {
      canvas.remove();
    }
  });
});
