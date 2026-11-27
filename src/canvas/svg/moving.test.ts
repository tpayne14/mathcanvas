import { describe, expect, it } from "vitest";
import { createFrame, createShape, createText } from "../../doc/factories";
import { emptyDocument, type DocObject, type WorkspaceDocument } from "../../doc/types";
import { ARROW_STEP, arrowDelta, FINE_STEP, moveChanges, movingIds } from "./moving";

/** Moving objects on the new board, the pure parts (docs/canvas-plan.md, step 9). */

function doc(objects: DocObject[]): WorkspaceDocument {
  return {
    ...emptyDocument(),
    objects: Object.fromEntries(objects.map((o) => [o.id, o])),
    order: objects.map((o) => o.id),
  };
}

const board = doc([
  createFrame({ id: "frame", position: { x: 0, y: 0 }, size: { width: 300, height: 200 } }),
  { ...createText({ id: "inside", text: "hi", position: { x: 20, y: 20 } }), frameId: "frame" },
  createShape({ id: "rect", kind: "rectangle", position: { x: 400, y: 10 } }),
  createShape({ id: "oval", kind: "ellipse", position: { x: 400, y: 300 } }),
]);

describe("moving", () => {
  it("arrow keys move 10 units, or 1 with Shift, and other keys nothing", () => {
    expect(arrowDelta("ArrowLeft", false)).toEqual({ dx: -ARROW_STEP, dy: 0 });
    expect(arrowDelta("ArrowRight", true)).toEqual({ dx: FINE_STEP, dy: 0 });
    expect(arrowDelta("ArrowUp", false)).toEqual({ dx: 0, dy: -10 });
    expect(arrowDelta("ArrowDown", true)).toEqual({ dx: 0, dy: 1 });
    expect(arrowDelta("a", false)).toBeNull();
  });

  it("a frame carries what's in it; what's gone is left out; bottom first", () => {
    expect(movingIds(board, ["rect", "frame"])).toEqual(["frame", "inside", "rect"]);
    expect(movingIds(board, ["oval", "gone"])).toEqual(["oval"]);
    expect(movingIds(board, ["inside"])).toEqual(["inside"]);
  });

  it("moves each by the same amount, tidied to a hundredth, as one update each", () => {
    expect(moveChanges(board, ["rect", "oval"], 12.3456, -5)).toEqual([
      { kind: "update", id: "rect", patch: { position: { x: 412.35, y: 5 } } },
      { kind: "update", id: "oval", patch: { position: { x: 412.35, y: 295 } } },
    ]);
    expect(moveChanges(board, ["rect"], 0, 0)).toEqual([]);
    expect(moveChanges(board, ["gone"], 5, 5)).toEqual([]);
  });
});
