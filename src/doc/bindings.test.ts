import { describe, expect, it } from "vitest";
import { createActions } from "./actions";
import { anchorPoint, attachmentPoints, BINDING_GAP, canJoin, edgePoint, nearestAnchor, snapEnds } from "./bindings";
import { createFrame, createFreehand, createGraph, createShape, createText } from "./factories";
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

describe("moving to a typed position", () => {
  it("keeps the coordinate left out as it is now, so X then Y typed in quick succession both land", () => {
    const { actions, store } = joined();
    actions.moveTo("b", { x: 100 });
    actions.moveTo("b", { y: 200 });
    expect(store.getState().doc.objects.b!.position).toEqual({ x: 100, y: 200 });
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

  it("join anything but another line or arrow, since ends join only at attachment points", () => {
    expect(canJoin(box("r", 0, 0))).toBe(true);
    expect(canJoin(createText({ text: "x", position: { x: 0, y: 0 } }))).toBe(true);
    expect(canJoin(createFrame({ position: { x: 0, y: 0 }, size: { width: 10, height: 10 } }))).toBe(true);
    expect(canJoin(createGraph({ position: { x: 0, y: 0 } }))).toBe(true);
    expect(canJoin(createShape({ kind: "arrow", position: { x: 0, y: 0 } }))).toBe(false);
    expect(
      canJoin(
        createFreehand({
          points: [
            { x: 0, y: 0 },
            { x: 40, y: 10 },
          ],
          position: { x: 0, y: 0 },
        }),
      ),
    ).toBe(false);
    expect(
      canJoin(
        createFreehand({
          points: [
            { x: 0, y: 0 },
            { x: 40, y: 10 },
          ],
          position: { x: 0, y: 0 },
          highlighter: true,
        }),
      ),
    ).toBe(false);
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

describe("attachment points (the owner's request, 30 November 2026)", () => {
  /** A board with two boxes and an arrow from a's right side's middle to b's top left corner. */
  function anchored() {
    const arrow: Shape = {
      ...createShape({
        id: "arrow",
        kind: "arrow",
        position: { x: 100, y: 25 },
        points: [
          { x: 0, y: 0 },
          { x: 200, y: -25 },
        ],
      }),
      from: "a",
      fromAnchor: { x: 1, y: 0.5 },
      to: "b",
      toAnchor: { x: 0, y: 0 },
    };
    const store = createWorkspaceStore(documentOf([box("a", 0, 0), box("b", 300, 0), arrow]));
    return { store, actions: createActions(store), arrow: () => store.getState().doc.objects.arrow as Shape };
  }
  const ends = (line: Shape) => [
    { x: line.position.x, y: line.position.y },
    { x: line.position.x + line.points.at(-1)!.x, y: line.position.y + line.points.at(-1)!.y },
  ];

  it("are an object's corners and the middles of its sides, turned with it", () => {
    const b = box("r", 0, 0);
    expect(attachmentPoints(b).map((p) => p.at)).toEqual([
      { x: 0, y: 0 },
      { x: 50, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 25 },
      { x: 100, y: 50 },
      { x: 50, y: 50 },
      { x: 0, y: 50 },
      { x: 0, y: 25 },
    ]);
    // Turned a quarter clockwise about its middle (50, 25): its right side's middle is at the bottom.
    expect(anchorPoint({ ...b, rotation: 90 }, { x: 1, y: 0.5 })).toEqual({ x: 50, y: 75 });
  });

  it("are joined only when an end is very near one", () => {
    const doc = documentOf([box("a", 0, 0), box("b", 300, 0)]);
    expect(nearestAnchor(doc, { x: 104, y: 27 }, 10)).toMatchObject({ id: "a", anchor: { x: 1, y: 0.5 } });
    // Inside the box, away from its points: nothing.
    expect(nearestAnchor(doc, { x: 70, y: 30 }, 10)).toBeNull();
    expect(nearestAnchor(doc, { x: 104, y: 27 }, 10, ["a"])).toBeNull();
  });

  it("keep the ends on them as objects move, resize and turn, in one undo step each", () => {
    const { store, actions, arrow } = anchored();
    actions.moveTo("b", { x: 300, y: 200 });
    expect(ends(arrow())).toEqual([
      { x: 100, y: 25 },
      { x: 300, y: 200 },
    ]);
    actions.resize("a", { width: 200, height: 100 });
    expect(ends(arrow())[0]).toEqual({ x: 200, y: 50 });
    expect(arrow()).toMatchObject({ from: "a", fromAnchor: { x: 1, y: 0.5 }, to: "b", toAnchor: { x: 0, y: 0 } });
    expect(store.getState().past).toHaveLength(2);
  });

  it("let go of an end moved off its point, with its anchor, but not of one put on another point", () => {
    const { store, actions, arrow } = anchored();
    const line = arrow();
    // The last end onto b's bottom right corner: joined there.
    actions.applyChanges([
      {
        kind: "update",
        id: "arrow",
        patch: { points: [line.points[0]!, { x: 300, y: 25 }], to: "b", toAnchor: { x: 1, y: 1 } },
      },
    ]);
    expect(arrow()).toMatchObject({ to: "b", toAnchor: { x: 1, y: 1 } });
    // Dragged to the empty board: no longer joined, its anchor gone too; the other end stays joined.
    actions.applyChanges([{ kind: "update", id: "arrow", patch: { points: [line.points[0]!, { x: 150, y: 200 }] } }]);
    expect(arrow()).not.toHaveProperty("to");
    expect(arrow()).not.toHaveProperty("toAnchor");
    expect(arrow()).toMatchObject({ from: "a", fromAnchor: { x: 1, y: 0.5 } });
    expect(store.getState().doc.objects.arrow).toBeDefined();
  });

  it("are kept through a save and load, and one that isn't on the box is dropped", () => {
    const { store } = anchored();
    const saved = JSON.parse(JSON.stringify(store.getState().doc)) as {
      objects: Record<string, Record<string, unknown>>;
    };
    expect(validateDocument(saved).objects.arrow).toMatchObject({
      fromAnchor: { x: 1, y: 0.5 },
      toAnchor: { x: 0, y: 0 },
    });
    saved.objects.arrow!.toAnchor = { x: 3, y: 0 };
    delete saved.objects.arrow!.from;
    const read = validateDocument(saved).objects.arrow;
    expect(read).not.toHaveProperty("toAnchor");
    expect(read).not.toHaveProperty("fromAnchor");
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
