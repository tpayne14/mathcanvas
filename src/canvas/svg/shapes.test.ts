import { describe, expect, it } from "vitest";
import { DEFAULT_BOX_SIZE, DEFAULT_LINE_LENGTH } from "../../doc/factories";
import { evenEnd, shapeFromDrag, shapeKindFor } from "./shapes";

/** Drawing shapes on the new board, the pure parts (docs/canvas-plan.md, step 11). */

describe("drawing shapes", () => {
  it("knows which tools draw which shapes", () => {
    expect(shapeKindFor("rectangle")).toBe("rectangle");
    expect(shapeKindFor("ellipse")).toBe("ellipse");
    expect(shapeKindFor("arrow")).toBe("arrow");
    expect(shapeKindFor("select")).toBeNull();
    expect(shapeKindFor("freehand")).toBeNull();
  });

  it("drags a box between two corners, whichever way, in the drawing style", () => {
    const style = { stroke: "#e03131", strokeWidth: 4 };
    const box = shapeFromDrag("rectangle", { x: 300, y: 220 }, { x: 100, y: 100 }, style);
    expect(box).toMatchObject({ kind: "rectangle", position: { x: 100, y: 100 }, size: { width: 200, height: 120 } });
    expect(box.style).toMatchObject(style);
    expect(shapeFromDrag("diamond", { x: 0, y: 0 }, { x: 0, y: 0 }, {}).size).toEqual({ width: 1, height: 1 });
  });

  it("places a box of the default size centered on a tap", () => {
    const { width, height } = DEFAULT_BOX_SIZE;
    expect(shapeFromDrag("ellipse", { x: 500, y: 400 }, null, {})).toMatchObject({
      position: { x: 500 - width / 2, y: 400 - height / 2 },
      size: { width, height },
    });
  });

  it("draws a line or arrow from start to end, or the default length to the right", () => {
    const arrow = shapeFromDrag("arrow", { x: 10, y: 20 }, { x: 110, y: -30 }, { fill: "#abc" });
    expect(arrow).toMatchObject({
      position: { x: 10, y: 20 },
      points: [
        { x: 0, y: 0 },
        { x: 100, y: -50 },
      ],
      size: { width: 100, height: 50 },
    });
    // Lines are never filled.
    expect(arrow.style.fill).toBeNull();
    expect(shapeFromDrag("line", { x: 0, y: 0 }, null, {}).points).toEqual([
      { x: 0, y: 0 },
      { x: DEFAULT_LINE_LENGTH, y: 0 },
    ]);
  });

  it("with Shift, draws squares and circles, and lines across, up or at 45° (the owner's request)", () => {
    const square = shapeFromDrag("rectangle", { x: 100, y: 100 }, { x: 40, y: 180 }, {}, undefined, true);
    expect(square).toMatchObject({ position: { x: 20, y: 100 }, size: { width: 80, height: 80 } });
    const circle = shapeFromDrag("ellipse", { x: 0, y: 0 }, { x: 50, y: 20 }, {}, undefined, true);
    expect(circle.size).toEqual({ width: 50, height: 50 });
    expect(evenEnd("line", { x: 0, y: 0 }, { x: 100, y: 10 })).toEqual({ x: 100, y: 0 });
    expect(evenEnd("arrow", { x: 0, y: 0 }, { x: 4, y: -90 })).toEqual({ x: 0, y: -90 });
    const diagonal = evenEnd("line", { x: 0, y: 0 }, { x: 60, y: 50 });
    expect(diagonal.x).toBeCloseTo(55);
    expect(diagonal.y).toBeCloseTo(55);
  });
});
