import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createShape, createText } from "../../doc/factories";
import { emptyDocument, type DocObject, type WorkspaceDocument } from "../../doc/types";
import { drawnBounds } from "./drawing";
import { addToSelection, boxBetween, clickSelection, contains, objectsInBox } from "./selection";

/** Selecting with the pointer, the pure parts (docs/canvas-plan.md, step 8). */

function doc(objects: DocObject[]): WorkspaceDocument {
  return {
    ...emptyDocument(),
    objects: Object.fromEntries(objects.map((o) => [o.id, o])),
    order: objects.map((o) => o.id),
  };
}

const square = (id: string, x: number, y: number, rotation = 0) => ({
  ...createShape({ id, kind: "rectangle", position: { x, y }, size: { width: 100, height: 100 } }),
  rotation,
});

describe("the selection box", () => {
  it("is the same box whichever way it's dragged", () => {
    const box = { minX: 10, minY: 20, maxX: 50, maxY: 80 };
    expect(boxBetween({ x: 10, y: 20 }, { x: 50, y: 80 })).toEqual(box);
    expect(boxBetween({ x: 50, y: 80 }, { x: 10, y: 20 })).toEqual(box);
    expect(boxBetween({ x: 50, y: 20 }, { x: 10, y: 80 })).toEqual(box);
  });

  it("picks what's drawn wholly inside it, bottom first, touching edges included", () => {
    const d = doc([
      square("a", 0, 0),
      square("b", 200, 0),
      createText({ id: "t", text: "hi", position: { x: 0, y: 200 } }),
    ]);
    expect(objectsInBox(d, { minX: -1, minY: -1, maxX: 101, maxY: 101 })).toEqual(["a"]);
    expect(objectsInBox(d, { minX: 0, minY: 0, maxX: 100, maxY: 100 })).toEqual(["a"]);
    expect(objectsInBox(d, { minX: 1, minY: 0, maxX: 300, maxY: 100 })).toEqual(["b"]);
    expect(objectsInBox(d, { minX: -10, minY: -10, maxX: 400, maxY: 400 })).toEqual(["a", "b", "t"]);
    expect(objectsInBox(d, { minX: 500, minY: 500, maxX: 600, maxY: 600 })).toEqual([]);
  });

  it("counts a turned object by the box it's drawn in", () => {
    // Turned 45°, a 100 square reaches about 20.7 past each side of its box.
    const d = doc([square("r", 100, 100, 45)]);
    expect(objectsInBox(d, { minX: 100, minY: 100, maxX: 200, maxY: 200 })).toEqual([]);
    expect(objectsInBox(d, { minX: 79, minY: 79, maxX: 221, maxY: 221 })).toEqual(["r"]);
  });

  it("picks exactly the objects whose drawn box it contains", () => {
    const object = fc
      .record({
        x: fc.integer({ min: -500, max: 500 }),
        y: fc.integer({ min: -500, max: 500 }),
        r: fc.integer({ min: 0, max: 359 }),
      })
      .map(({ x, y, r }) => ({ x, y, r }));
    fc.assert(
      fc.property(
        fc.array(object, { maxLength: 8 }),
        fc.array(fc.integer({ min: -700, max: 700 }), { minLength: 4, maxLength: 4 }),
        (specs, [a, b, c, e]) => {
          const d = doc(specs.map((p, i) => square(`o${i}`, p.x, p.y, p.r)));
          const box = boxBetween({ x: a!, y: b! }, { x: c!, y: e! });
          const picked = objectsInBox(d, box);
          for (const id of d.order) expect(picked.includes(id)).toBe(contains(box, drawnBounds(d.objects[id]!)));
          expect(picked).toEqual(d.order.filter((id) => picked.includes(id)));
        },
      ),
      { seed: 8, numRuns: 300 },
    );
  });
});

describe("clicking to select", () => {
  it("selects just the object, or keeps a larger selection it's in until the pointer comes up", () => {
    expect(clickSelection([], "a", false)).toEqual(["a"]);
    expect(clickSelection(["b"], "a", false)).toEqual(["a"]);
    const both = ["a", "b"];
    expect(clickSelection(both, "a", false)).toBe(both);
    expect(clickSelection(both, "a", false, true)).toEqual(["a"]);
  });

  it("with Shift, adds the object or takes it out", () => {
    expect(clickSelection(["a"], "b", true)).toEqual(["a", "b"]);
    expect(clickSelection(["a", "b"], "a", true)).toEqual(["b"]);
    expect(clickSelection(["a", "b"], "a", true, true)).toEqual(["b"]);
  });

  it("adds a box's objects to the selection once each", () => {
    const sel = ["a"];
    expect(addToSelection(sel, ["a"])).toBe(sel);
    expect(addToSelection(sel, ["b", "a", "c"])).toEqual(["a", "b", "c"]);
  });
});
