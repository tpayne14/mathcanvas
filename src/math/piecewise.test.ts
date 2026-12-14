import type { Graph } from "../doc/types";
import { fillFunction } from "../doc/tablePoints";
import { curveSides, onKeptSides } from "./regionSides";
import { describe, expect, it } from "vitest";
import { parseFunction } from "./functions";
import { describeFunction } from "./graph";
import { piecewiseEnds } from "./piecewise";
import { describePoint, traceFunction } from "./sonify";

const VIEW = { xMin: -10, xMax: 10, yMin: -10, yMax: 10 };
const cases = (...rows: string[]) => `y=\\begin{cases}${rows.join("\\\\")}\\end{cases}`;

function ends(latex: string, view = VIEW) {
  const parsed = parseFunction(latex);
  if (!parsed.ok) throw new Error(parsed.error);
  return piecewiseEnds(parsed, {}, view).map((e) => ({
    ...e,
    x: Math.round(e.x * 1e4) / 1e4 + 0,
    y: Math.round(e.y * 1e4) / 1e4 + 0,
  }));
}

describe("reading cases", () => {
  it("lists each piece with what it holds for, and 'otherwise' for the rest", () => {
    const parsed = parseFunction(cases("x+1&x<0", "2&0\\le x<2", "x&\\text{otherwise}"));
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.piecewise?.pieces).toEqual([
      { expression: "x+1", condition: "x<0" },
      { expression: "2", condition: "0\\le x<2" },
      { expression: "x", condition: "otherwise" },
    ]);
    if (parsed.kind !== "y") throw new Error("not solved for y");
    expect(parsed.evaluate(-3, {})).toBe(-2);
    expect(parsed.evaluate(1, {})).toBe(2);
    expect(parsed.evaluate(5, {})).toBe(5);
  });

  it("is not piecewise unless it has cases", () => {
    const parsed = parseFunction("y=|x|");
    expect(parsed.ok && parsed.piecewise).toBeNull();
    expect(piecewiseEnds(parsed as never, {}, VIEW)).toEqual([]);
  });
});

describe("the ends of the pieces", () => {
  it("is closed where the piece includes its end and open where it doesn't, at a jump", () => {
    expect(ends(cases("x&x<0", "x^2+1&x\\ge 0"))).toEqual([
      { x: 0, y: 0, open: true },
      { x: 0, y: 1, open: false },
    ]);
  });

  it("puts an open circle on both sides of a point the pieces leave out", () => {
    expect(ends(cases("x&x<0", "2&x>0"))).toEqual([
      { x: 0, y: 0, open: true },
      { x: 0, y: 2, open: true },
    ]);
  });

  it("has a piece of one point, closed, between two open ends", () => {
    expect(ends(cases("x&x<0", "3&x=0", "1&x>0"))).toEqual([
      { x: 0, y: 0, open: true },
      { x: 0, y: 3, open: false },
      { x: 0, y: 1, open: true },
    ]);
  });

  it("marks nothing where the pieces join", () => {
    expect(ends(cases("-x&x<0", "x&x\\ge 0"))).toEqual([]);
    expect(ends(cases("x&x<1", "1&x\\ge 1"))).toEqual([]);
  });

  it("marks the end of a piece with nothing after it, and finds every jump of three pieces", () => {
    expect(ends(cases("x&x<2"))).toEqual([{ x: 2, y: 2, open: true }]);
    expect(ends(cases("x+1&x<0", "2&0\\le x<2", "x+1&\\text{otherwise}"))).toEqual([
      { x: 0, y: 1, open: true },
      { x: 0, y: 2, open: false },
      { x: 2, y: 2, open: true },
      { x: 2, y: 3, open: false },
    ]);
  });

  it("is not fooled by a steep piece or a pole", () => {
    expect(ends(cases("50x&x<1", "50x&x\\ge 1"))).toEqual([]);
    expect(ends(cases("\\frac{1}{x}&x<0", "x&x\\ge 0"))).toEqual([]);
  });

  it("swaps x and y for x = g(y)", () => {
    expect(ends("x=\\begin{cases}y&y<0\\\\y+2&y\\ge 0\\end{cases}")).toEqual([
      { x: 0, y: 0, open: true },
      { x: 2, y: 0, open: false },
    ]);
  });
});

describe("telling a piecewise function", () => {
  const describeIt = (latex: string) =>
    describeFunction({ id: "f", latex, color: "#000" }, { parameters: [], viewport: VIEW });

  it("tells each piece, where it holds, and each end as an open or a closed circle", () => {
    expect(describeIt(cases("x&x<0", "x^2+1&x\\ge 0"))).toMatch(
      /^Piecewise function in 2 pieces\. Piece 1: y is x, when x is less than 0\. Piece 2: y is x squared plus 1, when 0 is less than or equal to x\. Open circle \(not included\) at \(0, 0\)\. Closed circle \(included\) at \(0, 1\)\. Overall: Curve/,
    );
  });

  it("says 'everywhere else' for otherwise, and when the pieces join", () => {
    expect(describeIt(cases("-x&x<0", "x&\\text{otherwise}"))).toMatch(
      /Piece 2: y is x, everywhere else\. The pieces join with no jumps in view\. Overall: V-shape opening upward/,
    );
  });
});

describe("the sound of a piecewise function", () => {
  const trace = (latex: string) => {
    const t = traceFunction(latex, { viewport: VIEW, parameters: [] });
    if ("error" in t) throw new Error(t.error);
    return t;
  };

  it("says which end is closed and which is open at a jump", () => {
    const t = trace(cases("x&x<0", "x^2+1&x\\ge 0"));
    expect(describePoint(t, 0)).toBe("x is 0, y is 1, open circle where y is 0 (not included), closed circle");
    expect(describePoint(t, 2)).toBe("x is 2, y is 5");
    expect(describePoint(t, -3)).toBe("x is -3, y is -3");
  });

  it("says an end left out of every piece, where the function isn't defined", () => {
    const t = trace(cases("x&x<0", "2&x>0"));
    expect(describePoint(t, 0)).toBe(
      "x is 0, y is not defined, open circle where y is 0 (not included), open circle where y is 2 (not included)",
    );
  });
});

describe("a piecewise function where a graph's functions are used", () => {
  const fn = { id: "f", latex: cases("x&x<0", "x^2+1&x\\ge 0"), color: "#000" };

  it("fills a linked table's y column, piece by piece", () => {
    const f = fillFunction({ display: "plane", parameters: [], functions: [fn] } as unknown as Graph);
    expect([-2, 0, 2].map((x) => f?.(x))).toEqual([-2, 1, 5]);
  });

  it("is a curve a placed region keeps its side of", () => {
    const sides = curveSides({ x: 3, y: 20 }, [fn], {});
    expect(sides).toHaveLength(1);
    expect(onKeptSides(sides, 2, 30)).toBe(true);
    expect(onKeptSides(sides, 2, 0)).toBe(false);
    expect(onKeptSides(sides, -2, 0)).toBe(true);
  });
});

describe("a single point a piece skips (a hole)", () => {
  it("is an open circle where two pieces meet but neither holds", () => {
    expect(ends(cases("x&x<2", "x&x>2"))).toEqual([{ x: 2, y: 2, open: true }]);
  });

  it("is found where the pieces differ, as an open end on each side, with no extra hole mark", () => {
    const marks = ends(cases("x&x<2", "x+1&x>2"));
    expect(marks.filter((m) => m.open)).toHaveLength(2);
    expect(marks.every((m) => m.x === 2)).toBe(true);
  });

  it("finds one at a half and one at a tidy decimal, between the samples", () => {
    expect(ends(cases("1&x<-1.5", "1&x>-1.5"))).toEqual([{ x: -1.5, y: 1, open: true }]);
    expect(ends(cases("x&x<1.3", "x&x>1.3"))).toEqual([{ x: 1.3, y: 1.3, open: true }]);
  });

  it("finds one in a small view, and a tidy one in a large view", () => {
    const small = { xMin: -1, xMax: 1, yMin: -1, yMax: 1 };
    expect(ends(cases("x&x<0.3", "x&x>0.3"), small)).toEqual([{ x: 0.3, y: 0.3, open: true }]);
    const large = { xMin: -500, xMax: 500, yMin: -500, yMax: 500 };
    expect(ends(cases("2&x<130", "2&x>130"), large)).toEqual([{ x: 130, y: 2, open: true }]);
  });

  it("is not a mark where the function simply isn't defined on one side or is a pole", () => {
    expect(ends(cases("1/x&x\\ne0", "5&x=0"))).toEqual([]);
    expect(ends(cases("\\sqrt{x}&x\\ge0", "0&x<0")).every((m) => m.x === 0)).toBe(true);
  });
});

describe("the removable hole of an ordinary function", () => {
  it("is an open circle where a fraction is 0/0 and both sides agree", () => {
    expect(ends("y=\\frac{x^2-1}{x-1}")).toEqual([{ x: 1, y: 2, open: true }]);
    expect(ends("y=\\frac{x^2-4}{x+2}")).toEqual([{ x: -2, y: -4, open: true }]);
  });

  it("marks nothing for a pole, a log's edge, or a curve with no gap", () => {
    expect(ends("y=\\frac{1}{x}")).toEqual([]);
    expect(ends("y=\\ln\\left|x\\right|")).toEqual([]);
    expect(ends("y=x^2")).toEqual([]);
    expect(ends("y=\\sqrt{x}")).toEqual([]);
  });

  it("is said in the description", () => {
    const parsed = parseFunction("y=\\frac{x^2-1}{x-1}");
    if (!parsed.ok) throw new Error(parsed.error);
    const graph = { viewport: VIEW, parameters: [], functions: [] } as unknown as Graph;
    expect(describeFunction({ id: "f", latex: "y=\\frac{x^2-1}{x-1}", color: "#000" } as never, graph)).toContain(
      "Hole, an open circle, at (1, 2)",
    );
  });
});
