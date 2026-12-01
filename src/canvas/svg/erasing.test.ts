import { describe, expect, it } from "vitest";
import type { Freehand } from "../../doc/types";
import { PEN_SIZE_PER_WIDTH } from "./drawing";
import { ringTouches } from "./erasing";

/** The Eraser takes exactly what its ring touches (the owner's report, 1 December 2026). */
describe("the Eraser's ring", () => {
  // A level stroke from (100, 100) to (300, 100), drawn 2 × 4.25 = 8.5 units thick.
  const stroke = {
    id: "s",
    type: "freehand",
    position: { x: 100, y: 100 },
    rotation: 0,
    label: "",
    style: { stroke: "#000", fill: null, strokeWidth: 2 },
    size: { width: 200, height: 0 },
    points: [
      { x: 0, y: 0 },
      { x: 200, y: 0 },
    ],
  } as unknown as Freehand;
  const half = (2 * PEN_SIZE_PER_WIDTH) / 2;

  it("touches a stroke when the ring reaches its drawn edge, not before", () => {
    expect(ringTouches(stroke, { x: 200, y: 100 + 10 + half - 0.1 }, 10)).toBe(true);
    expect(ringTouches(stroke, { x: 200, y: 100 + 10 + half + 0.5 }, 10)).toBe(false);
    // Past its end too.
    expect(ringTouches(stroke, { x: 300 + 10 + half + 0.5, y: 100 }, 10)).toBe(false);
    expect(ringTouches(stroke, { x: 300 + 10, y: 100 }, 10)).toBe(true);
  });

  it("follows a turned stroke", () => {
    // Turned a quarter about its middle (200, 100): now upright, from (200, 0) to (200, 200).
    const turned = { ...stroke, rotation: 90 } as Freehand;
    expect(ringTouches(turned, { x: 200 + 12, y: 50 }, 10)).toBe(true);
    expect(ringTouches(turned, { x: 120, y: 100 }, 10)).toBe(false);
  });
});
