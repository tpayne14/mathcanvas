import { describe, expect, it } from "vitest";
import { PAN_START_PX, TwoFingerGesture } from "./pinch";

/** Two fingers on the board: pan, zoom, or both once they pinch (the owner's request, 7 December 2026). */
describe("a two-finger gesture", () => {
  const start = { x: 500, y: 400 };

  it("does nothing until the fingers have moved enough to tell", () => {
    const g = new TwoFingerGesture(start, 200);
    expect(g.update({ x: 504, y: 403 }, 206)).toEqual({ scale: 1, middle: start });
    expect(g.mode).toBeNull();
  });

  it("pans when the middle moves, and never zooms after, however the spacing wobbles", () => {
    const g = new TwoFingerGesture(start, 200);
    expect(g.update({ x: 500 + PAN_START_PX, y: 400 }, 205)).toEqual({ scale: 1, middle: { x: 510, y: 400 } });
    expect(g.mode).toBe("pan");
    // A fast pan: one finger's last move not in yet, so the spacing looks very different.
    expect(g.update({ x: 700, y: 400 }, 320)).toEqual({ scale: 1, middle: { x: 700, y: 400 } });
  });

  it("zooms when the spacing changes, the point under the fingers' middle following it", () => {
    const g = new TwoFingerGesture(start, 200);
    // Only one finger moving: the middle goes half as far as the spacing changes.
    expect(g.update({ x: 520, y: 400 }, 240).scale).toBe(1);
    expect(g.mode).toBe("zoom");
    expect(g.update({ x: 600, y: 450 }, 480)).toEqual({ scale: 2, middle: { x: 600, y: 450 } });
  });
});

describe("a two-finger gesture told apart by the fingers' directions", () => {
  const a0 = { x: 450, y: 400 };
  const b0 = { x: 550, y: 400 };
  const start = { x: 500, y: 400 };
  const mid = (a: { x: number; y: number }, b: { x: number; y: number }) => ({
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
  });
  const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(b.x - a.x, b.y - a.y);
  const feed = (g: TwoFingerGesture, a: { x: number; y: number }, b: { x: number; y: number }) =>
    g.update(mid(a, b), dist(a, b), [a, b]);

  it("pans when the fingers set off one after the other the same way (the spacing changes first)", () => {
    const g = new TwoFingerGesture(start, 100, [a0, b0]);
    // One finger gets 30 px ahead before the other moves: the spacing is 30 off, the middle 15.
    expect(feed(g, { x: 450, y: 430 }, b0).scale).toBe(1);
    expect(g.mode).toBeNull();
    // The other follows the same way: a pan.
    feed(g, { x: 450, y: 440 }, { x: 550, y: 415 });
    expect(g.mode).toBe("pan");
    expect(feed(g, { x: 450, y: 600 }, { x: 550, y: 560 }).scale).toBe(1);
  });

  it("zooms when the fingers go opposite ways", () => {
    const g = new TwoFingerGesture(start, 100, [a0, b0]);
    feed(g, { x: 430, y: 400 }, { x: 570, y: 400 });
    expect(g.mode).toBe("zoom");
    expect(feed(g, { x: 400, y: 400 }, { x: 600, y: 400 }).scale).toBeCloseTo(200 / 140);
  });

  it("zooms with one finger moving when it goes far enough", () => {
    const g = new TwoFingerGesture(start, 100, [a0, b0]);
    feed(g, { x: 390, y: 400 }, b0);
    expect(g.mode).toBe("zoom");
  });
});

describe("a pan that becomes a pinch", () => {
  const a0 = { x: 450, y: 400 };
  const b0 = { x: 550, y: 400 };
  const start = { x: 500, y: 400 };
  const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(b.x - a.x, b.y - a.y);
  const mid = (a: { x: number; y: number }, b: { x: number; y: number }) => ({
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
  });
  const feed = (g: TwoFingerGesture, a: { x: number; y: number }, b: { x: number; y: number }) =>
    g.update(mid(a, b), dist(a, b), [a, b]);

  it("zooms once the fingers keep going opposite ways, without a jump, and still follows the middle", () => {
    const g = new TwoFingerGesture(start, 100, [a0, b0]);
    // Both go down: a pan.
    feed(g, { x: 450, y: 420 }, { x: 550, y: 420 });
    feed(g, { x: 450, y: 440 }, { x: 550, y: 440 });
    expect(g.mode).toBe("pan");
    // Then they spread, still moving down together: the third frame of it is a pinch.
    let r = feed(g, { x: 440, y: 450 }, { x: 560, y: 450 });
    expect(r.scale).toBe(1);
    r = feed(g, { x: 430, y: 460 }, { x: 570, y: 460 });
    expect(g.mode).toBe("pan");
    r = feed(g, { x: 420, y: 470 }, { x: 580, y: 470 });
    expect(g.mode).toBe("zoom");
    expect(r.scale).toBe(1);
    r = feed(g, { x: 400, y: 480 }, { x: 600, y: 480 });
    expect(r.scale).toBeCloseTo(200 / 160);
    expect(r.middle).toEqual({ x: 500, y: 480 });
  });

  it("stays a pan when the spacing wobbles, or one finger is a frame behind the other", () => {
    const g = new TwoFingerGesture(start, 100, [a0, b0]);
    feed(g, { x: 450, y: 420 }, { x: 550, y: 420 });
    feed(g, { x: 450, y: 440 }, { x: 550, y: 440 });
    expect(g.mode).toBe("pan");
    for (let i = 0; i < 12; i++) {
      const y = 460 + i * 20;
      // One finger ahead, then the other: the spacing is off, but the fingers never go opposite ways.
      feed(g, { x: 450 - 20, y: y + 10 }, { x: 550, y: y - 10 });
      expect(feed(g, { x: 450, y }, { x: 550, y }).scale).toBe(1);
    }
    expect(g.mode).toBe("pan");
  });
});
