import { describe, expect, it } from "vitest";
import { placeCrossings, type CrossingSpot } from "./marksLayout";

const spot = (
  key: string,
  at: { x: number; y: number },
  anchor: { x: number; y: number },
  hidden = true,
): CrossingSpot => ({
  key,
  which: "length",
  name: key,
  value: "1",
  label: hidden ? { kind: "hidden" } : { kind: "value", text: "1" },
  labelAt: at,
  anchor,
  arcs: [],
  square: null,
  ticks: [],
});

const size = () => ({ w: 44, h: 44 });

describe("placeCrossings", () => {
  it("keeps every + when nothing crowds it", () => {
    const laid = [spot("a", { x: 0, y: -40 }, { x: 0, y: 0 }), spot("b", { x: 200, y: 0 }, { x: 160, y: 0 })];
    expect(placeCrossings(laid, [], size, 8, 16)).toEqual(laid);
  });

  it("nudges a + that crowds a corner along its own direction, never dropping it", () => {
    // A corner button 44 across sits right where the + would go; the + points up from its anchor.
    const laid = [spot("a", { x: 0, y: -40 }, { x: 0, y: 0 })];
    const kept = placeCrossings(laid, [{ x: 0, y: -40, w: 44, h: 44 }], size, 8, 16);
    expect(kept).toHaveLength(1);
    expect(kept[0]!.labelAt.x).toBe(0);
    expect(kept[0]!.labelAt.y).toBeLessThanOrEqual(-40 - 48);
  });

  it("keeps all the +s of a line crossing a side at its middle, clear of each other", () => {
    // A level side's middle, with a line across it: two lengths on one side of the crossing, two angles.
    const laid = [
      spot("len-1", { x: 0, y: -36 }, { x: 0, y: 0 }),
      spot("len-2", { x: 0, y: 36 }, { x: 0, y: 0 }),
      spot("ang-1", { x: 40, y: -40 }, { x: 0, y: 0 }),
      spot("ang-2", { x: -40, y: 40 }, { x: 0, y: 0 }),
    ];
    const kept = placeCrossings(laid, [], size, 8, 16);
    expect(kept.map((c) => c.key)).toEqual(laid.map((c) => c.key));
    for (const a of kept)
      for (const b of kept)
        if (a !== b)
          expect(Math.abs(a.labelAt.x - b.labelAt.x) >= 48 || Math.abs(a.labelAt.y - b.labelAt.y) >= 48).toBe(true);
  });

  it("leaves a + out only when no spot within a few steps is clear", () => {
    const wall = [{ x: 0, y: 0, w: 2000, h: 2000 }];
    expect(placeCrossings([spot("a", { x: 0, y: -40 }, { x: 0, y: 0 })], wall, size, 8, 16)).toEqual([]);
  });

  it("never moves a value that's shown", () => {
    const laid = [spot("a", { x: 0, y: -40 }, { x: 0, y: 0 }, false)];
    expect(placeCrossings(laid, [{ x: 0, y: -40, w: 44, h: 44 }], size, 8, 16)).toEqual(laid);
  });
});
