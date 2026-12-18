import { describe, expect, it } from "vitest";
import { createGridMath, layoutOf, newCell, newRows } from "./gridMath";
import {
  dropSpots,
  findCells,
  firstSpot,
  moveTerm,
  moveWords,
  spotAt,
  spotWords,
  whereIs,
  withBoxDeleted,
  type DropSpot,
} from "./gridMoves";
import type { GridMath } from "./types";

const SIGNS = new Set(["+", "=", "\u2212"]);
const cell = (content: string) => newCell(SIGNS.has(content) ? "sign" : "math", content);
const block = (rows: string[][]): GridMath =>
  createGridMath({ position: { x: 0, y: 0 }, fontSize: 28, rows: newRows(rows.map((r) => r.map(cell))) });
const texts = (b: GridMath) => b.gridRows.map((r) => r.cells.map((c) => c.content));

describe("moving a term", () => {
  it("is inserted between two boxes, and the rest of its row closes the gap", () => {
    const b = block([["2x", "+", "3", "=", "7"]]);
    const r = moveTerm(b, { row: 0, index: 2 }, { kind: "insert", row: 0, index: 5 })!;
    expect(texts(r)).toEqual([["2x", "+", "=", "7", "3"]]);
    const front = moveTerm(b, { row: 0, index: 4 }, { kind: "insert", row: 0, index: 0 })!;
    expect(texts(front)).toEqual([["7", "2x", "+", "3", "="]]);
  });

  it("swaps with the box it is dropped on", () => {
    const b = block([["2x", "+", "3", "=", "7"]]);
    expect(texts(moveTerm(b, { row: 0, index: 0 }, { kind: "swap", row: 0, index: 4 })!)).toEqual([
      ["7", "+", "3", "=", "2x"],
    ]);
  });

  it("goes to another row, and a row it empties goes", () => {
    const b = block([["2x", "+", "3"], ["7"]]);
    const r = moveTerm(b, { row: 1, index: 0 }, { kind: "insert", row: 0, index: 3 })!;
    expect(texts(r)).toEqual([["2x", "+", "3", "7"]]);
    const swapped = moveTerm(b, { row: 1, index: 0 }, { kind: "swap", row: 0, index: 2 })!;
    expect(texts(swapped)).toEqual([["2x", "+", "7"], ["3"]]);
  });

  it("keeps each box's own identity, kind and width", () => {
    const b = block([["2x", "+", "3"]]);
    const r = moveTerm(b, { row: 0, index: 1 }, { kind: "insert", row: 0, index: 3 })!;
    expect(r.gridRows[0]!.cells[2]).toBe(b.gridRows[0]!.cells[1]);
    expect(r.gridRows[0]!.cells[2]!.kind).toBe("sign");
  });

  it("refuses a move that changes nothing, or from an empty box", () => {
    const b = block([["2x", "+", "3"]]);
    expect(moveTerm(b, { row: 0, index: 1 }, { kind: "insert", row: 0, index: 1 })).toBeNull();
    expect(moveTerm(b, { row: 0, index: 1 }, { kind: "insert", row: 0, index: 2 })).toBeNull();
    expect(moveTerm(b, { row: 0, index: 1 }, { kind: "swap", row: 0, index: 1 })).toBeNull();
    expect(moveTerm(b, { row: 0, index: 1 }, { kind: "swap", row: 0, index: 9 })).toBeNull();
    expect(moveTerm(block([[""]]), { row: 0, index: 0 }, { kind: "insert", row: 0, index: 1 })).toBeNull();
  });

  it("is said in words", () => {
    const b = block([["2x", "+", "3", "=", "7"]]);
    expect(moveWords(b, { row: 0, index: 2 }, { kind: "insert", row: 0, index: 5 })).toBe("Moved 3 to the end");
    expect(moveWords(b, { row: 0, index: 0 }, { kind: "swap", row: 0, index: 4 })).toBe("Swapped 2 x and 7");
    expect(spotWords(b, { kind: "insert", row: 0, index: 2 })).toBe("between plus and 3");
    expect(spotWords(block([["1"], ["2"]]), { kind: "insert", row: 1, index: 0 })).toBe("the start of row 2");
  });
});

describe("the places a term can go", () => {
  it("are every gap and every other written box, in reading order, never where it already is", () => {
    const b = block([["2x", "+", "3"]]);
    const spots = dropSpots(b, { row: 0, index: 1 });
    expect(spots.map((s) => `${s.kind[0]}${s.index}`)).toEqual(["i0", "s0", "s2", "i3"]);
    for (const s of spots) expect(moveTerm(b, { row: 0, index: 1 }, s)).not.toBeNull();
  });

  it("start with the one just after the term", () => {
    const b = block([["2x", "+", "3"]]);
    expect(firstSpot(b, { row: 0, index: 0 })).toEqual({ kind: "swap", row: 0, index: 1 } satisfies DropSpot);
    // Nothing after the last box: the last place there is.
    expect(firstSpot(b, { row: 0, index: 2 })).toEqual({ kind: "swap", row: 0, index: 1 } satisfies DropSpot);
  });
});

describe("the place a pointer means", () => {
  const b = block([["2x", "+", "3"], ["7"]]);
  const layout = layoutOf(b);
  const c0 = layout.rows[0]!.cells[0]!;
  const row = layout.rows[0]!;

  it("the middle of a box is a swap, near its edge an insert", () => {
    const from = { row: 1, index: 0 };
    expect(spotAt(b, from, { x: c0.x + c0.width / 2, y: row.y + 5 })).toEqual({ kind: "swap", row: 0, index: 0 });
    expect(spotAt(b, from, { x: c0.x + c0.width * 0.1, y: row.y + 5 })).toEqual({ kind: "insert", row: 0, index: 0 });
    expect(spotAt(b, from, { x: c0.x + c0.width * 0.9, y: row.y + 5 })).toEqual({ kind: "insert", row: 0, index: 1 });
    expect(spotAt(b, from, { x: 9999, y: row.y + 5 })).toEqual({ kind: "insert", row: 0, index: 3 });
  });

  it("is nothing over the term itself", () => {
    expect(spotAt(b, { row: 0, index: 0 }, { x: c0.x + c0.width / 2, y: row.y + 5 })).toBeNull();
  });
});

describe("naming a term", () => {
  const b = block([
    ["2x", "+", "3", "=", "7"],
    ["2x", "=", "4"],
  ]);
  it("finds a box by its math, its words, or its sign", () => {
    expect(findCells(b, "3", "3")).toEqual([{ row: 0, index: 2 }]);
    expect(findCells(b, "two x", "2x")).toEqual([
      { row: 0, index: 0 },
      { row: 1, index: 0 },
    ]);
    expect(findCells(b, "plus")).toEqual([{ row: 0, index: 1 }]);
    expect(findCells(b, "equals")).toEqual([
      { row: 0, index: 3 },
      { row: 1, index: 1 },
    ]);
    expect(findCells(b, "nine", "9")).toEqual([]);
  });
});

describe("deleting a box", () => {
  it("closes the gap, and takes a row that was one box with it", () => {
    const b = block([["2x", "+", "3"], ["7"]]);
    expect(texts(withBoxDeleted(b, { row: 0, index: 1 }))).toEqual([["2x", "3"], ["7"]]);
    expect(texts(withBoxDeleted(b, { row: 1, index: 0 }))).toEqual([["2x", "+", "3"]]);
    expect(whereIs(b, b.gridRows[1]!.cells[0]!.id)).toEqual({ row: 1, index: 0 });
  });
});
