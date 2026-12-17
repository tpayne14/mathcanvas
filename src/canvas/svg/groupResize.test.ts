import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createActions } from "../../doc/actions";
import { createEquation, createShape, createText } from "../../doc/factories";
import type { DocObject, WorkspaceDocument } from "../../doc/types";
import { documentOf } from "../../test/documents";
import { Network } from "../../test/network";
import { stepChanges } from "./boardActions";
import { drawnBounds } from "./drawing";
import { applyUpdates, groupBox, groupScale, resizableObjects, resizesTogether, scaleTogether } from "./groupResize";

const json = (v: unknown) => JSON.parse(JSON.stringify(v)) as unknown;
const rect = (id: string, x: number, y: number, w: number, h: number, extra: Partial<DocObject> = {}): DocObject =>
  ({
    ...createShape({ id, kind: "rectangle", position: { x, y }, size: { width: w, height: h } }),
    ...extra,
  }) as DocObject;
const docOf = (...objects: DocObject[]): WorkspaceDocument => ({
  schemaVersion: 1,
  objects: Object.fromEntries(objects.map((o) => [o.id, o])),
  order: objects.map((o) => o.id),
});

describe("resizing a selection together", () => {
  const a = rect("a", 100, 100, 100, 50);
  const b = rect("b", 300, 200, 100, 100);

  it("takes the box round everything, and leaves out locked and background objects", () => {
    expect(groupBox([a, b])).toEqual({ minX: 100, minY: 100, maxX: 400, maxY: 300 });
    const doc = docOf(a, b, rect("c", 0, 0, 5, 5, { locked: true }), rect("d", 0, 0, 5, 5, { onBackground: true }));
    expect(resizableObjects(doc, ["a", "b", "c", "d", "a"]).map((o) => o.id)).toEqual(["a", "b"]);
    expect(resizesTogether(doc, ["a", "c"])).toBe(false);
    expect(resizesTogether(doc, ["a", "b"])).toBe(true);
  });

  it("scales sizes and distances about the opposite corner", () => {
    const box = groupBox([a, b])!;
    const s = groupScale(box, 2, { x: 700, y: 500 }, false);
    expect(s).toMatchObject({ sx: 2, sy: 2, anchor: { x: 100, y: 100 } });
    const next = applyUpdates([a, b], scaleTogether([a, b], s.anchor, s.sx, s.sy));
    expect(drawnBounds(next[0]!)).toEqual({ minX: 100, minY: 100, maxX: 300, maxY: 200 });
    expect(drawnBounds(next[1]!)).toEqual({ minX: 500, minY: 300, maxX: 700, maxY: 500 });
  });

  it("works from any corner, and a stretch needs not keep the proportions", () => {
    const box = groupBox([a, b])!;
    const s = groupScale(box, 0, { x: 250, y: 100 }, false);
    expect(s).toMatchObject({ sx: 0.5, sy: 1, anchor: { x: 400, y: 300 } });
    const next = applyUpdates([a, b], scaleTogether([a, b], s.anchor, s.sx, s.sy));
    expect(drawnBounds(next[1]!)).toEqual({ minX: 350, minY: 200, maxX: 400, maxY: 300 });
  });

  it("Shift keeps the proportions, and dragging past the opposite corner keeps the smallest box", () => {
    const box = groupBox([a, b])!;
    const kept = groupScale(box, 2, { x: 700, y: 300 }, true);
    expect(kept.sx).toBe(kept.sy);
    const past = groupScale(box, 2, { x: 0, y: 0 }, false);
    expect(past.sx).toBeCloseTo(4 / 300);
  });

  it("resizes text and equations by their own rules (the font grows)", () => {
    const t = createText({ id: "t", position: { x: 100, y: 100 }, text: "hi" });
    const e = createEquation({ id: "e", position: { x: 300, y: 100 }, latex: "x^2" });
    const changes = scaleTogether([t, e], { x: 100, y: 100 }, 2, 2);
    expect(changes).toHaveLength(2);
    const [t2, e2] = applyUpdates([t, e], changes) as [typeof t, typeof e];
    expect(t2.fontSize).toBeCloseTo(t.fontSize * 2, 0);
    expect(e2.fontSize).toBeCloseTo(e.fontSize * 2, 0);
  });

  it("is one batch: one undo puts every object back, and the other store sees both", () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0.2, max: 4, noNaN: true }),
        fc.double({ min: 0.2, max: 4, noNaN: true }),
        (sx, sy) => {
          const net = new Network();
          const store = net.join(documentOf([a, b]));
          const other = net.join();
          const actions = createActions(store);
          const before = json(store.getState().doc);
          expect(actions.applyChanges(scaleTogether([a, b], { x: 100, y: 100 }, sx, sy))).toBe(true);
          expect(store.getState().past).toHaveLength(1);
          expect(json(other.getState().doc)).toEqual(json(store.getState().doc));
          actions.undo();
          expect(json(store.getState().doc)).toEqual(before);
          expect(json(other.getState().doc)).toEqual(before);
        },
      ),
    );
  });

  it("Make bigger and Make smaller scale several together about their box's top left", () => {
    const doc = docOf(a, b);
    const bigger = stepChanges(doc, ["a", "b"], "bigger");
    expect(bigger).toHaveLength(2);
    const next = applyUpdates([a, b], bigger);
    expect(drawnBounds(next[0]!).minX).toBe(100);
    expect(drawnBounds(next[1]!).minX).toBeCloseTo(100 + 200 * 1.1, 1);
  });
});
