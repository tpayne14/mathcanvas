import { describe, expect, it } from "vitest";
import { equationToRows, rowEquation, rowToLatex, rowsToLatex } from "./gridConvert";
import { boxFor, newCell, newRow } from "./gridMath";

const box = boxFor(28);
const contents = (rows: { content: string; kind: string }[][]) => rows.map((r) => r.map((c) => c.content));
const rowOf = (...parts: [string, string?][]) =>
  newRow(parts.map(([content, kind]) => newCell((kind ?? "math") as "math", content)));

describe("an equation as boxes", () => {
  it("puts each term and sign in a box of its own", () => {
    const r = equationToRows("2x+3=7", box);
    expect(r.ok && contents(r.value)).toEqual([["2x", "+", "3", "=", "7"]]);
    expect(r.ok && r.value[0]!.map((c) => c.kind)).toEqual(["math", "sign", "math", "sign", "math"]);
  });

  it("keeps a leading minus with its number, and a minus after a term a sign", () => {
    const r = equationToRows("-3x-4=-5", box);
    expect(r.ok && contents(r.value)).toEqual([["-3x", "\u2212", "4", "=", "-5"]]);
  });

  it("keeps a fraction and an exponent whole in their box", () => {
    const r = equationToRows("y=\\frac{1}{2}x^{2}+1", box);
    expect(r.ok && contents(r.value)).toEqual([["y", "=", "\\frac{1}{2}x^{2}", "+", "1"]]);
  });

  it("widens a term that doesn't fit one box", () => {
    const r = equationToRows("-12500x^{2}=1", box);
    expect(r.ok && r.value[0]![0]!.span).toBeGreaterThan(1);
  });

  it("gives each equation of a system a row", () => {
    const r = equationToRows("\\begin{cases}y=2x\\\\y=x+1\\end{cases}", box);
    expect(r.ok && contents(r.value)).toEqual([
      ["y", "=", "2x"],
      ["y", "=", "x", "+", "1"],
    ]);
  });

  it("refuses words and an empty equation, saying why", () => {
    const words = equationToRows("\\text{check}+1=2", box);
    expect(!words.ok && words.reason).toMatch(/words/);
    const none = equationToRows("  ", box);
    expect(!none.ok && none.reason).toMatch(/empty/);
  });
});

describe("a row as an equation", () => {
  it("joins the boxes, writing the signs as LaTeX", () => {
    const row = rowOf(["2x"], ["+", "sign"], ["3"], ["=", "sign"], ["7"]);
    expect(rowToLatex(row)).toEqual({ ok: true, value: "2x+3=7" });
    expect(rowToLatex(rowOf(["2x"], ["\u2212", "sign"], ["3"]))).toEqual({ ok: true, value: "2x-3" });
    expect(rowToLatex(rowOf(["a"], ["\u00d7", "sign"], ["b"], ["\u2264", "sign"], ["4"]))).toEqual({
      ok: true,
      value: "a\\times b\\le4",
    });
  });

  it("keeps fractions and exponents", () => {
    const row = rowOf(["y"], ["=", "sign"], ["\\frac{1}{2}x^{2}"]);
    expect(rowEquation(row)).toBe("y=\\frac{1}{2}x^{2}");
  });

  it("skips empty boxes", () => {
    expect(rowToLatex(rowOf(["y"], [""], ["=", "sign"], ["x"]))).toEqual({ ok: true, value: "y=x" });
  });

  it("refuses an empty row and a row with words, saying why", () => {
    const empty = rowToLatex(rowOf([""]));
    expect(!empty.ok && empty.reason).toMatch(/empty/);
    const words = rowToLatex(rowOf(["Step 1", "text"], ["x"]));
    expect(!words.ok && words.reason).toMatch(/“Step 1” holds words/);
    expect(rowEquation(rowOf(["Step 1", "text"]))).toBeNull();
  });

  it("makes one equation for each written row and names the row that is refused", () => {
    expect(rowsToLatex([rowOf(["y"], ["=", "sign"], ["x"]), rowOf([""]), rowOf(["y"], ["=", "sign"], ["2"])])).toEqual({
      ok: true,
      value: [
        { row: 0, latex: "y=x" },
        { row: 2, latex: "y=2" },
      ],
    });
    const bad = rowsToLatex([rowOf(["y"]), rowOf(["Step", "text"])]);
    expect(!bad.ok && bad.reason).toMatch(/^Row 2:/);
  });

  it("round-trips an equation through boxes", () => {
    for (const latex of ["2x+3=7", "y=\\frac{1}{2}x+1", "-3x-4=-5", "x^{2}\\ge4"]) {
      const r = equationToRows(latex, box);
      if (!r.ok) throw new Error(r.reason);
      expect(rowToLatex({ cells: r.value[0]! })).toEqual({ ok: true, value: latex });
    }
  });
});
