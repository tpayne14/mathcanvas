import { describe, expect, it } from "vitest";
import type { Graph, GraphParameter } from "../doc/types";
import { latexToMathJson } from "./engine";
import { formatNumber, parseTypedNumber } from "./format";
import { holds, parseFunction, parseShape, shapeHolds } from "./functions";
import {
  analyzeFunction,
  describeFunction,
  describeGraph,
  describeShape,
  functionProblem,
  inRegion,
  nextPointName,
  parametersFor,
  passesThrough,
} from "./graph";
import { distanceToCurve, fitConic, traceImplicit } from "./implicit";
import { speakLatex } from "./speech";

const VIEW = { xMin: -10, xMax: 10, yMin: -10, yMax: 10 };

function shapeOf(latex: string, params: Record<string, number> = {}) {
  const parsed = parseFunction(latex);
  if (!parsed.ok) throw new Error(parsed.error);
  if (parsed.kind !== "y") throw new Error(`${latex} is not solved for y`);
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
    if (parsed.ok && parsed.kind === "y") expect(parsed.evaluate(x, {})).toBeCloseTo(y);
  });

  it("finds parameters and uses their values", () => {
    const parsed = parseFunction("y=mx+b");
    expect(parsed.ok && parsed.parameters).toEqual(["b", "m"]);
    if (parsed.ok && parsed.kind === "y") expect(parsed.evaluate(2, { m: 3, b: 1 })).toBe(7);
  });

  it("reads any letter as a number, even after it was typed just before a bracket", () => {
    // Typing a(x − d)² passes through "a(" and "a()": neither may turn a into a function.
    for (const midway of ["y=a\\left(\\right)", "y=d\\left(x\\right)", "y=a\\left(x-d\\right)"]) parseFunction(midway);
    const vertex = parseFunction("y=a\\left(x-d\\right)^2+k");
    expect(vertex.ok && vertex.parameters).toEqual(["a", "d", "k"]);
    if (vertex.ok && vertex.kind === "y") expect(vertex.evaluate(3, { a: 2, d: 1, k: 1 })).toBe(9);
    for (const latex of ["y=ax+d", "y=x+a", "y=dx"]) {
      const parsed = parseFunction(latex);
      expect(parsed.ok, latex).toBe(true);
      if (parsed.ok && parsed.kind === "y")
        expect(Number.isFinite(parsed.evaluate(2, { a: 1, d: 1 })), latex).toBe(true);
    }
  });

  it("reads a typed dx as d times x, f(x) = … as y = …, and keeps e as Euler's number", () => {
    const dx = parseFunction("y=\\differentialD x");
    expect(dx.ok && dx.parameters).toEqual(["d"]);
    if (dx.ok && dx.kind === "y") expect(dx.evaluate(3, { d: 2 })).toBe(6);
    const f = parseFunction("f\\left(x\\right)=x^2");
    expect(f.ok && f.parameters).toEqual([]);
    if (f.ok && f.kind === "y") expect(f.evaluate(3, {})).toBe(9);
    const e = parseFunction("y=e^x");
    expect(e.ok && e.parameters).toEqual([]);
    if (e.ok && e.kind === "y") expect(e.evaluate(1, {})).toBeCloseTo(Math.E);
  });

  it.each([
    ["", /Type an equation/],
    ["2x+", /couldn't read/],
    ["1<x<3", /one inequality at a time/],
    ["x^2+y^2", /Add an equals sign/],
    ["2=3", /Use x or y/],
  ])("explains why %j can't be graphed", (latex, message) => {
    const parsed = parseFunction(latex);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.error).toMatch(message);
  });

  it.each([
    ["y=2x+1", "y"],
    ["3=y", "y"],
    ["x=3", "x"],
    ["y^2=x", "x"],
    ["x=y", "y"],
    ["x^2+y^2=25", "implicit"],
    ["2y=4x+2", "implicit"],
    ["xy=1", "implicit"],
    ["y=y^2+x", "implicit"],
  ])("reads %s as solved for %s, or neither", (latex, kind) => {
    const parsed = parseFunction(latex);
    expect(parsed.ok && parsed.kind).toBe(kind);
  });

  it("reads x = g(y) with x for each y, and any equation as left minus right", () => {
    const sideways = parseFunction("x=y^2-1");
    if (!sideways.ok || sideways.kind !== "x") throw new Error("not solved for x");
    expect(sideways.evaluate(3, {})).toBe(8);
    expect(sideways.level({})(8, 3)).toBe(0);

    const circle = parseFunction("x^2+y^2=r^2");
    if (!circle.ok) throw new Error(circle.error);
    expect(circle.parameters).toEqual(["r"]);
    const level = circle.level({ r: 5 });
    expect(level(3, 4)).toBe(0);
    expect(level(0, 0)).toBe(-25);
  });
});

describe("descriptions of any equation", () => {
  const describe1 = (latex: string, parameters: GraphParameter[] = []) =>
    describeFunction({ id: "f", latex, color: "#000" }, { parameters, viewport: VIEW });

  it.each([
    ["x=3", "Vertical line at x = 3"],
    ["x=2y+4", "Line, slope 0.5, y-intercept -2, passes through (0, -2) and (1, -1.5)"],
    ["y^2=x", "Parabola opening to the right, vertex (0, 0), x-intercept 0, touches the y-axis at y = 0"],
    [
      "x=-(y-1)^2+4",
      "Parabola opening to the left, vertex (4, 1), x-intercept 3, crosses the y-axis at y = -1 and y = 3",
    ],
  ])("describes %s, solved for x", (latex, text) => {
    expect(describe1(latex)).toBe(text);
  });

  it.each([
    ["x^2+y^2=25", "Circle, center (0, 0), radius 5"],
    ["(x-1)^2+(y+2)^2=9", "Circle, center (1, -2), radius 3"],
    ["\\frac{x^2}{9}+\\frac{y^2}{4}=1", "Ellipse, center (0, 0), width 6, height 4"],
    ["x^2-y^2=1", "Hyperbola opening left and right, center (0, 0), vertices (-1, 0) and (1, 0)"],
    ["y^2-x^2=4", "Hyperbola opening up and down, center (0, 0), vertices (0, -2) and (0, 2)"],
    ["xy=1", "Hyperbola, center (0, 0), in the top right and bottom left around its center"],
    ["xy=-2", "Hyperbola, center (0, 0), in the top left and bottom right around its center"],
    ["2x+3y=6", "Line, slope -0.67, y-intercept 2, passes through (0, 2) and (1, 1.33)"],
    ["2y=x^2-4", "Parabola opening upward, vertex (0, -2), y-intercept -2, crosses the x-axis at x = -2 and x = 2"],
    ["x^2=4", "Two vertical lines, at x = -2 and x = 2"],
    ["y^2=9", "Two horizontal lines, at y = -3 and y = 3"],
    ["(x+y)^2=1", "Two parallel lines, slope -1, y-intercepts -1 and 1"],
    ["x^2-y^2=0", "Two lines crossing at (0, 0)"],
    ["x^2+y^2=0", "only the point (0, 0)"],
    ["x^2+y^2=-1", "has no points: it's never true"],
    ["x+y=y+x", "true everywhere: every point is on it"],
    ["x^2+xy+y^2=3", "Tilted ellipse, center (0, 0), 4.9 across at its longest and 2.83 at its narrowest"],
  ])("describes %s as a conic", (latex, text) => {
    expect(describe1(latex)).toBe(text);
  });

  it("uses slider values in an equation that isn't solved for x or y", () => {
    expect(describe1("x^2+y^2=r^2", [{ name: "r", value: 4, min: 0, max: 10, step: 1 }])).toBe(
      "Circle, center (0, 0), radius 4",
    );
  });

  it("describes any other curve by where it crosses the axes", () => {
    expect(describe1("x=y^3+y")).toBe("Curve, x-intercept 0, crosses the y-axis at y = 0");
    expect(describe1("x^3+y^3=8")).toBe("Curve, crosses the x-axis at x = 2, crosses the y-axis at y = 2");
    expect(describe1("x^4+y^4=100000")).toBe("Curve, none of it in view");
  });

  it("finds points on any equation", () => {
    const graph: Pick<Graph, "functions" | "plotPoints" | "parameters" | "viewport"> = {
      viewport: VIEW,
      functions: [
        { id: "f1", latex: "x^2+y^2=25", color: "#1971c2" },
        { id: "f2", latex: "x=3", color: "#e03131" },
      ],
      parameters: [],
      plotPoints: [
        { id: "p1", name: "A", x: 3, y: 4 },
        { id: "p2", name: "B", x: 1, y: 1 },
      ],
    };
    const text = describeGraph(graph);
    expect(text).toContain("Point A at (3, 4), on x squared plus y squared equals 25 and x equals 3");
    expect(text).toMatch(/Point B at \(1, 1\)$/);
  });
});

describe("inequalities", () => {
  const describe1 = (latex: string) =>
    describeFunction({ id: "f", latex, color: "#000" }, { parameters: [], viewport: VIEW });

  it.each([
    // The equation, its boundary's kind, whether the boundary is left out, a point in it and one not.
    ["y<2x+1", "y", true, [0, 0], [0, 2]],
    ["y\\ge x^2", "y", false, [0, 1], [2, 0]],
    ["2x+1>y", "y", true, [0, 0], [0, 2]],
    ["x\\le 3", "x", false, [3, 0], [4, 0]],
    ["x^2+y^2<25", "implicit", true, [0, 0], [5, 0]],
  ] as const)("reads %s with its boundary solved for %s", (latex, kind, strict, inside, outside) => {
    const parsed = parseFunction(latex);
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.kind).toBe(kind);
    expect(parsed.inequality?.strict).toBe(strict);
    const level = parsed.level({});
    expect(holds(parsed.inequality!, level(inside[0], inside[1]))).toBe(true);
    expect(holds(parsed.inequality!, level(outside[0], outside[1]))).toBe(false);
  });

  it.each([
    // ≠ holds on both sides of its boundary and never on it: the boundary's kind, a point on it, and one off it each side.
    ["y\\ne 2x+1", "y", [0, 1], [0, 3], [0, -3]],
    ["x\\ne 3", "x", [3, 5], [4, 0], [2, 0]],
    ["x^2+y^2\\ne 25", "implicit", [5, 0], [0, 0], [6, 0]],
  ] as const)("reads %s as holding on both sides of its boundary, never on it", (latex, kind, on, side, other) => {
    const parsed = parseFunction(latex);
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.kind).toBe(kind);
    expect(parsed.inequality).toEqual({ sign: 0, strict: true });
    const level = parsed.level({});
    expect(holds(parsed.inequality!, level(on[0], on[1]))).toBe(false);
    expect(holds(parsed.inequality!, level(side[0], side[1]))).toBe(true);
    expect(holds(parsed.inequality!, level(other[0], other[1]))).toBe(true);
    expect(holds(parsed.inequality!, Number.NaN)).toBe(false);
  });

  it("holds on the right side, with the boundary only for ≤ and ≥", () => {
    const below = parseFunction("y<2x+1");
    const atLeast = parseFunction("y\\ge 2x+1");
    if (!below.ok || !atLeast.ok) throw new Error("not read");
    const [levelBelow, levelAtLeast] = [below.level({}), atLeast.level({})];
    expect(holds(below.inequality!, levelBelow(0, 0))).toBe(true);
    expect(holds(below.inequality!, levelBelow(0, 1))).toBe(false);
    expect(holds(atLeast.inequality!, levelAtLeast(0, 1))).toBe(true);
    expect(holds(atLeast.inequality!, levelAtLeast(0, 5))).toBe(true);
    expect(holds(atLeast.inequality!, levelAtLeast(0, 0))).toBe(false);
    expect(parseFunction("y=2x+1").ok && (parseFunction("y=2x+1") as { inequality: unknown }).inequality).toBeNull();
  });

  it.each([
    [
      "y<2x+1",
      "Shaded below the boundary, which is dashed: not included. Boundary: Line, slope 2, y-intercept 1, passes through (0, 1) and (1, 3)",
    ],
    [
      "y\\ge x^2",
      "Shaded above the boundary, which is solid: included. Boundary: Parabola opening upward, vertex (0, 0), y-intercept 0, touches the x-axis at x = 0",
    ],
    ["x>-3", "Shaded to the right of the boundary, which is dashed: not included. Boundary: Vertical line at x = -3"],
    ["3\\ge x", "Shaded to the left of the boundary, which is solid: included. Boundary: Vertical line at x = 3"],
    [
      "x^2+y^2\\le 25",
      "Shaded inside the boundary, which is solid: included. Boundary: Circle, center (0, 0), radius 5",
    ],
    [
      "x^2+y^2>4",
      "Shaded outside the boundary, which is dashed: not included. Boundary: Circle, center (0, 0), radius 2",
    ],
    [
      "x^2-y^2<1",
      "Shaded between the two branches of the boundary, which is dashed: not included. Boundary: Hyperbola opening left and right, center (0, 0), vertices (-1, 0) and (1, 0)",
    ],
    [
      "x^3+y^3<8",
      "Shaded on the side of the boundary with (0, 0), which is dashed: not included. Boundary: Curve, crosses the x-axis at x = 2, crosses the y-axis at y = 2",
    ],
  ])("describes %s", (latex, text) => {
    expect(describe1(latex)).toBe(text);
  });

  it.each([
    [
      "y\\ne 2x+1",
      "Shaded above and below the boundary, with hatching. The boundary itself is dashed: not included. Boundary: Line, slope 2, y-intercept 1, passes through (0, 1) and (1, 3)",
    ],
    [
      "x\\ne 3",
      "Shaded to the left and right of the boundary, with hatching. The boundary itself is dashed: not included. Boundary: Vertical line at x = 3",
    ],
    [
      "x^2+y^2\\ne 25",
      "Shaded inside and outside the boundary, with hatching. The boundary itself is dashed: not included. Boundary: Circle, center (0, 0), radius 5",
    ],
    [
      "x^3+y^3\\ne 8",
      "Shaded everywhere except on the boundary, with hatching. The boundary itself is dashed: not included. Boundary: Curve, crosses the x-axis at x = 2, crosses the y-axis at y = 2",
    ],
    [
      "y\\ne |x|",
      "Shaded above and below the boundary, with hatching. The boundary itself is dashed: not included. Boundary: V-shape opening upward, vertex (0, 0), slope -1 to the left and 1 to the right, y-intercept 0, touches the x-axis at x = 0",
    ],
  ])("describes %s as hatched on both sides", (latex, text) => {
    expect(describe1(latex)).toBe(text);
  });

  it("says a point is in the shaded region of a ≠, or on its boundary", () => {
    const text = describeGraph({
      viewport: VIEW,
      functions: [{ id: "f1", latex: "y\\ne x", color: "#1971c2" }],
      parameters: [],
      plotPoints: [
        { id: "p1", name: "A", x: 2, y: 0 },
        { id: "p2", name: "B", x: 1, y: 1 },
      ],
    });
    expect(text).toContain("Point A at (2, 0), in the shaded region of y is not equal to x");
    expect(text).toContain("Point B at (1, 1), on the boundary of y is not equal to x");
  });

  it("says which points are in a shaded region, and which are on its boundary", () => {
    const text = describeGraph({
      viewport: VIEW,
      functions: [{ id: "f1", latex: "y<2x+1", color: "#1971c2" }],
      parameters: [],
      plotPoints: [
        { id: "p1", name: "A", x: 2, y: 0 },
        { id: "p2", name: "B", x: 0, y: 1 },
        { id: "p3", name: "C", x: 0, y: 4 },
      ],
    });
    expect(text).toContain("Point A at (2, 0), in the shaded region of y");
    expect(text).toContain("Point B at (0, 1), on the boundary of y");
    expect(text).toMatch(/Point C at \(0, 4\)$/);
  });
});

describe("tracing an equation", () => {
  it("draws a circle as one closed piece, every point on it", () => {
    const traced = traceImplicit((x, y) => x * x + y * y - 25, VIEW, 100, 100);
    expect(traced.pieces).toBe(1);
    expect(traced.xs.length).toBeGreaterThan(100);
    traced.xs.forEach((x, i) => expect(Math.hypot(x, traced.ys[i]!)).toBeCloseTo(5, 3));
    expect(traced.xs[0]).toBeCloseTo(traced.xs.at(-1)!, 9);
    expect(traced.ys[0]).toBeCloseTo(traced.ys.at(-1)!, 9);
  });

  it("draws both branches of a hyperbola, with nothing across the gap", () => {
    const traced = traceImplicit((x, y) => x * y - 1, VIEW, 80, 80);
    expect(traced.pieces).toBe(2);
    const pieces: number[][] = [[]];
    traced.xs.forEach((x) => (Number.isNaN(x) ? pieces.push([]) : pieces.at(-1)!.push(x)));
    expect(pieces.map((p) => Math.sign(p[0]!)).sort()).toEqual([-1, 1]);
    for (const piece of pieces) expect(new Set(piece.map(Math.sign)).size).toBe(1);
  });

  it("draws nothing across a pole, where the level jumps instead of crossing 0", () => {
    // y = 1/x written as y − 1/x = 0 jumps from −∞ to +∞ along x = 0.
    const traced = traceImplicit((x, y) => y - 1 / x, VIEW, 81, 81);
    for (let i = 1; i < traced.xs.length; i++) {
      const [a, b] = [traced.xs[i - 1]!, traced.xs[i]!];
      if (!Number.isNaN(a) && !Number.isNaN(b)) expect(Math.sign(a)).toBe(Math.sign(b));
    }
  });

  it("finds a conic's numbers, and nothing for other curves", () => {
    expect(fitConic((x, y) => 2 * x * x + 3 * x * y - y + 4, VIEW)).toEqual({ a: 2, b: 3, c: 0, d: 0, e: -1, f: 4 });
    expect(fitConic((x, y) => Math.sin(Math.PI * x) + y, VIEW)).toBeNull();
    expect(fitConic((x, y) => x ** 3 - y, VIEW)).toBeNull();
  });

  it("measures how far a point is from the curve", () => {
    const circle = (x: number, y: number) => x * x + y * y - 25;
    expect(distanceToCurve(circle, 3, 4)).toBe(0);
    expect(distanceToCurve(circle, 6, 0)).toBeCloseTo(11 / 12, 3);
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

  it.each([
    [
      "y=|x-2|",
      "V-shape opening upward, vertex (2, 0), slope -1 to the left and 1 to the right, y-intercept 2, touches the x-axis at x = 2",
    ],
    [
      "y=|x|-3",
      "V-shape opening upward, vertex (0, -3), slope -1 to the left and 1 to the right, y-intercept -3, crosses the x-axis at x = -3 and x = 3",
    ],
    [
      "y=-2|x+1|+4",
      "V-shape opening downward, vertex (-1, 4), slope 2 to the left and -2 to the right, y-intercept 2, crosses the x-axis at x = -3 and x = 1",
    ],
    [
      "y=|x|+2",
      "V-shape opening upward, vertex (0, 2), slope -1 to the left and 1 to the right, y-intercept 2, doesn't cross the x-axis",
    ],
    [
      "y=\\operatorname{abs}(x-1)",
      "V-shape opening upward, vertex (1, 0), slope -1 to the left and 1 to the right, y-intercept 1, touches the x-axis at x = 1",
    ],
  ])("describes the absolute value %s as a V", (latex, text) => {
    expect(shapeOf(latex)).toBe(text);
  });

  it("describes x = |y| as a V on its side, and leaves a W as a curve", () => {
    expect(describeFunction({ id: "f", latex: "x=|y-1|", color: "#000" }, { parameters: [], viewport: VIEW })).toBe(
      "Sideways V-shape opening to the right, vertex (0, 1), x-intercept 1, touches the y-axis at y = 1",
    );
    expect(shapeOf("y=||x|-2|")).toBe("Curve, y-intercept 2, crosses the x-axis at x = -2 and x = 2");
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
    ["x\\ne 3", "x is not equal to 3"],
    ["|x-2|\\le 1", "absolute value of x minus 2 end absolute value is less than or equal to 1"],
    ["x<-1\\lor x>3", "x is less than minus 1 or x is greater than 3"],
    ["y=2.5x-1.75", "y equals 2.5 x minus 1.75"],
    // Not "equals.5", which a voice reads as the end of a sentence.
    ["y=.5x-.25", "y equals .5 x minus .25"],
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

describe("compound inequalities on the plane", () => {
  const readShape = (latex: string) => {
    const shape = parseShape(latex);
    if (!shape.ok) throw new Error(shape.error);
    return shape;
  };

  it.each([
    // Typed as a chain, with and, with \land or with or: how many parts, and how they join.
    ["0<y<x", "and", 2],
    ["-2<y\\le 3", "and", 2],
    ["y>1\\text{ and }y<3", "and", 2],
    ["y>1\\land y<3", "and", 2],
    ["y<-3\\lor y>1", "or", 2],
    ["x<-1\\text{ or }x>3", "or", 2],
    ["y>x\\land y<-x\\land x<5", "and", 3],
    ["y>1", "single", 1],
  ])("reads %s as %s of %i part(s)", (latex, mode, count) => {
    const shape = readShape(latex);
    expect(shape.mode).toBe(mode);
    expect(shape.parts).toHaveLength(count);
  });

  it("holds where all of an and's parts hold, or any of an or's, and never on a ≠'s or strict edge", () => {
    const between = shapeHolds(readShape("1<y\\le 3"), {});
    expect([between(0, 2), between(0, 3), between(0, 1), between(0, 4), between(0, 0)]).toEqual([
      true,
      true,
      false,
      false,
      false,
    ]);
    const beyond = shapeHolds(readShape("x<-1\\lor x>3"), {});
    expect([beyond(-2, 0), beyond(0, 0), beyond(4, 5), beyond(-1, 0), beyond(3, 0)]).toEqual([
      true,
      false,
      true,
      false,
      false,
    ]);
    expect(shapeHolds(readShape("y\\ne x\\land y>0"), {})(1, 2)).toBe(true);
    expect(shapeHolds(readShape("y\\ne x\\land y>0"), {})(2, 2)).toBe(false);
  });

  it("keeps the letters of every part as sliders", () => {
    const shape = readShape("a<y<b");
    expect(shape.parameters).toEqual(["a", "b"]);
    expect(parametersFor([{ id: "f", latex: "a<y<b", color: "#000" }], []).map((p) => p.name)).toEqual(["a", "b"]);
  });

  it.each([
    ["y>1\\land y=2", /must be an inequality/],
    ["y>1\\land x<2\\lor y<3", /only and, or only or/],
    ["y>1\\land", /couldn't read|Join inequalities/],
  ])("explains why %j can't be graphed", (latex, message) => {
    const shape = parseShape(latex);
    expect(shape.ok).toBe(false);
    if (!shape.ok) expect(shape.error).toMatch(message);
  });

  it.each([
    [
      "1<y<3",
      "Shaded between the boundaries, with cross-hatching. First part: Shaded above the boundary, which is dashed: not included. Boundary: Horizontal line at y = 1. Second part: Shaded below the boundary, which is dashed: not included. Boundary: Horizontal line at y = 3",
    ],
    [
      "1<x\\le 3",
      "Shaded between the boundaries, with cross-hatching. First part: Shaded to the right of the boundary, which is dashed: not included. Boundary: Vertical line at x = 1. Second part: Shaded to the left of the boundary, which is solid: included. Boundary: Vertical line at x = 3",
    ],
    [
      "y<-3\\lor y>1",
      "Shaded beyond the boundaries, on the far side of each, with horizontal lines. First part: Shaded below the boundary, which is dashed: not included. Boundary: Horizontal line at y = -3. Second part: Shaded above the boundary, which is dashed: not included. Boundary: Horizontal line at y = 1",
    ],
    [
      "x<-1\\text{ or }x>3",
      "Shaded beyond the boundaries, on the far side of each, with horizontal lines. First part: Shaded to the left of the boundary, which is dashed: not included. Boundary: Vertical line at x = -1. Second part: Shaded to the right of the boundary, which is dashed: not included. Boundary: Vertical line at x = 3",
    ],
    [
      "y>x\\land y<-x\\land x<5",
      "Shaded between the boundaries, with cross-hatching. First part: Shaded above the boundary, which is dashed: not included. Boundary: Line, slope 1, y-intercept 0, passes through (0, 0) and (1, 1). Second part: Shaded below the boundary, which is dashed: not included. Boundary: Line, slope -1, y-intercept 0, passes through (0, 0) and (1, -1). Third part: Shaded to the left of the boundary, which is dashed: not included. Boundary: Vertical line at x = 5",
    ],
  ])("describes %s in words", (latex, text) => {
    expect(describeFunction({ id: "f", latex, color: "#000" }, { parameters: [], viewport: VIEW })).toBe(text);
  });

  it("is a graphable function on the plane, and a point in it is told so", () => {
    expect(functionProblem("1<y<3", { parameters: [], viewport: VIEW, display: "plane" })).toBe("");
    expect(functionProblem("x<-1\\lor x>3", { parameters: [], viewport: VIEW, display: "plane" })).toBe("");
    expect(inRegion("1<y<3", { x: 0, y: 2 }, {})).toBe(true);
    expect(inRegion("1<y<3", { x: 0, y: 5 }, {})).toBe(false);
    expect(passesThrough("1<y<3", { x: 4, y: 3 }, {})).toBe(true);
    const text = describeGraph({
      viewport: VIEW,
      display: "plane",
      functions: [{ id: "f1", latex: "1<y<3", color: "#1971c2" }],
      parameters: [],
      plotPoints: [
        { id: "p1", name: "A", x: 0, y: 2 },
        { id: "p2", name: "B", x: 0, y: 3 },
      ],
    });
    expect(text).toContain("Point A at (0, 2), in the shaded region of");
    expect(text).toContain("Point B at (0, 3), on the boundary of");
  });
});
