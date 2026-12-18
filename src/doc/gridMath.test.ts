import { describe, expect, it } from "vitest";
import {
  boxAt,
  BOX_LINE_OPACITY,
  boxCorner,
  boxFor,
  cellAtPoint,
  clearPosition,
  createGridMath,
  fontSizeOf,
  gridMathRect,
  gridMathSize,
  isTall,
  layoutOf,
  mathWidthEm,
  newCell,
  newRows,
  nextCell,
  previousCell,
  rectsOverlap,
  rowUnits,
  settledPosition,
  snapToBoxGrid,
  spanFor,
  tidied,
  touchesOthers,
  verticalCell,
  withCell,
  withCellInserted,
  withCellRemoved,
  withContent,
  withRowInserted,
  withRowRemoved,
} from "./gridMath";
import { describeGridMath } from "./gridReading";
import type { GridMath, WorkspaceDocument } from "./types";
import { validateObject } from "./validate";

const block = (rows: string[][], at = { x: 0, y: 0 }): GridMath => {
  const box = boxFor(28);
  return createGridMath({
    position: at,
    box,
    rows: newRows(rows.map((cells) => cells.map((c) => newCell(/^[+\u2212=]$/.test(c) ? "sign" : "math", c)))),
  });
};

const docOf = (...blocks: GridMath[]): WorkspaceDocument => ({
  schemaVersion: 1,
  objects: Object.fromEntries(blocks.map((b) => [b.id, b])),
  order: blocks.map((b) => b.id),
});

describe("the box size", () => {
  it("is whole numbers, wide enough for 12x² and about two lines tall, and grows with the text", () => {
    for (const font of [20, 24, 28, 32, 40]) {
      const box = boxFor(font);
      expect(Number.isInteger(box.width) && Number.isInteger(box.height)).toBe(true);
      expect(box.height).toBeGreaterThanOrEqual(2 * font);
      expect(box.height).toBeLessThanOrEqual(3 * font);
      // "12x²" with padding is one box, whatever the size.
      expect(spanFor({ kind: "math", content: "12x^2" }, box)).toBe(1);
      expect(spanFor({ kind: "math", content: "-3x" }, box)).toBe(1);
      expect(fontSizeOf(box)).toBe(font);
    }
    expect(boxFor(40).width).toBeGreaterThan(boxFor(20).width);
  });

  it("widens a term that does not fit (−125x², a long decimal) to two boxes", () => {
    const box = boxFor(28);
    expect(spanFor({ kind: "math", content: "-125x^2" }, box)).toBe(2);
    expect(spanFor({ kind: "math", content: "3.14159265" }, box)).toBe(2);
    expect(spanFor({ kind: "math", content: "7" }, box)).toBe(1);
    expect(spanFor({ kind: "text", content: "check" }, box)).toBe(1);
    expect(spanFor({ kind: "text", content: "Step 1" }, box)).toBeLessThanOrEqual(2);
    expect(spanFor({ kind: "text", content: "Check the answer" }, box)).toBeGreaterThanOrEqual(3);
  });

  it("measures LaTeX by its parts", () => {
    expect(mathWidthEm("x^{2}")).toBeLessThan(mathWidthEm("xx"));
    expect(mathWidthEm("\\frac{1}{2}")).toBeLessThan(mathWidthEm("12"));
    expect(mathWidthEm("\\sqrt{x}")).toBeGreaterThan(mathWidthEm("x"));
  });
});

describe("rows and their layout", () => {
  it("a row with a fraction is two boxes tall, the rest one", () => {
    expect(isTall({ kind: "math", content: "\\frac{1}{2}" })).toBe(true);
    expect(isTall({ kind: "math", content: "x^2" })).toBe(false);
    expect(isTall({ kind: "sign", content: "+" })).toBe(false);
    const b = block([["2x", "+", "3"], ["\\frac{1}{2}", "=", "x"], ["7"]]);
    expect(b.gridRows.map(rowUnits)).toEqual([1, 2, 1]);
    const layout = layoutOf(b);
    expect(layout.rows.map((r) => r.y)).toEqual([0, b.box.height, 3 * b.box.height]);
    expect(layout.height).toBe(4 * b.box.height);
    expect(layout.width).toBe(3 * b.box.width);
  });

  it("a widened term moves the rest of its row right", () => {
    const b = block([["-125x^2", "+", "3"]]);
    const widened = withCell(b, 0, 0, { content: "-125x^2" });
    expect(widened.gridRows[0]!.cells[0]!.span).toBe(2);
    const cells = layoutOf(widened).rows[0]!.cells;
    expect(cells[0]!.width).toBe(2 * b.box.width);
    expect(cells[1]!.x).toBe(2 * b.box.width);
    expect(cells[2]!.x).toBe(3 * b.box.width);
    // And back to one box when it is short again.
    expect(withCell(widened, 0, 0, { content: "5" }).gridRows[0]!.cells[0]!.span).toBe(1);
  });

  it("a block is never smaller than one box", () => {
    const b = createGridMath({ position: { x: 0, y: 0 }, fontSize: 28 });
    expect(gridMathSize(b)).toEqual(b.box);
  });
});

describe("the box grid", () => {
  const box = boxFor(28);
  it("finds the box under a point, and its corner", () => {
    expect(boxAt(box, { x: 5, y: 5 })).toEqual({ col: 0, row: 0 });
    expect(boxAt(box, { x: box.width + 1, y: -1 })).toEqual({ col: 1, row: -1 });
    expect(boxAt(box, { x: -1, y: box.height * 2 + 3 })).toEqual({ col: -1, row: 2 });
    expect(boxCorner(box, 2, -1)).toEqual({ x: 2 * box.width, y: -box.height });
  });
  it("snaps a position to the nearest corner, never -0", () => {
    expect(snapToBoxGrid(box, { x: box.width * 0.4, y: box.height * 1.6 })).toEqual({ x: 0, y: 2 * box.height });
    expect(Object.is(snapToBoxGrid(box, { x: -1, y: -1 }).x, -0)).toBe(false);
  });
  it("a new block sits on the grid wherever it was asked for", () => {
    const b = createGridMath({ position: { x: 133, y: 71 }, fontSize: 28 });
    expect(b.position.x % b.box.width).toBe(0);
    expect(b.position.y % b.box.height).toBe(0);
  });
  it("finds the box at a point of a block, or the end of a row, or nothing", () => {
    const b = block([["2x", "+", "3"], ["7"]]);
    const w = b.box.width;
    const h = b.box.height;
    expect(cellAtPoint(b, { x: w * 1.5, y: h * 0.5 })).toEqual({ row: 0, index: 1, end: false });
    expect(cellAtPoint(b, { x: w * 1.5, y: h * 1.5 })).toEqual({ row: 1, index: 1, end: true });
    expect(cellAtPoint(b, { x: w * 3.5, y: h * 0.5 })).toBeNull();
    expect(cellAtPoint(b, { x: -1, y: 1 })).toBeNull();
    expect(cellAtPoint(b, { x: 1, y: h * 2 + 1 })).toBeNull();
  });
});

describe("keeping blocks apart", () => {
  it("blocks that touch only along an edge do not overlap", () => {
    expect(rectsOverlap({ x: 0, y: 0, width: 10, height: 10 }, { x: 10, y: 0, width: 10, height: 10 })).toBe(false);
    expect(rectsOverlap({ x: 0, y: 0, width: 10, height: 10 }, { x: 9, y: 9, width: 10, height: 10 })).toBe(true);
  });
  it("a block asked for on top of another goes to the nearest free corner, on the grid", () => {
    const a = block([["1", "2"]]);
    const b = block([["3"]]);
    const at = settledPosition(docOf(a), b, { x: 10, y: 5 }, new Set([b.id]));
    expect(rectsOverlap({ ...at, ...gridMathSize(b) }, gridMathRect(a))).toBe(false);
    expect(Math.abs(at.x % b.box.width)).toBe(0);
    expect(Math.abs(at.y % b.box.height)).toBe(0);
    // Straight steps beat diagonals: right next to it, not off in a corner.
    expect(Math.abs(at.x) + Math.abs(at.y)).toBeLessThanOrEqual(2 * a.box.width);
  });
  it("a free place stays where it was asked for, and a moving block ignores its own old place", () => {
    const a = block([["1"]]);
    expect(settledPosition(docOf(a), a, { x: a.box.width, y: 0 }, new Set([a.id]))).toEqual({ x: a.box.width, y: 0 });
    expect(clearPosition(a.box, a.box, { x: 0, y: 0 }, [])).toEqual({ x: 0, y: 0 });
  });
  it("tells when a block has grown into another", () => {
    const a = block([["1"]]);
    const b = block([["2"]], { x: a.box.width, y: 0 });
    expect(touchesOthers(docOf(a, b), b)).toBe(false);
    const grown = withCellInserted(a, 0, 1, newCell("math", "5"));
    expect(touchesOthers(docOf(grown, b), grown)).toBe(true);
  });
});

describe("changing a block", () => {
  it("writes into a box, and into the next one a row has not got yet", () => {
    const b = createGridMath({ position: { x: 0, y: 0 }, fontSize: 28 });
    const one = withContent(b, 0, 0, "math", "2x");
    expect(one.gridRows[0]!.cells.map((c) => c.content)).toEqual(["2x"]);
    const two = withContent(one, 0, 1, "sign", "+");
    expect(two.gridRows[0]!.cells.map((c) => [c.kind, c.content])).toEqual([
      ["math", "2x"],
      ["sign", "+"],
    ]);
    // Nothing is added for nothing, and the same content is the same block.
    expect(withContent(two, 0, 2, "math", "")).toBe(two);
    expect(withContent(two, 0, 0, "math", "2x")).toBe(two);
  });
  it("taking a box away shifts the rest of the row left, and a row keeps at least one box", () => {
    const b = block([["2x", "+", "3"]]);
    const cut = withCellRemoved(b, 0, 1);
    expect(cut.gridRows[0]!.cells.map((c) => c.content)).toEqual(["2x", "3"]);
    expect(layoutOf(cut).rows[0]!.cells[1]!.x).toBe(b.box.width);
    const bare = withCellRemoved(block([["7"]]), 0, 0);
    expect(bare.gridRows[0]!.cells).toHaveLength(1);
    expect(bare.gridRows[0]!.cells[0]!.content).toBe("");
  });
  it("adds a row between two, with a key that sorts there, and refuses to take the last row", () => {
    const b = block([["1"], ["3"]]);
    const more = withRowInserted(b, 0, [newCell("math", "2")]);
    expect(more.gridRows.map((r) => r.cells[0]!.content)).toEqual(["1", "2", "3"]);
    const keys = more.gridRows.map((r) => r.key);
    expect([...keys].sort()).toEqual(keys);
    expect(withRowRemoved(block([["1"]]), 0)).toBeNull();
    expect(withRowRemoved(more, 1)!.gridRows).toHaveLength(2);
  });
  it("trailing empty boxes and rows go when writing finishes, and a block with nothing written goes", () => {
    const b = block([["2x", "", ""], [""], [""]]);
    const t = tidied(b)!;
    expect(t.gridRows).toHaveLength(1);
    expect(t.gridRows[0]!.cells.map((c) => c.content)).toEqual(["2x"]);
    expect(tidied(block([[""], [""]]))).toBeNull();
    // An empty row between written ones is a gap the student left.
    expect(tidied(block([["1"], [""], ["3"]]))!.gridRows).toHaveLength(3);
    const same = block([["1"]]);
    expect(tidied(same)).toBe(same);
  });
});

describe("moving between boxes", () => {
  const b = block([["2x", "+", "3"], ["7"], ["1", "2"]]);
  it("goes on to the next row after the last box, and back to the last box of the row above", () => {
    expect(nextCell(b, { row: 0, index: 1 })).toEqual({ row: 0, index: 2 });
    expect(nextCell(b, { row: 0, index: 2 })).toEqual({ row: 1, index: 0 });
    expect(nextCell(b, { row: 2, index: 1 })).toEqual({ row: 2, index: 1 });
    expect(previousCell(b, { row: 1, index: 0 })).toEqual({ row: 0, index: 2 });
    expect(previousCell(b, { row: 0, index: 0 })).toEqual({ row: 0, index: 0 });
  });
  it("goes up and down in the same column, or to the row's end", () => {
    expect(verticalCell(b, { row: 0, index: 0 }, 1)).toEqual({ row: 1, index: 0 });
    expect(verticalCell(b, { row: 0, index: 2 }, 1)).toEqual({ row: 1, index: 0 });
    expect(verticalCell(b, { row: 2, index: 1 }, -1)).toEqual({ row: 1, index: 0 });
    expect(verticalCell(b, { row: 0, index: 0 }, -1)).toEqual({ row: 0, index: 0 });
  });
});

describe("checking and reading", () => {
  it("a block survives being validated, and its rows come back in order", () => {
    const b = block([
      ["2x", "+", "3", "=", "7"],
      ["2x", "=", "4"],
    ]);
    const json = JSON.parse(JSON.stringify(b)) as unknown;
    expect(validateObject(json, b.id)).toEqual(b);
    // Rows given out of order come back sorted by their keys.
    const shuffled = { ...(json as object), gridRows: [...b.gridRows].reverse() };
    expect((validateObject(shuffled, b.id) as GridMath).gridRows.map((r) => r.id)).toEqual(b.gridRows.map((r) => r.id));
  });
  it("refuses what is not a block of boxes", () => {
    const b = block([["1"]]);
    const json = JSON.parse(JSON.stringify(b)) as Record<string, unknown>;
    expect(() => validateObject({ ...json, gridRows: [] }, b.id)).toThrow();
    expect(() => validateObject({ ...json, box: { width: 0, height: 0 } }, b.id)).toThrow();
    const rows = JSON.parse(JSON.stringify(b.gridRows)) as { cells: { span: number }[] }[];
    rows[0]!.cells[0]!.span = 99;
    expect(() => validateObject({ ...json, gridRows: rows }, b.id)).toThrow();
  });
  it("is described row by row", () => {
    const b = block([
      ["2x", "+", "3", "=", "7"],
      ["2x", "=", "4"],
    ]);
    expect(describeGridMath(b)).toBe("Grid math, 2 rows. Row 1: 2 x, plus, 3, equals, 7. Row 2: 2 x, equals, 4");
    expect(describeGridMath(createGridMath({ position: { x: 0, y: 0 }, fontSize: 28 }))).toBe("Grid math, empty");
  });
});

describe("the faint box lines", () => {
  it("are at least 3:1 against the board in the block's ink (black on white)", () => {
    const channel = (c: number) => {
      const v = c / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    const luminance = (v: number) => channel(v) * 0.2126 + channel(v) * 0.7152 + channel(v) * 0.0722;
    // The ink at BOX_LINE_OPACITY over white: the darkest ink is the worst case for how faint the line looks, the
    // lightest ink that a board can have (still readable) is the worst case for the ratio.
    for (const ink of [0, 30, 60]) {
      const line = Math.round(255 - BOX_LINE_OPACITY * (255 - ink));
      const ratio = (luminance(255) + 0.05) / (luminance(line) + 0.05);
      expect(ratio, `ink ${ink}`).toBeGreaterThanOrEqual(3);
    }
  });
});
