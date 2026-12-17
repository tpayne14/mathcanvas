import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createFrame, createFreehand, createShape, createText } from "../../doc/factories";
import { emptyDocument, type DocObject, type WorkspaceDocument } from "../../doc/types";
import {
  leadOf,
  readingOrder,
  readingOrderOf,
  selectionFor,
  stopName,
  strokeGroupOf,
  type Placed,
} from "./readingOrder";

const box = (id: string, x: number, y: number, w: number, h: number): Placed => ({
  id,
  box: { minX: x, minY: y, maxX: x + w, maxY: y + h },
});

function docOf(objects: DocObject[]): WorkspaceDocument {
  return {
    ...emptyDocument(),
    objects: Object.fromEntries(objects.map((o) => [o.id, o])),
    order: objects.map((o) => o.id),
  };
}

const rect = (id: string, x: number, y: number, width: number, height: number, rotation = 0): DocObject => ({
  ...createShape({ id, kind: "rectangle", position: { x, y }, size: { width, height } }),
  rotation,
});

describe("reading order", () => {
  it("reads rows from the top, and left to right within a row", () => {
    // Two rows: a, b, c overlap in height; d and e are below them. Stacking order is scrambled.
    const items = [
      box("e", 0, 300, 50, 50),
      box("c", 400, 20, 50, 50),
      box("a", 0, 0, 50, 50),
      box("d", 300, 310, 50, 50),
      box("b", 200, 40, 50, 50),
    ];
    expect(readingOrderOf(items)).toEqual(["a", "b", "c", "e", "d"]);
  });

  it("joins a row through a tall object, and reads a column top down", () => {
    // The tall frame-like box overlaps both small ones in height and width: one row, one column.
    const items = [box("low", 20, 200, 40, 40), box("tall", 0, 0, 300, 300), box("high", 20, 20, 40, 40)];
    expect(readingOrderOf(items)).toEqual(["tall", "high", "low"]);
    // Side by side under a wide title: a row of its own for the title, then left to right.
    expect(
      readingOrderOf([box("right", 300, 100, 100, 50), box("title", 0, 0, 400, 50), box("left", 0, 100, 100, 50)]),
    ).toEqual(["title", "left", "right"]);
  });

  it("keeps touching edges apart, and breaks ties by stacking order", () => {
    expect(readingOrderOf([box("below", 0, 50, 50, 50), box("above", 100, 0, 50, 50)])).toEqual(["above", "below"]);
    expect(readingOrderOf([box("right", 50, 0, 50, 50), box("left", 0, 0, 50, 50)])).toEqual(["left", "right"]);
    expect(readingOrderOf([box("first", 0, 0, 50, 50), box("second", 0, 0, 50, 50)])).toEqual(["first", "second"]);
    expect(readingOrderOf([box("second", 0, 0, 50, 50), box("first", 0, 0, 50, 50)])).toEqual(["second", "first"]);
  });

  it("orders a document's objects by the boxes they take up as drawn, rotation included", () => {
    // Upright, the tall bar spans both rows and comes first, before "top"'s row is done. Turned 90° it
    // lies flat between the rows, so it's read after the top row.
    const objects = [rect("bar", 300, 0, 20, 400), rect("top", 0, 0, 100, 50), rect("bottom", 0, 300, 100, 50)];
    expect(readingOrder(docOf(objects))).toEqual(["top", "bottom", "bar"]);
    const turned = [rect("bar", 300, 0, 20, 400, 90), objects[1]!, objects[2]!];
    expect(readingOrder(docOf(turned))).toEqual(["top", "bar", "bottom"]);
  });

  it("reads a frame before what's in it, and skips ids with no object", () => {
    const frame = createFrame({ id: "frame", position: { x: 0, y: 0 }, size: { width: 400, height: 300 } });
    const inside = { ...createText({ id: "note", text: "Hi", position: { x: 20, y: 20 } }), frameId: "frame" };
    const doc = docOf([frame, inside]);
    expect(readingOrder(doc)).toEqual(["frame", "note"]);
    expect(readingOrder({ ...doc, order: ["ghost", ...doc.order] })).toEqual(["frame", "note"]);
  });

  const boxes = fc.uniqueArray(
    fc.record({
      id: fc.string({ minLength: 1, maxLength: 4 }),
      x: fc.integer({ min: -1000, max: 1000 }),
      y: fc.integer({ min: -1000, max: 1000 }),
      w: fc.integer({ min: 0, max: 400 }),
      h: fc.integer({ min: 0, max: 400 }),
    }),
    { selector: (b) => b.id, maxLength: 30 },
  );
  const placedOf = (bs: { id: string; x: number; y: number; w: number; h: number }[]) =>
    bs.map((b) => box(b.id, b.x, b.y, b.w, b.h));

  it("lists every object once, the same however the board is moved or zoomed", () => {
    fc.assert(
      fc.property(
        boxes,
        fc.integer({ min: -500, max: 500 }),
        fc.integer({ min: -500, max: 500 }),
        fc.constantFrom(0.25, 0.5, 2, 3),
        (bs, dx, dy, s) => {
          const order = readingOrderOf(placedOf(bs));
          expect([...order].sort()).toEqual(bs.map((b) => b.id).sort());
          const moved = bs.map((b) => box(b.id, (b.x + dx) * s, (b.y + dy) * s, b.w * s, b.h * s));
          expect(readingOrderOf(moved)).toEqual(order);
        },
      ),
      { seed: 20261127, numRuns: 300 },
    );
  });

  it("reads separate rows top to bottom, and a single row left to right", () => {
    fc.assert(
      fc.property(boxes, (bs) => {
        // Each box in a band of its own, 500 apart: top to bottom, whatever their x.
        const rows = bs.map((b, i) => box(b.id, b.x, i * 500, b.w, b.h));
        const byTop = [...rows].sort((a, b) => a.box.minY - b.box.minY).map((r) => r.id);
        expect(readingOrderOf([...rows].reverse())).toEqual(byTop);
        // All in one row (sharing y 0 to 10) and apart across: left to right.
        const row = bs.map((b, i) => box(b.id, i * 500, b.y > 0 ? 0 : -b.h, 400, b.h + 10));
        expect(readingOrderOf([...row].reverse())).toEqual(row.map((r) => r.id));
      }),
      { seed: 20261127, numRuns: 300 },
    );
  });

  it("never reads an object before one entirely above it in the same column", () => {
    fc.assert(
      fc.property(boxes, (bs) => {
        const items = placedOf(bs);
        const order = readingOrderOf(items);
        const at = new Map(order.map((id, i) => [id, i]));
        for (const a of items) {
          for (const b of items) {
            const sameColumn = a.box.minX < b.box.maxX && b.box.minX < a.box.maxX;
            if (sameColumn && a.box.maxY <= b.box.minY && a.box.minY < b.box.minY) {
              expect(at.get(a.id)!).toBeLessThan(at.get(b.id)!);
            }
          }
        }
      }),
      { seed: 20261127, numRuns: 300 },
    );
  });
});

describe("pen strokes written together are one stop (owner list item 32)", () => {
  const stroke = (id: string, x: number, y = 0): DocObject =>
    createFreehand({
      id,
      position: { x, y },
      points: [
        { x: 0, y: 0 },
        { x: 20, y: 40 },
      ],
    });
  const word = (prefix: string, x: number, y = 0) =>
    ["1", "2", "3", "4"].map((n, i) => stroke(prefix + n, x + i * 25, y));

  it("reads a written word as one stop, named by its first stroke", () => {
    const doc = docOf(word("a", 0));
    expect(readingOrder(doc)).toEqual(["a1"]);
    expect(strokeGroupOf(doc, "a3")).toBeDefined();
    expect(leadOf(strokeGroupOf(doc, "a3")!)).toBe("a1");
  });

  it("reads two separate words as two stops, in reading order, with a shape between them in its place", () => {
    const doc = docOf([...word("a", 0), ...word("b", 600), rect("r", 0, 300, 50, 50)]);
    expect(readingOrder(doc)).toEqual(["a1", "b1", "r"]);
  });

  it("places the group by all its strokes, not only its first", () => {
    // The first stroke is far down; the rest are high up beside a shape that sits between the two heights.
    const doc = docOf([
      stroke("s1", 0, 400),
      stroke("s2", 25, 400),
      stroke("s3", 50, 400),
      rect("mid", 400, 200, 50, 50),
    ]);
    expect(readingOrder(doc)).toEqual(["mid", "s1"]);
  });

  it("lists each stroke again once the group is opened", () => {
    const doc = docOf(word("a", 0));
    expect(readingOrder(doc, new Set(["a1"]))).toEqual(["a1", "a2", "a3", "a4"]);
  });

  it("leaves single strokes and strokes of different colors as they were", () => {
    const red = { ...stroke("r2", 25), style: { ...stroke("r2", 25).style, stroke: "#e03131" } } as DocObject;
    const doc = docOf([stroke("r1", 0), red]);
    expect(readingOrder(doc)).toEqual(["r1", "r2"]);
  });

  it("names a group's stop as the list does, and a single object by its own name", () => {
    const doc = docOf([...word("a", 0), rect("r", 0, 300, 50, 50)]);
    expect(stopName(doc, "a1")).toBe("Pen writing, 4 strokes, black");
    expect(stopName(doc, "a1", new Set(["a1"]))).toBe("Freehand drawing");
    expect(stopName(doc, "r")).toMatch(/rectangle/i);
  });

  it("selects the whole group from its stop, only the stroke once it is open, and just the object otherwise", () => {
    const doc = docOf([...word("a", 0), rect("r", 0, 300, 50, 50)]);
    expect(selectionFor(doc, "a1")).toEqual(["a1", "a2", "a3", "a4"]);
    expect(selectionFor(doc, "a1", new Set(["a1"]))).toEqual(["a1"]);
    expect(selectionFor(doc, "a2")).toEqual(["a2"]);
    expect(selectionFor(doc, "r")).toEqual(["r"]);
  });

  it("is the list drawer's grouping: the same groups, so the two never disagree", () => {
    const doc = docOf([...word("a", 0), ...word("b", 600)]);
    const leads = readingOrder(doc).map((id) => strokeGroupOf(doc, id)!.ids);
    expect(leads).toEqual([
      ["a1", "a2", "a3", "a4"],
      ["b1", "b2", "b3", "b4"],
    ]);
  });
});
