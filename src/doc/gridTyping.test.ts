import { describe, expect, it } from "vitest";
import { describeGridMath, describeGridMathBoxes, boxBeingRead } from "./gridReading";
import { isTall, createGridMath, newCell, newRows } from "./gridMath";
import { backspaceEmpty, deleteEmpty, enterRow, splitTerms, textOf, typeInto } from "./gridTyping";
import type { GridMath } from "./types";

const block = (rows: string[][] = [[""]]): GridMath =>
  createGridMath({
    id: "g",
    position: { x: 0, y: 0 },
    rows: newRows(rows.map((r) => r.map((c) => newCell(/^[+\u2212=\u00d7\u00f7]$/.test(c) ? "sign" : "math", c)))),
  });
const texts = (b: GridMath, r = 0) => b.gridRows[r]!.cells.map((c) => c.content);

describe("fractions", () => {
  it("MathLive's short form \\frac12 makes a tall row too", () => {
    expect(isTall({ kind: "math", content: "\\frac12" })).toBe(true);
    expect(isTall({ kind: "math", content: "\\frac{1}{2}" })).toBe(true);
    expect(isTall({ kind: "math", content: "\\fracture" })).toBe(false);
  });
});

describe("splitTerms", () => {
  it("cuts at each sign", () => {
    expect(splitTerms("2x+3=7", true).map((p) => p.content)).toEqual(["2x", "+", "3", "=", "7"]);
  });
  it("keeps signs inside fractions, brackets and exponents", () => {
    expect(splitTerms("\\frac{a+1}{2}", true)).toHaveLength(1);
    expect(splitTerms("\\left(x+1\\right)", true)).toHaveLength(1);
    expect(splitTerms("x^{2+3}", true)).toHaveLength(1);
  });
  it("a leading minus belongs to the term at a row's start or after a sign, else it is a sign", () => {
    expect(splitTerms("-3", true)).toEqual([{ kind: "math", content: "-3" }]);
    expect(splitTerms("-3", false)).toEqual([
      { kind: "sign", content: "\u2212" },
      { kind: "math", content: "3" },
    ]);
    expect(splitTerms("x=-3", false).map((p) => p.content)).toEqual(["x", "=", "-3"]);
  });
  it("reads typed commands as signs, and an exponent's closing sign ends the term", () => {
    expect(splitTerms("2\\times3\\le4", true).map((p) => p.content)).toEqual(["2", "\u00d7", "3", "\u2264", "4"]);
    expect(splitTerms("x^{2+}", true).map((p) => p.content)).toEqual(["x^{2}", "+"]);
  });
  it("reads words", () => {
    expect(textOf("\\text{Step 1}")).toBe("Step 1");
    expect(textOf("2x")).toBeNull();
  });
});

describe("typing into a box", () => {
  it("a term fills its box and stays", () => {
    const r = typeInto(block(), { row: 0, index: 0 }, "2x");
    expect(texts(r.block)).toEqual(["2x"]);
    expect(r.at).toEqual({ row: 0, index: 0 });
  });
  it("a sign closes the term, takes a box and leaves the next one ready", () => {
    const r = typeInto(block([["2x"]]), { row: 0, index: 0 }, "2x+");
    expect(texts(r.block)).toEqual(["2x", "+"]);
    expect(r.block.gridRows[0]!.cells[1]!.kind).toBe("sign");
    expect(r.at).toEqual({ row: 0, index: 2 });
  });
  it("every sign has its own box", () => {
    for (const s of ["+", "=", "\\times", "\\div", "\\le", "-"]) {
      const r = typeInto(block([["3"]]), { row: 0, index: 0 }, `3${s}`);
      expect(r.block.gridRows[0]!.cells[1]!.kind).toBe("sign");
    }
  });
  it("a sign typed in an empty box is a box of its own and moves on", () => {
    const r = typeInto(block([["2x", ""]]), { row: 0, index: 1 }, "=");
    expect(texts(r.block)).toEqual(["2x", "="]);
    expect(r.at.index).toBe(2);
  });
  it("a minus after a sign belongs to the number", () => {
    const r = typeInto(block([["x", "=", ""]]), { row: 0, index: 2 }, "-3");
    expect(texts(r.block)).toEqual(["x", "=", "-3"]);
    expect(r.at.index).toBe(2);
  });
  it("a term too wide widens to two boxes", () => {
    const r = typeInto(block(), { row: 0, index: 0 }, "-125x^{2}");
    expect(r.block.gridRows[0]!.cells[0]!.span).toBe(2);
    const short = typeInto(r.block, { row: 0, index: 0 }, "12x^{2}");
    expect(short.block.gridRows[0]!.cells[0]!.span).toBe(1);
  });
  it("pasted whole equations land one term to a box, shifting the rest right", () => {
    const r = typeInto(block([["a", "z"]]), { row: 0, index: 0 }, "2x+3=7");
    expect(texts(r.block)).toEqual(["2x", "+", "3", "=", "7", "z"]);
    expect(r.at.index).toBe(4);
  });
  it("writing in the box past the row's end adds it", () => {
    const r = typeInto(block([["2x"]]), { row: 0, index: 1 }, "+");
    expect(texts(r.block)).toEqual(["2x", "+"]);
    expect(r.at.index).toBe(2);
  });
  it("words are a text box", () => {
    const r = typeInto(block(), { row: 0, index: 0 }, "\\text{Step 1}");
    expect(r.block.gridRows[0]!.cells[0]).toMatchObject({ kind: "text", content: "Step 1" });
  });
  it("rubbing a sign out leaves an empty box", () => {
    const r = typeInto(block([["2x", "+"]]), { row: 0, index: 1 }, "");
    expect(r.block.gridRows[0]!.cells[1]).toMatchObject({ kind: "math", content: "" });
  });
  it("a sign box left as it is makes no new box after it", () => {
    const b = block([["2x", "+", "3"]]);
    expect(typeInto(b, { row: 0, index: 1 }, "+").block).toBe(b);
  });
  it("nothing changes for the same writing", () => {
    const b = block([["2x"]]);
    expect(typeInto(b, { row: 0, index: 0 }, "2x").block).toBe(b);
  });
  it("each box's typing is its own undo step key", () => {
    const a = typeInto(block(), { row: 0, index: 0 }, "2");
    const b = typeInto(a.block, { row: 0, index: 0 }, "2x");
    expect(a.key).toBe(b.key);
    const c = typeInto(b.block, { row: 0, index: 0 }, "2x+");
    expect(c.key).not.toBe(b.key);
  });
});

describe("Backspace, Delete and Enter", () => {
  it("Backspace in an empty box takes it away and goes back one, the rest shifting left", () => {
    const b = block([["2x", "+", "", "7"]]);
    const r = backspaceEmpty(b, { row: 0, index: 2 })!;
    expect(texts(r.block)).toEqual(["2x", "+", "7"]);
    expect(r.at).toEqual({ row: 0, index: 1 });
  });
  it("Backspace in the box not written yet only goes back", () => {
    const b = block([["2x", "+"]]);
    const r = backspaceEmpty(b, { row: 0, index: 2 })!;
    expect(r.block).toBe(b);
    expect(r.at.index).toBe(1);
  });
  it("Backspace in a row's first box goes to the end of the row above, taking an empty row", () => {
    const b = block([["2x", "+"], [""]]);
    const r = backspaceEmpty(b, { row: 1, index: 0 })!;
    expect(r.block.gridRows).toHaveLength(1);
    expect(r.at).toEqual({ row: 0, index: 1 });
    expect(backspaceEmpty(b, { row: 0, index: 0 })).toBeNull();
  });
  it("Delete in an empty box closes the gap", () => {
    expect(texts(deleteEmpty(block([["2x", "", "7"]]), { row: 0, index: 1 })!)).toEqual(["2x", "7"]);
  });
  it("Enter starts a new row under the first box of the row above", () => {
    const r = enterRow(block([["2x", "+", "3"]]), { row: 0, index: 2 })!;
    expect(r.block.gridRows).toHaveLength(2);
    expect(r.at).toEqual({ row: 1, index: 0 });
    expect(r.block.gridRows[0]!.key < r.block.gridRows[1]!.key).toBe(true);
  });
  it("Enter inserts between rows, and on an empty last row means done", () => {
    const b = { ...block([["a"], ["b"]]) };
    const r = enterRow(b, { row: 0, index: 0 })!;
    expect(r.block.gridRows.map((x) => x.cells[0]!.content)).toEqual(["a", "", "b"]);
    expect(enterRow(block([["a"], [""]]), { row: 1, index: 0 })).toBeNull();
  });
});

describe("reading box by box (P3)", () => {
  const two = () =>
    block([
      ["2x", "+", "3", "=", "7"],
      ["2x", "=", "4"],
    ]);
  it("says each written box with its place in the words", () => {
    const { text, boxes } = describeGridMathBoxes(two());
    expect(text).toBe("Grid math, 2 rows. Row 1: 2 x, plus, 3, equals, 7. Row 2: 2 x, equals, 4");
    expect(boxes).toHaveLength(8);
    expect(text.slice(boxes[1]!.start, boxes[1]!.end)).toBe("plus");
    expect(text.slice(boxes[5]!.start, boxes[5]!.end)).toBe("2 x");
    expect(describeGridMath(two())).toBe(text);
  });
  it("finds the box a word being said is in, even inside a longer reading", () => {
    const b = two();
    const { text, boxes } = describeGridMathBoxes(b);
    const reading = `Grid math. ${text}`;
    const at = reading.indexOf(text);
    expect(boxBeingRead([b], reading, at + boxes[3]!.start)).toEqual({ id: b.id, cellId: b.gridRows[0]!.cells[3]!.id });
    expect(boxBeingRead([b], reading, at + boxes[6]!.start)).toEqual({ id: b.id, cellId: b.gridRows[1]!.cells[1]!.id });
    // On the comma between two boxes the one just said stays lit; before the block's words, none.
    expect(boxBeingRead([b], reading, at + boxes[0]!.end + 1)?.cellId).toBe(b.gridRows[0]!.cells[0]!.id);
    expect(boxBeingRead([b], reading, 2)).toBeNull();
    expect(boxBeingRead([b], "Something else entirely", 3)).toBeNull();
  });
  it("skips empty boxes and says an empty block", () => {
    expect(describeGridMathBoxes(block([[""]]))).toEqual({ text: "Grid math, empty", boxes: [] });
    expect(describeGridMathBoxes(block([["a", "", "b"]])).boxes).toHaveLength(2);
  });
});
