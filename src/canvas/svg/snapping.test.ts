import { describe, expect, it } from "vitest";
import { createShape, createText } from "../../doc/factories";
import { nudgeOnGrid, snapModeFor, snapModeOf, snapMove, snapPoint, snapToGrid, snapValue } from "./snapping";

const box = { minX: 5, minY: 33, maxX: 105, maxY: 83 };

describe("snapping to the board grid", () => {
  it("snaps a value to the nearest gridline, never -0", () => {
    expect(snapValue(9, 20)).toBe(0);
    expect(snapValue(11, 20)).toBe(20);
    expect(snapValue(-3, 20)).toBe(0);
    expect(Object.is(snapValue(-3, 20), -0)).toBe(false);
    expect(snapPoint({ x: 31, y: -49 }, 20)).toEqual({ x: 40, y: -40 });
  });

  it("puts a rectangle's top-left corner on the grid, keeping its size", () => {
    expect(snapToGrid({ x: 33, y: 47, width: 50, height: 30 }, 20, "corner")).toEqual({
      x: 40,
      y: 40,
      width: 50,
      height: 30,
    });
  });

  it("puts a round object's center on the grid", () => {
    const r = snapToGrid({ x: 33, y: 47, width: 50, height: 30 }, 20, "center");
    expect(r.x + 25).toBe(60);
    expect(r.y + 15).toBe(60);
  });

  it("chooses the part that snaps by type: an ellipse by its center, the rest by the corner", () => {
    expect(snapModeFor(createShape({ kind: "ellipse", position: { x: 0, y: 0 } }))).toBe("center");
    expect(snapModeFor(createShape({ kind: "rectangle", position: { x: 0, y: 0 } }))).toBe("corner");
    expect(snapModeFor(createText({ text: "hi", position: { x: 0, y: 0 } }))).toBe("corner");
    expect(snapModeOf([createShape({ kind: "ellipse", position: { x: 0, y: 0 } })])).toBe("center");
    expect(
      snapModeOf([
        createShape({ kind: "ellipse", position: { x: 0, y: 0 } }),
        createShape({ kind: "ellipse", position: { x: 0, y: 0 } }),
      ]),
    ).toBe("corner");
  });

  it("changes a move so the box's corner lands on the grid (a group's box snaps as one)", () => {
    expect(snapMove(box, 17, 4, 20, "corner")).toEqual({ dx: 15, dy: 7 });
  });

  it("leaves the locked direction of a Shift + drag alone", () => {
    expect(snapMove(box, 17, 0, 20, "corner", "x")).toEqual({ dx: 15, dy: 0 });
    expect(snapMove(box, 0, 4, 20, "corner", "y")).toEqual({ dx: 0, dy: 7 });
  });

  it("nudges to the next gridline in the direction, so a key press moves a grid step", () => {
    expect(nudgeOnGrid({ minX: 40, minY: 40, maxX: 90, maxY: 90 }, 10, 0, 20, "corner")).toEqual({ dx: 20, dy: 0 });
    expect(nudgeOnGrid({ minX: 40, minY: 40, maxX: 90, maxY: 90 }, -10, 0, 20, "corner")).toEqual({ dx: -20, dy: 0 });
    expect(nudgeOnGrid({ minX: 40, minY: 40, maxX: 90, maxY: 90 }, 0, 10, 20, "corner", 5)).toEqual({ dx: 0, dy: 100 });
  });

  it("nudges something off the grid onto the nearest gridline that way", () => {
    expect(nudgeOnGrid(box, 10, 0, 20, "corner")).toEqual({ dx: 15, dy: 0 });
    expect(nudgeOnGrid(box, -10, 0, 20, "corner")).toEqual({ dx: -5, dy: 0 });
    expect(nudgeOnGrid(box, 0, -10, 20, "corner")).toEqual({ dx: 0, dy: -13 });
  });

  it("nudges a round object by its center", () => {
    // center (55, 58) → next gridline right is 60
    expect(nudgeOnGrid(box, 10, 0, 20, "center")).toEqual({ dx: 5, dy: 0 });
  });
});
