import { describe, expect, it } from "vitest";
import type { Graph } from "../doc/types";
import { latexToMathJson } from "./engine";
import { formatNumber, parseTypedNumber } from "./format";
import { parseFunction } from "./functions";
import { analyzeFunction, describeGraph, describeShape, nextPointName, parametersFor } from "./graph";
import { speakLatex } from "./speech";

const VIEW = { xMin: -10, xMax: 10, yMin: -10, yMax: 10 };

function shapeOf(latex: string, params: Record<string, number> = {}) {
  const parsed = parseFunction(latex);
  if (!parsed.ok) throw new Error(parsed.error);
  return describeShape(analyzeFunction((x) => parsed.evaluate(x, params), VIEW));
}

describe("parseFunction", () => {
  it.each([
    ["y=2x+1", 2, 5],
    ["f(x)=x^2-4", 3, 5],
    ["2x+1=y", 1, 3],
    ["\\sqrt{x}", 4, 2],
    ["\\frac{1}{x}", 4, 0.25],
  ])("reads %s", (latex, x, y) => {
    const parsed = parseFunction(latex);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.evaluate(x, {})).toBeCloseTo(y);
  });

  it("finds parameters and uses their values", () => {
    const parsed = parseFunction("y=mx+b");
    expect(parsed.ok && parsed.parameters).toEqual(["b", "m"]);
    if (parsed.ok) expect(parsed.evaluate(2, { m: 3, b: 1 })).toBe(7);
  });

  it("reads any letter as a number, even after it was typed just before a bracket", () => {
    // Typing a(x − d)² passes through "a(" and "a()": neither may turn a into a function.
    for (const midway of ["y=a\\left(\\right)", "y=d\\left(x\\right)", "y=a\\left(x-d\\right)"]) parseFunction(midway);
    const vertex = parseFunction("y=a\\left(x-d\\right)^2+k");
    expect(vertex.ok && vertex.parameters).toEqual(["a", "d", "k"]);
    if (vertex.ok) expect(vertex.evaluate(3, { a: 2, d: 1, k: 1 })).toBe(9);
    for (const latex of ["y=ax+d", "y=x+a", "y=dx"]) {
      const parsed = parseFunction(latex);
      expect(parsed.ok, latex).toBe(true);
      if (parsed.ok) expect(Number.isFinite(parsed.evaluate(2, { a: 1, d: 1 })), latex).toBe(true);
    }
  });

  it("reads a typed dx as d times x, f(x) = … as y = …, and keeps e as Euler's number", () => {
    const dx = parseFunction("y=\\differentialD x");
    expect(dx.ok && dx.parameters).toEqual(["d"]);
    if (dx.ok) expect(dx.evaluate(3, { d: 2 })).toBe(6);
    const f = parseFunction("f\\left(x\\right)=x^2");
    expect(f.ok && f.parameters).toEqual([]);
    if (f.ok) expect(f.evaluate(3, {})).toBe(9);
    const e = parseFunction("y=e^x");
    expect(e.ok && e.parameters).toEqual([]);
    if (e.ok) expect(e.evaluate(1, {})).toBeCloseTo(Math.E);
  });

  it.each([
    ["", /Type a function/],
    ["2x+", /couldn't read/],
    ["x=3", /Vertical lines/],
    ["y^2=x", /Write the function as y =/],
  ])("explains why %j can't be graphed", (latex, message) => {
    const parsed = parseFunction(latex);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.error).toMatch(message);
  });
});

describe("graph descriptions", () => {
  it("describes a line the way SPEC.md does", () => {
    expect(shapeOf("y=2x+1")).toBe("Line, slope 2, y-intercept 1, passes through (0, 1) and (1, 3)");
  });

  it("describes horizontal lines and slopes from sliders", () => {
    expect(shapeOf("y=3")).toBe("Horizontal line at y = 3");
    expect(shapeOf("y=mx+b", { m: -0.5, b: 2 })).toBe(
      "Line, slope -0.5, y-intercept 2, passes through (0, 2) and (1, 1.5)",
    );
  });

  it("describes parabolas with vertex and x-intercepts", () => {
    expect(shapeOf("y=x^2-4")).toBe(
      "Parabola opening upward, vertex (0, -4), y-intercept -4, crosses the x-axis at x = -2 and x = 2",
    );
    expect(shapeOf("y=-(x-1)^2")).toBe(
      "Parabola opening downward, vertex (1, 0), y-intercept -1, touches the x-axis at x = 1",
    );
    expect(shapeOf("y=x^2+1")).toMatch(/doesn't cross the x-axis$/);
  });

  it("describes other curves by intercepts and gaps", () => {
    expect(shapeOf("y=\\sin(x)")).toMatch(/^Curve, y-intercept 0, crosses the x-axis at x = -9.42, x = -6.28/);
    expect(shapeOf("y=\\frac{1}{x}")).toBe(
      "Curve, not defined at x = 0, doesn't cross the x-axis in view, not defined everywhere in view",
    );
    expect(shapeOf("y=\\sqrt{x}")).toMatch(
      /^Curve, y-intercept 0, crosses the x-axis at x = 0, not defined everywhere in view$/,
    );
  });

  it("describes a whole graph with sliders and points", () => {
    const graph: Pick<Graph, "functions" | "plotPoints" | "parameters" | "viewport"> = {
      viewport: VIEW,
      functions: [{ id: "f1", latex: "y=mx+1", color: "#1971c2" }],
      parameters: [{ name: "m", value: 2, min: -10, max: 10, step: 0.1 }],
      plotPoints: [
        { id: "p1", name: "A", x: 1, y: 3 },
        { id: "p2", name: "B", x: 4, y: 0 },
      ],
    };
    const text = describeGraph(graph);
    expect(text).toContain("Graph showing x from -10 to 10 and y from -10 to 10");
    expect(text).toContain("Line, slope 2, y-intercept 1");
    expect(text).toContain("Sliders: m is 2");
    expect(text).toMatch(/Point A at \(1, 3\), on y equals/);
    expect(text).toMatch(/Point B at \(4, 0\)$/);
  });

  it("keeps slider values for parameters still in use", () => {
    const existing = [{ name: "m", value: 5, min: 0, max: 9, step: 1 }];
    expect(parametersFor([{ id: "f", latex: "y=mx+b", color: "#000" }], existing)).toEqual([
      { name: "b", value: 1, min: -10, max: 10, step: 0.1 },
      existing[0],
    ]);
    expect(parametersFor([{ id: "f", latex: "y=x", color: "#000" }], existing)).toEqual([]);
  });

  it("names points A, B, … skipping taken names", () => {
    expect(nextPointName([])).toBe("A");
    expect(nextPointName(["A", "C"])).toBe("B");
  });
});

describe("speech and formatting", () => {
  it.each([
    ["y=2x+1", "y equals 2 x plus 1"],
    ["A=\\pi r^2", "capital A equals pi r squared"],
    ["f(x)=x^2-4", "f of x equals x squared minus 4"],
    ["\\frac{1}{2}", "half"],
    ["", ""],
  ])("speaks %j as plain words", (latex, words) => {
    expect(speakLatex(latex)).toBe(words);
  });

  it("formats numbers for students", () => {
    expect(formatNumber(-0.0001)).toBe("0");
    expect(formatNumber(1.005)).toBe("1");
    expect(formatNumber(2.5)).toBe("2.5");
  });

  it("reads numbers students type", () => {
    expect(["2.5", " -3 ", "2,5", "−4", "1/2", "-3/4", ".5"].map(parseTypedNumber)).toEqual([
      2.5, -3, 2.5, -4, 0.5, -0.75, 0.5,
    ]);
    expect(["", "abc", "1/0", "2x"].map(parseTypedNumber)).toEqual([null, null, null, null]);
  });

  it("converts LaTeX to MathJSON", () => {
    expect(latexToMathJson("x^2")).toBe('["Power","x",2]');
  });
});
