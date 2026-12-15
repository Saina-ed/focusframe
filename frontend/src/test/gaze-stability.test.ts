import { describe, expect, it } from "vitest";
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
});
