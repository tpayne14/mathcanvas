import { describe, expect, it } from "vitest";
import { createActions } from "./actions";
import { BINDING_GAP, canJoin, edgePoint, snapEnds } from "./bindings";
import { createFrame, createGraph, createShape, createText } from "./factories";
import { createWorkspaceStore } from "./store";
import type { Shape, WorkspaceDocument } from "./types";
import { validateDocument } from "./validate";
import { documentOf } from "../test/documents";

/** Arrows and lines joined to shapes (the owner's decision of 27 November 2026). */

const box = (id: string, x: number, y: number) =>
  createShape({ id, kind: "rectangle", position: { x, y }, size: { width: 100, height: 50 } });

/** A board with two boxes and an arrow joined from the first to the second. */
function joined() {
  const a = box("a", 0, 0);
  const b = box("b", 300, 0);
  const arrow: Shape = {
    ...createShape({
      id: "arrow",
      kind: "arrow",
      position: { x: 108, y: 25 },
      points: [
        { x: 0, y: 0 },
        { x: 184, y: 0 },
      ],
    }),
    from: "a",
    to: "b",
  };
  const store = createWorkspaceStore(documentOf([a, b, arrow]));
  return { store, actions: createActions(store), arrow: () => store.getState().doc.objects.arrow as Shape };
}

describe("edge points", () => {
  it("sit the gap outside the box, on the side facing the other point", () => {
    const b = { minX: 0, minY: 0, maxX: 100, maxY: 50 };
    expect(edgePoint(b, { x: 500, y: 25 })).toEqual({ x: 100 + BINDING_GAP, y: 25 });
    expect(edgePoint(b, { x: 50, y: -400 })).toEqual({ x: 50, y: -BINDING_GAP });
    expect(edgePoint(b, { x: 50, y: 25 })).toEqual({ x: 50, y: 50 + BINDING_GAP });
  });
});

describe("joined arrows", () => {
  it("follow a shape that moves, in the same undo step", () => {
    const { store, actions, arrow } = joined();
    actions.moveTo("b", { x: 300, y: 200 });
    const moved = arrow();
    const end = { x: moved.position.x + moved.points[1]!.x, y: moved.position.y + moved.points[1]!.y };
    // The end is on b's edge facing the arrow's start, the start on a's edge facing b.
    // From a's middle (50, 25) toward b's (350, 225), the start leaves a through its bottom edge, the gap below.
    expect(moved.position).toEqual({ x: 99.5, y: 50 + BINDING_GAP });
    expect(end.y).toBeLessThan(200);
    expect(end.x).toBeGreaterThanOrEqual(300 - BINDING_GAP - 0.01);
    expect(moved).toMatchObject({ from: "a", to: "b" });
    expect(store.getState().past).toHaveLength(1);
    actions.undo();
    expect(arrow().position).toEqual({ x: 108, y: 25 });
  });

  it("follow a shape that's resized, from the outline or anywhere else", () => {
    const { actions, arrow } = joined();
    actions.resize("b", { width: 100, height: 200 });
    const end = arrow().position.y + arrow().points[1]!.y;
    // b is now 200 tall: its middle, which the arrow faces, is at 100.
    expect(end).toBeGreaterThan(25);
  });

  it("let go of a shape that's deleted, and undo joins them again", () => {
    const { actions, arrow } = joined();
    actions.remove(["b"]);
    expect(arrow().to).toBeUndefined();
    expect(arrow().from).toBe("a");
    actions.undo();
    expect(arrow().to).toBe("b");
  });

  it("let go when the arrow is moved on its own, but not when it moves with what it's joined to", () => {
    const first = joined();
    first.actions.moveBy(["a", "b", "arrow"], 50, 50);
    expect(first.arrow()).toMatchObject({ from: "a", to: "b", position: { x: 158, y: 75 } });
    const second = joined();
    second.actions.moveBy(["arrow"], 0, 100);
    expect(second.arrow().from).toBeUndefined();
    expect(second.arrow().to).toBeUndefined();
    expect(second.arrow().position).toEqual({ x: 108, y: 125 });
  });

  it("keep one end joined when only the other end is dragged (the owner's request)", () => {
    const { actions, arrow } = joined();
    const before = arrow();
    // The end dragged away, the start where it was.
    actions.update("arrow", { points: [before.points[0]!, { x: 184, y: 300 }], size: { width: 184, height: 300 } });
    expect(arrow().from).toBe("a");
    expect(arrow().to).toBeUndefined();
  });

  it("join only shapes, text, pictures, equations and tables: not frames or graphs around them", () => {
    expect(canJoin(box("r", 0, 0))).toBe(true);
    expect(canJoin(createText({ text: "x", position: { x: 0, y: 0 } }))).toBe(true);
    expect(canJoin(createFrame({ position: { x: 0, y: 0 }, size: { width: 10, height: 10 } }))).toBe(false);
    expect(canJoin(createGraph({ position: { x: 0, y: 0 } }))).toBe(false);
  });

  it("snap their ends onto what they're joined to when drawn", () => {
    const doc: WorkspaceDocument = documentOf([
      box("a", 0, 0),
      createText({ id: "t", text: "hi", position: { x: 300, y: 0 } }),
    ]);
    const line = {
      ...createShape({
        id: "l",
        kind: "line",
        position: { x: 50, y: 25 },
        points: [
          { x: 0, y: 0 },
          { x: 260, y: 0 },
        ],
      }),
      from: "a",
      to: "t",
    };
    const snapped = snapEnds(doc, line);
    expect(snapped.position.x).toBe(100 + BINDING_GAP);
    expect(snapped.position.x + snapped.points[1]!.x).toBe(300 - BINDING_GAP);
  });
});

describe("describing joined arrows", () => {
  it("says what an arrow joins, in the outline's description", async () => {
    const { describeInDocument } = await import("./describe");
    const { store, actions, arrow } = joined();
    expect(describeInDocument(store.getState().doc, arrow())).toMatch(/\. Joins Rectangle to Rectangle$/);
    actions.remove(["b"]);
    expect(describeInDocument(store.getState().doc, arrow())).toMatch(/\. Joined at its start to Rectangle$/);
  });
});

describe("saving joined arrows", () => {
  it("keeps what an arrow is joined to through a save and load", () => {
    const { store } = joined();
    const saved = JSON.parse(JSON.stringify(store.getState().doc)) as unknown;
    expect(validateDocument(saved).objects.arrow).toMatchObject({ from: "a", to: "b" });
  });

  it("drops a join to something missing, to itself or to another line, and never joins a box", () => {
    const { store } = joined();
    const doc = JSON.parse(JSON.stringify(store.getState().doc)) as {
      objects: Record<string, Record<string, unknown>>;
    };
    doc.objects.arrow!.to = "gone";
    doc.objects.arrow!.from = "arrow";
    doc.objects.a!.from = "b";
    const read = validateDocument(doc);
    expect(read.objects.arrow).not.toHaveProperty("to");
    expect(read.objects.arrow).not.toHaveProperty("from");
    expect(read.objects.a).not.toHaveProperty("from");
  });
});
