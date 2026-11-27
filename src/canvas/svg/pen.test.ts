import { describe, expect, it } from "vitest";
import { addPoint, fingerPans, MIN_STEP, strokeFrom } from "./pen";

/** The pen on the new board, the pure parts (docs/canvas-plan.md, step 12). */

describe("the pen", () => {
  it("keeps points relative to where the stroke started, leaving out ones too close to see", () => {
    const origin = { x: 100, y: 50 };
    let points = addPoint([{ x: 0, y: 0 }], origin, { x: 110, y: 55 });
    expect(points).toEqual([
      { x: 0, y: 0 },
      { x: 10, y: 5 },
    ]);
    const same = addPoint(points, origin, { x: 110 + MIN_STEP / 2, y: 55 });
    expect(same).toBe(points);
    points = addPoint(points, origin, { x: 120.123, y: 60.456 });
    expect(points.at(-1)).toEqual({ x: 20.12, y: 10.46 });
  });

  it("makes a stroke in the drawing's color and width, never filled", () => {
    const stroke = strokeFrom(
      { x: 5, y: 6 },
      [
        { x: 0, y: 0 },
        { x: 30, y: 40 },
      ],
      {
        stroke: "#e03131",
        strokeWidth: 4,
        fill: "#a5d8ff",
      },
    );
    expect(stroke).toMatchObject({
      type: "freehand",
      position: { x: 5, y: 6 },
      size: { width: 30, height: 40 },
      style: { stroke: "#e03131", strokeWidth: 4, fill: null },
    });
  });

  it("lets a finger move the board only once a stylus has drawn, with Only a stylus draws on", () => {
    expect(fingerPans("touch", true, true)).toBe(true);
    expect(fingerPans("touch", true, false)).toBe(false);
    expect(fingerPans("touch", false, true)).toBe(false);
    expect(fingerPans("pen", true, true)).toBe(false);
    expect(fingerPans("mouse", true, true)).toBe(false);
  });
});
