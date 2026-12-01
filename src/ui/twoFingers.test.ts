import { describe, expect, it } from "vitest";
import { PAN_START_PX, TwoFingerGesture } from "./pinch";

/** Two fingers on the board: pan or zoom, never both (the owner's report, 30 November 2026). */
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

  it("zooms when the spacing changes, about where the pinch began, and never pans after", () => {
    const g = new TwoFingerGesture(start, 200);
    // Only one finger moving: the middle goes half as far as the spacing changes.
    expect(g.update({ x: 520, y: 400 }, 240).scale).toBe(1);
    expect(g.mode).toBe("zoom");
    expect(g.update({ x: 600, y: 450 }, 480)).toEqual({ scale: 2, middle: start });
  });
});
