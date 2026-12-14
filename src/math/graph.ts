/**
 * Plain-language analysis of graphs (SPEC item 8): what each equation looks
 * like, where it crosses the axes, and where the student's points sit.
 * Works numerically, so it handles any equation the Compute Engine can evaluate.
 */
import type { Graph, GraphFunction, GraphParameter, Viewport } from "../doc/types";
import { formatNumber, formatPair, listPhrase } from "./format";
import {
  holds,
  parseShape,
  shapeHolds,
  type Inequality,
  type Shape,
  type ParameterValues,
  type ParsedFunction,
} from "./functions";
import { distanceToCurve, fitConic, traceImplicit, type Conic, type Level } from "./implicit";
import { describeSolution, parseNumberLine, showsNumberLine, solveNumberLine } from "./numberLine";
import { piecewiseEnds } from "./piecewise";
import { speakLatex } from "./speech";
import {
  describeLine,
  describeNumberLinePiece,
  describeRegion,
  linesOf,
  numberLinePiecesOf,
  pieceNames,
  pointLook,
  regionsOf,
} from "./pieces";

export type FunctionShape =
  | { kind: "line"; slope: number; intercept: number }
  | { kind: "parabola"; a: number; vertex: { x: number; y: number }; yIntercept: number; roots: number[] }
  | {
      /** Two straight pieces meeting at a corner, like y = |x − 2|: a V when the slopes have opposite signs. */
      kind: "vee";
      vertex: { x: number; y: number };
      leftSlope: number;
      rightSlope: number;
      opening: "upward" | "downward";
      yIntercept: number;
      roots: number[];
    }
  | { kind: "curve"; yIntercept: number | null; roots: number[]; gaps: boolean }
  | { kind: "undefined" };

const SAMPLES = 401;

function close(a: number, b: number): boolean {
  return Math.abs(a - b) <= 1e-7 * (1 + Math.abs(a) + Math.abs(b));
}

function sampleXs(viewport: Viewport): number[] {
  const xs: number[] = [];
  for (let i = 0; i < SAMPLES; i++) xs.push(viewport.xMin + ((viewport.xMax - viewport.xMin) * i) / (SAMPLES - 1));
  return [...xs, -1, 0, 1];
}

/** Fits y = a·x² + b·x + c through x = -1, 0, 1 and checks it holds everywhere sampled. */
function fitPolynomial(f: (x: number) => number, xs: number[]) {
  const [ym, y0, yp] = [f(-1), f(0), f(1)];
  if (![ym, y0, yp].every(Number.isFinite)) return null;
  const a = (yp + ym - 2 * y0) / 2;
  const b = (yp - ym) / 2;
  const c = y0;
  const fits = xs.every((x) => {
    const y = f(x);
    return Number.isFinite(y) && close(y, a * x * x + b * x + c);
  });
  return fits ? { a: close(a, 0) ? 0 : a, b: close(b, 0) ? 0 : b, c } : null;
}

/** Where f crosses zero inside the view, found by sign changes and bisection. */
export function findRoots(f: (x: number) => number, viewport: Viewport, limit = 5): number[] {
  const roots: number[] = [];
  const step = (viewport.xMax - viewport.xMin) / (SAMPLES - 1);
  let prevX = viewport.xMin;
  let prevY = f(prevX);
  const add = (r: number) => {
    if (!roots.some((existing) => Math.abs(existing - r) < step / 2)) roots.push(r);
  };
  if (prevY === 0) add(prevX);
  for (let i = 1; i < SAMPLES && roots.length < limit; i++) {
    const x = viewport.xMin + step * i;
    const y = f(x);
    if (y === 0) add(x);
    else if (Number.isFinite(prevY) && Number.isFinite(y) && prevY * y < 0) {
      let lo = prevX;
      let hi = x;
      for (let k = 0; k < 50; k++) {
        const mid = (lo + hi) / 2;
        const fm = f(mid);
        if (!Number.isFinite(fm)) break;
        if (Math.sign(fm) === Math.sign(f(lo))) lo = mid;
        else hi = mid;
      }
      const r = (lo + hi) / 2;
      // A sign change across a jump (like 1/x at 0) isn't a crossing.
      if (Math.abs(f(r)) < 1e-6 * (1 + Math.abs(prevY) + Math.abs(y))) add(r);
    }
    prevX = x;
    prevY = y;
  }
  return roots.sort((p, q) => p - q);
}

/** Where a·t² + b·t + c = 0, smallest first (a ≠ 0). */
function quadraticRoots(a: number, b: number, c: number): number[] {
  const h = -b / (2 * a);
  const disc = b * b - 4 * a * c;
  if (close(disc, 0) || Math.abs(disc) <= 1e-12 * (b * b + Math.abs(4 * a * c))) return [h];
  if (disc < 0) return [];
  const s = Math.sqrt(disc);
  return [(-b - s) / (2 * a), (-b + s) / (2 * a)].sort((p, q) => p - q);
}

/** The parabola y = a·x² + b·x + c (a ≠ 0). */
function parabolaShape(a: number, b: number, c: number): FunctionShape {
  const h = -b / (2 * a);
  return {
    kind: "parabola",
    a,
    vertex: { x: h, y: a * h * h + b * h + c },
    yIntercept: c,
    roots: quadraticRoots(a, b, c),
  };
}

/**
 * Fits two straight pieces meeting at a corner inside the view (a·|x − h| + k, or any bend like it): the
 * lines through the first two and the last two samples, which must meet inside the view, and the curve must
 * be their larger (opening upward) or smaller (opening downward) everywhere sampled.
 */
function fitVee(
  f: (x: number) => number,
  xs: number[],
  viewport: Viewport,
): Extract<FunctionShape, { kind: "vee" }> | null {
  const sorted = [...new Set(xs)].sort((p, q) => p - q);
  const n = sorted.length;
  if (n < 4) return null;
  const ys = sorted.map(f);
  if (!ys.every(Number.isFinite)) return null;
  const leftSlope = (ys[1]! - ys[0]!) / (sorted[1]! - sorted[0]!);
  const rightSlope = (ys[n - 1]! - ys[n - 2]!) / (sorted[n - 1]! - sorted[n - 2]!);
  if (close(leftSlope, rightSlope)) return null;
  const left = (x: number) => ys[0]! + leftSlope * (x - sorted[0]!);
  const right = (x: number) => ys[n - 1]! + rightSlope * (x - sorted[n - 1]!);
  const h = (ys[n - 1]! - ys[0]! - rightSlope * sorted[n - 1]! + leftSlope * sorted[0]!) / (leftSlope - rightSlope);
  if (!(h > viewport.xMin && h < viewport.xMax)) return null;
  const upward = leftSlope < rightSlope;
  const fits = sorted.every((x, i) =>
    close(ys[i]!, upward ? Math.max(left(x), right(x)) : Math.min(left(x), right(x))),
  );
  if (!fits) return null;
  const k = left(h);
  const roots: number[] = [];
  if (Math.abs(k) <= 1e-9 * (1 + Math.abs(h))) roots.push(h);
  else {
    const reach = (slope: number, side: 1 | -1) => {
      const r = h - k / slope;
      if (slope !== 0 && Math.sign(r - h) === side) roots.push(r);
    };
    reach(leftSlope, -1);
    reach(rightSlope, 1);
  }
  return {
    kind: "vee",
    vertex: { x: h, y: k },
    leftSlope,
    rightSlope,
    opening: upward ? "upward" : "downward",
    yIntercept: f(0),
    roots: roots.sort((p, q) => p - q),
  };
}

export function analyzeFunction(f: (x: number) => number, viewport: Viewport): FunctionShape {
  const xs = sampleXs(viewport);
  const ys = xs.map(f);
  if (!ys.some(Number.isFinite)) return { kind: "undefined" };

  const poly = fitPolynomial(f, xs);
  if (poly && poly.a === 0) return { kind: "line", slope: poly.b, intercept: poly.c };
  if (poly) return parabolaShape(poly.a, poly.b, poly.c);
  const vee = fitVee(f, xs, viewport);
  if (vee) return vee;

  const y0 = f(0);
  return {
    kind: "curve",
    yIntercept: Number.isFinite(y0) ? y0 : null,
    roots: findRoots(f, viewport),
    gaps: ys.some((y) => !Number.isFinite(y)),
  };
}

function xList(roots: number[], name = "x"): string {
  return listPhrase(roots.map((r) => `${name} = ${formatNumber(r)}`));
}

/** e.g. "Line, slope 2, y-intercept 1, passes through (0, 1) and (1, 3)". */
export function describeShape(shape: FunctionShape): string {
  switch (shape.kind) {
    case "undefined":
      return "not defined anywhere in view";
    case "line": {
      const { slope, intercept } = shape;
      if (slope === 0) return `Horizontal line at y = ${formatNumber(intercept)}`;
      return `Line, slope ${formatNumber(slope)}, y-intercept ${formatNumber(intercept)}, passes through ${formatPair(0, intercept)} and ${formatPair(1, slope + intercept)}`;
    }
    case "parabola": {
      const crossing =
        shape.roots.length === 0
          ? "doesn't cross the x-axis"
          : shape.roots.length === 1
            ? `touches the x-axis at ${xList(shape.roots)}`
            : `crosses the x-axis at ${xList(shape.roots)}`;
      return `Parabola opening ${shape.a > 0 ? "upward" : "downward"}, vertex ${formatPair(shape.vertex.x, shape.vertex.y)}, y-intercept ${formatNumber(shape.yIntercept)}, ${crossing}`;
    }
    case "vee": {
      const opposite = shape.leftSlope * shape.rightSlope < 0;
      const crossing =
        shape.roots.length === 0
          ? "doesn't cross the x-axis"
          : Math.abs(shape.vertex.y) < 1e-9 * (1 + Math.abs(shape.vertex.x))
            ? `touches the x-axis at ${xList(shape.roots)}`
            : `crosses the x-axis at ${xList(shape.roots)}`;
      return `${opposite ? `V-shape opening ${shape.opening}` : `Two straight pieces meeting at a corner, opening ${shape.opening}`}, vertex ${formatPair(shape.vertex.x, shape.vertex.y)}, slope ${formatNumber(shape.leftSlope)} to the left and ${formatNumber(shape.rightSlope)} to the right, y-intercept ${formatNumber(shape.yIntercept)}, ${crossing}`;
    }
    case "curve": {
      const parts = ["Curve"];
      parts.push(shape.yIntercept === null ? "not defined at x = 0" : `y-intercept ${formatNumber(shape.yIntercept)}`);
      parts.push(
        shape.roots.length ? `crosses the x-axis at ${xList(shape.roots)}` : "doesn't cross the x-axis in view",
      );
      if (shape.gaps) parts.push("not defined everywhere in view");
      return parts.join(", ");
    }
  }
}

/** The view with x and y swapped, to look at x = g(y) the way y = f(x) is looked at. */
export function transposed(v: Viewport): Viewport {
  return { xMin: v.yMin, xMax: v.yMax, yMin: v.xMin, yMax: v.xMax };
}

/**
 * Describes x = g(y), given the shape of g as a function of y: its "slope" is
 * how far x moves for each step up, its "y-intercept" is where it crosses the
 * x-axis, and its roots are where it crosses the y-axis.
 */
export function describeSideways(shape: FunctionShape): string {
  switch (shape.kind) {
    case "undefined":
      return "not defined anywhere in view";
    case "line": {
      const { slope, intercept } = shape;
      if (slope === 0) return `Vertical line at x = ${formatNumber(intercept)}`;
      return describeShape({ kind: "line", slope: 1 / slope, intercept: -intercept / slope });
    }
    case "parabola": {
      const crossing =
        shape.roots.length === 0
          ? "doesn't cross the y-axis"
          : shape.roots.length === 1
            ? `touches the y-axis at ${xList(shape.roots, "y")}`
            : `crosses the y-axis at ${xList(shape.roots, "y")}`;
      return `Parabola opening to the ${shape.a > 0 ? "right" : "left"}, vertex ${formatPair(shape.vertex.y, shape.vertex.x)}, x-intercept ${formatNumber(shape.yIntercept)}, ${crossing}`;
    }
    case "vee": {
      const opposite = shape.leftSlope * shape.rightSlope < 0;
      const direction = shape.opening === "upward" ? "right" : "left";
      const crossing =
        shape.roots.length === 0
          ? "doesn't cross the y-axis"
          : Math.abs(shape.vertex.y) < 1e-9 * (1 + Math.abs(shape.vertex.x))
            ? `touches the y-axis at ${xList(shape.roots, "y")}`
            : `crosses the y-axis at ${xList(shape.roots, "y")}`;
      return `${opposite ? "Sideways V-shape" : "Two straight pieces meeting at a corner"} opening to the ${direction}, vertex ${formatPair(shape.vertex.y, shape.vertex.x)}, x-intercept ${formatNumber(shape.yIntercept)}, ${crossing}`;
    }
    case "curve": {
      const parts = ["Curve"];
      parts.push(shape.yIntercept === null ? "not defined at y = 0" : `x-intercept ${formatNumber(shape.yIntercept)}`);
      parts.push(
        shape.roots.length ? `crosses the y-axis at ${xList(shape.roots, "y")}` : "doesn't cross the y-axis in view",
      );
      if (shape.gaps) parts.push("not defined everywhere in view");
      return parts.join(", ");
    }
  }
}

const NEVER = "has no points: it's never true";

/** The lines p·x + q·y = u, one for each u, described together. */
function describeParallelLines(p: number, q: number, us: number[]): string {
  if (us.length === 0) return NEVER;
  const sorted = (values: number[]) => [...values].sort((m, n) => m - n);
  if (q === 0) {
    const xs = sorted(us.map((u) => u / p));
    return xs.length === 1 ? `Vertical line at x = ${formatNumber(xs[0]!)}` : `Two vertical lines, at ${xList(xs)}`;
  }
  if (p === 0) {
    const ys = sorted(us.map((u) => u / q));
    return ys.length === 1
      ? `Horizontal line at y = ${formatNumber(ys[0]!)}`
      : `Two horizontal lines, at ${xList(ys, "y")}`;
  }
  const slope = -p / q;
  const intercepts = sorted(us.map((u) => u / q));
  if (intercepts.length === 1) return describeShape({ kind: "line", slope, intercept: intercepts[0]! });
  return `Two parallel lines, slope ${formatNumber(slope)}, y-intercepts ${listPhrase(intercepts.map(formatNumber))}`;
}

/** A conic in words: a circle, ellipse, hyperbola or parabola, or the lines or point it comes down to. */
export function describeConic({ a, b, c, d, e, f }: Conic): string {
  if (a === 0 && b === 0 && c === 0) {
    if (d === 0 && e === 0) return f === 0 ? "true everywhere: every point is on it" : NEVER;
    return describeParallelLines(d, e, [-f]);
  }
  const size = Math.max(Math.abs(a), Math.abs(b), Math.abs(c));
  const disc = b * b - 4 * a * c;

  if (Math.abs(disc) <= 1e-9 * size * size) {
    // a·x² + b·xy + c·y² is s·(p·x + q·y)².
    const s = Math.sign(a) || Math.sign(c);
    const p = Math.sqrt(Math.abs(a));
    const q = p > 0 ? b / (2 * s * p) : Math.sqrt(Math.abs(c));
    const norm = p * p + q * q;
    if (Math.abs(d * q - e * p) <= 1e-9 * (Math.abs(d) + Math.abs(e) + 1) * Math.sqrt(norm)) {
      // Only p·x + q·y matters: with it as u, s·u² + λ·u + f = 0 gives one or two parallel lines.
      const lambda = (d * p + e * q) / norm;
      return describeParallelLines(p, q, quadraticRoots(s, lambda, f));
    }
    if (b === 0 && c === 0) return describeShape(parabolaShape(-a / e, -d / e, -f / e));
    if (b === 0 && a === 0) return describeSideways(parabolaShape(-c / d, -e / d, -f / d));
    return "Tilted parabola";
  }

  // Centered at (h, k), the equation is a·X² + b·XY + c·Y² = −level.
  const h = (b * e - 2 * c * d) / (4 * a * c - b * b);
  const k = (b * d - 2 * a * e) / (4 * a * c - b * b);
  const level = (d * h + e * k) / 2 + f;
  const center = formatPair(h, k);
  const flat = Math.abs(level) <= 1e-9 * (Math.abs(d * h) + Math.abs(e * k) + Math.abs(f) + 1);

  if (disc < 0) {
    if (flat) return `only the point ${center}`;
    if (-level / a < 0) return NEVER;
    if (b === 0) {
      const rx = Math.sqrt(-level / a);
      const ry = Math.sqrt(-level / c);
      if (close(a, c)) return `Circle, center ${center}, radius ${formatNumber(rx)}`;
      return `Ellipse, center ${center}, width ${formatNumber(2 * rx)}, height ${formatNumber(2 * ry)}`;
    }
    const spread = Math.hypot((a - c) / 2, b / 2);
    const [weak, strong] = [(a + c) / 2 - spread, (a + c) / 2 + spread].sort((m, n) => Math.abs(m) - Math.abs(n));
    const longest = 2 * Math.sqrt(-level / weak!);
    const narrowest = 2 * Math.sqrt(-level / strong!);
    return `Tilted ellipse, center ${center}, ${formatNumber(longest)} across at its longest and ${formatNumber(narrowest)} at its narrowest`;
  }

  if (flat) return `Two lines crossing at ${center}`;
  if (b === 0) {
    if (-level / a > 0) {
      const r = Math.sqrt(-level / a);
      return `Hyperbola opening left and right, center ${center}, vertices ${formatPair(h - r, k)} and ${formatPair(h + r, k)}`;
    }
    const r = Math.sqrt(-level / c);
    return `Hyperbola opening up and down, center ${center}, vertices ${formatPair(h, k - r)} and ${formatPair(h, k + r)}`;
  }
  if (a === 0 && c === 0) {
    const corners = -level / b > 0 ? "top right and bottom left" : "top left and bottom right";
    return `Hyperbola, center ${center}, in the ${corners} around its center`;
  }
  return `Tilted hyperbola, center ${center}`;
}

/** Any other equation in x and y: a conic if it is one, otherwise where its curve crosses the axes. */
export function describeImplicit(level: Level, viewport: Viewport): string {
  const conic = fitConic(level, viewport);
  if (conic) return describeConic(conic);
  if (traceImplicit(level, viewport, 80, 80).pieces === 0) return "Curve, none of it in view";
  const xRoots = findRoots((x) => level(x, 0), viewport);
  const yRoots = findRoots((y) => level(0, y), transposed(viewport));
  return [
    "Curve",
    xRoots.length ? `crosses the x-axis at ${xList(xRoots)}` : "doesn't cross the x-axis in view",
    yRoots.length ? `crosses the y-axis at ${xList(yRoots, "y")}` : "doesn't cross the y-axis in view",
  ].join(", ");
}

export function parameterValues(parameters: readonly GraphParameter[]): ParameterValues {
  return Object.fromEntries(parameters.map((p) => [p.name, p.value]));
}

/** How a function is named out loud: its spoken form, e.g. "y equals 2 x plus 1". */
export function functionName(fn: GraphFunction): string {
  return speakLatex(fn.latex) || "an empty function";
}

type Readable = Extract<ParsedFunction, { ok: true }>;

/** The equation's curve in words (for an inequality, its boundary's). */
function describeCurve(parsed: Readable, values: ParameterValues, viewport: Viewport): string {
  switch (parsed.kind) {
    case "y":
      return describeShape(analyzeFunction((x) => parsed.evaluate(x, values), viewport));
    case "x":
      return describeSideways(analyzeFunction((y) => parsed.evaluate(y, values), transposed(viewport)));
    case "implicit":
      return describeImplicit(parsed.level(values), viewport);
  }
}

/**
 * Which side of its boundary an inequality shades: above or below a curve
 * solved for y, right or left of one solved for x, inside or outside a circle
 * or ellipse, between or beyond a hyperbola's branches, and otherwise the side
 * a test point like (0, 0) is on.
 */
function shadedSide(parsed: Readable, inequality: Inequality, values: ParameterValues, viewport: Viewport): string {
  const level = parsed.level(values);
  const inside = (x: number, y: number) => holds(inequality, level(x, y));
  const nudge = 1e-3 * Math.max(viewport.xMax - viewport.xMin, viewport.yMax - viewport.yMin);
  if (parsed.kind !== "implicit") {
    const range = parsed.kind === "y" ? [viewport.xMin, viewport.xMax] : [viewport.yMin, viewport.yMax];
    const tries = [
      0,
      (range[0]! + range[1]!) / 2,
      ...Array.from({ length: 9 }, (_, i) => range[0]! + ((i + 0.5) / 9) * (range[1]! - range[0]!)),
    ];
    for (const at of tries) {
      const edge = parsed.evaluate(at, values);
      if (!Number.isFinite(edge)) continue;
      if (parsed.kind === "y")
        return inside(at, edge + nudge) ? "Shaded above the boundary" : "Shaded below the boundary";
      return inside(edge + nudge, at) ? "Shaded to the right of the boundary" : "Shaded to the left of the boundary";
    }
  }
  const conic = fitConic(level, viewport);
  if (conic) {
    const { a, b, c, d, e } = conic;
    const det = 4 * a * c - b * b;
    if (Math.abs(det) > 1e-9 * Math.max(a * a, b * b, c * c)) {
      const h = (b * e - 2 * c * d) / det;
      const k = (b * d - 2 * a * e) / det;
      if (Math.abs(level(h, k)) > 1e-9 * (1 + Math.abs(level(h + 1, k)))) {
        const atCenter = inside(h, k);
        if (det > 0) return atCenter ? "Shaded inside the boundary" : "Shaded outside the boundary";
        return atCenter
          ? "Shaded between the two branches of the boundary"
          : "Shaded beyond each branch of the boundary";
      }
    }
  }
  const test = [
    [0, 0],
    [1, 1],
    [-1, 2],
  ].find(([x, y]) => distanceToCurve(level, x!, y!) > nudge) ?? [0, 0];
  const point = formatPair(test[0]!, test[1]!);
  return inside(test[0]!, test[1]!)
    ? `Shaded on the side of the boundary with ${point}`
    : `Shaded on the side of the boundary away from ${point}`;
}

/**
 * Where ≠ shades: every point but the boundary, said by what the boundary is (above and below a curve solved
 * for y, either side of one solved for x, inside and outside a circle or ellipse, otherwise everywhere else).
 */
function bothSides(parsed: Readable, values: ParameterValues, viewport: Viewport): string {
  if (parsed.kind === "y") return "Shaded above and below the boundary";
  if (parsed.kind === "x") return "Shaded to the left and right of the boundary";
  const conic = fitConic(parsed.level(values), viewport);
  if (conic && 4 * conic.a * conic.c - conic.b * conic.b > 1e-9 * Math.max(conic.a ** 2, conic.b ** 2, conic.c ** 2)) {
    return "Shaded inside and outside the boundary";
  }
  return "Shaded everywhere except on the boundary";
}

/** The graph's parts that decide how it's drawn and described. Without `functions` and `display`, it's a coordinate plane. */
type Described = Pick<Graph, "parameters" | "viewport"> & Partial<Pick<Graph, "functions" | "display">>;

const isNumberLine = (graph: Described) => showsNumberLine(graph.display, graph.functions ?? []);

/**
 * What's wrong with a function on this graph, or "" if it can be drawn. On the
 * coordinate plane, an inequality in one variable that only a number line can
 * show (1 < x < 3, x ≠ 0) says so.
 */
export function functionProblem(latex: string, graph: Described): string {
  if (isNumberLine(graph)) {
    const parsed = parseNumberLine(latex);
    return parsed.ok ? "" : parsed.error;
  }
  const parsed = parseShape(latex);
  if (parsed.ok) return "";
  const line = parseNumberLine(latex);
  if (line.ok && line.inequality) {
    return `This is about one number, ${line.variable}: put it on a number line instead (the Number line tool).`;
  }
  return parsed.error;
}

/** One function on a number line in words: what it means, and its dots and shading. */
function describeOnNumberLine(fn: GraphFunction, graph: Described): string {
  const parsed = parseNumberLine(fn.latex);
  if (!parsed.ok) return `can't be shown: ${parsed.error}`;
  const view = { min: graph.viewport.xMin, max: graph.viewport.xMax };
  return describeSolution(solveNumberLine(parsed, parameterValues(graph.parameters), view), parsed.variable, view);
}

/** The shading's pattern, said, for what the region is: the same pattern GraphView paints. */
const PATTERN_WORDS = { and: "cross-hatching", or: "horizontal lines" } as const;

/** A piecewise function in words: each piece with where it holds, where its ends are (open or closed), then its overall shape. */
function describePiecewise(parsed: Readable, curve: string, values: ParameterValues, viewport: Viewport): string {
  const pieces = parsed.piecewise?.pieces ?? [];
  const parts: string[] = [];
  parts.push(pieces.length ? `Piecewise function in ${pieces.length} pieces` : "Piecewise function");
  pieces.forEach((piece, i) => {
    const where = piece.condition === "otherwise" ? "everywhere else" : `when ${speakLatex(piece.condition)}`;
    parts.push(`Piece ${i + 1}: ${parsed.kind === "x" ? "x" : "y"} is ${speakLatex(piece.expression)}, ${where}`);
  });
  const ends = piecewiseEnds(parsed, values, viewport);
  if (ends.length) {
    parts.push(
      ends
        .map(
          (end) =>
            `${end.open ? "Open circle (not included)" : "Closed circle (included)"} at ${formatPair(end.x, end.y)}`,
        )
        .join(". "),
    );
  } else parts.push("The pieces join with no jumps in view");
  parts.push(`Overall: ${curve}`);
  return parts.join(". ");
}

/** One equation or inequality in words: its curve, and for an inequality its shading and edge. */
function describeReadable(parsed: Readable, dash: boolean | undefined, values: ParameterValues, viewport: Viewport) {
  const curve = describeCurve(parsed, values, viewport);
  // A function drawn dashed on purpose says so (an inequality's own edge is described below).
  if (!parsed.inequality && parsed.piecewise) return describePiecewise(parsed, curve, values, viewport);
  if (!parsed.inequality) {
    const holes = piecewiseEnds(parsed, values, viewport);
    const where = holes.map((h) => `Hole, an open circle, at ${formatPair(h.x, h.y)}`).join(". ");
    return `${dash ? `${curve}, drawn dashed` : curve}${where ? `. ${where}` : ""}`;
  }
  // ≠ holds on both sides of its boundary and never on it: told by its hatching and its dashes as well as its color.
  if (parsed.inequality.sign === 0) {
    return `${bothSides(parsed, values, viewport)}, with hatching. The boundary itself is dashed: not included. Boundary: ${curve}`;
  }
  const edge = parsed.inequality.strict ? "dashed: not included" : "solid: included";
  return `${shadedSide(parsed, parsed.inequality, values, viewport)}, which is ${edge}. Boundary: ${curve}`;
}

const SIDE_PAIRS: readonly (readonly [string, string])[] = [
  ["above", "below"],
  ["to the right of", "to the left of"],
];

/** A compound function (inequalities joined by and, or or) in words: where it's shaded, its pattern, and each part. */
function describeCompound(shape: Extract<Shape, { ok: true }>, values: ParameterValues, viewport: Viewport): string {
  const sides = shape.parts.map((part) =>
    part.inequality && part.inequality.sign !== 0 ? shadedSide(part, part.inequality, values, viewport) : "",
  );
  const both = SIDE_PAIRS.some(([a, b]) => sides.some((t) => t.includes(a)) && sides.some((t) => t.includes(b)));
  const and = shape.mode === "and";
  const where = and
    ? both
      ? "Shaded between the boundaries"
      : "Shaded where all of them hold"
    : both
      ? "Shaded beyond the boundaries, on the far side of each"
      : "Shaded where any of them holds";
  const pattern = PATTERN_WORDS[shape.mode as "and" | "or"];
  const ordinal = ["First", "Second", "Third", "Fourth", "Fifth"];
  const parts = shape.parts.map((part, i) => {
    const name = shape.parts.length > 1 && i < ordinal.length ? `${ordinal[i]} part` : `Part ${i + 1}`;
    return `${name}: ${describeReadable(part, false, values, viewport)}`;
  });
  return `${where}, with ${pattern}. ${parts.join(". ")}`;
}

export function describeFunction(fn: GraphFunction, graph: Described): string {
  if (isNumberLine(graph)) return describeOnNumberLine(fn, graph);
  const shape = parseShape(fn.latex);
  if (!shape.ok) return `can't be graphed: ${functionProblem(fn.latex, graph)}`;
  const values = parameterValues(graph.parameters);
  if (shape.mode !== "single") return describeCompound(shape, values, graph.viewport);
  return describeReadable(shape.parts[0]!, fn.dash, values, graph.viewport);
}

/** Whether a point is in an inequality's shaded region (false for an equation). */
export function inRegion(latex: string, point: { x: number; y: number }, values: ParameterValues): boolean {
  const shape = parseShape(latex);
  return shape.ok && shapeHolds(shape, values)(point.x, point.y);
}

/** Whether a point lies on a graphed equation (or an inequality's boundary), give or take a little rounding. */
export function passesThrough(latex: string, point: { x: number; y: number }, values: ParameterValues): boolean {
  const shape = parseShape(latex);
  return shape.ok && shape.parts.some((part) => onCurve(part, point, values));
}

function onCurve(parsed: Readable, point: { x: number; y: number }, values: ParameterValues): boolean {
  const near = (actual: number, wanted: number) =>
    Number.isFinite(actual) && Math.abs(actual - wanted) < 1e-6 * (1 + Math.abs(actual)) + 0.005;
  if (parsed.kind === "y") return near(parsed.evaluate(point.x, values), point.y);
  if (parsed.kind === "x") return near(parsed.evaluate(point.y, values), point.x);
  const distance = distanceToCurve(parsed.level(values), point.x, point.y);
  return distance < 1e-6 * (1 + Math.abs(point.x) + Math.abs(point.y)) + 0.005;
}

/** The whole graph in words, for the outline, the details panel and read-aloud. */
export function describeGraph(
  graph: Pick<Graph, "functions" | "plotPoints" | "parameters" | "viewport"> &
    Partial<Pick<Graph, "display" | "plotLines" | "shadedRegions" | "numberLinePieces">>,
): string {
  const v = graph.viewport;
  if (isNumberLine(graph)) {
    const parts = [
      `${graph.functions.length > 1 ? `${graph.functions.length} number lines` : "Number line"} from ${formatNumber(v.xMin)} to ${formatNumber(v.xMax)}`,
    ];
    const placed = numberLinePiecesOf(graph);
    if (graph.functions.length === 0 && placed.length === 0) parts.push("No inequalities yet");
    for (const fn of graph.functions) parts.push(`${functionName(fn)}: ${describeFunction(fn, graph)}`);
    if (graph.parameters.length) {
      parts.push(`Sliders: ${listPhrase(graph.parameters.map((p) => `${p.name} is ${formatNumber(p.value)}`))}`);
    }
    const names = pieceNames(graph);
    for (const piece of placed) parts.push(describeNumberLinePiece(piece, names.get(piece.id) ?? "A piece"));
    return parts.join(". ");
  }
  const parts = [
    `Graph showing x from ${formatNumber(v.xMin)} to ${formatNumber(v.xMax)} and y from ${formatNumber(v.yMin)} to ${formatNumber(v.yMax)}`,
  ];
  if (graph.functions.length === 0) parts.push("No functions yet");
  for (const fn of graph.functions) parts.push(`${functionName(fn)}: ${describeFunction(fn, graph)}`);
  if (graph.parameters.length) {
    parts.push(`Sliders: ${listPhrase(graph.parameters.map((p) => `${p.name} is ${formatNumber(p.value)}`))}`);
  }
  const values = parameterValues(graph.parameters);
  for (const point of graph.plotPoints) {
    const on = graph.functions.filter((fn) => passesThrough(fn.latex, point, values));
    const inside = graph.functions.filter((fn) => !on.includes(fn) && inRegion(fn.latex, point, values));
    const onName = (fn: GraphFunction) => {
      const shape = parseShape(fn.latex);
      return shape.ok && shape.parts.some((part) => part.inequality)
        ? `the boundary of ${functionName(fn)}`
        : functionName(fn);
    };
    const onText = on.length ? `, on ${listPhrase(on.map(onName))}` : "";
    const inText = inside.length ? `, in the shaded region of ${listPhrase(inside.map(functionName))}` : "";
    // A point placed by dragging had its look chosen; older points just say where they are.
    const lookText = point.open === undefined ? "" : `, ${pointLook(point)}`;
    parts.push(`Point ${point.name} at ${formatPair(point.x, point.y)}${lookText}${onText}${inText}`);
  }
  const names = pieceNames(graph);
  for (const line of linesOf(graph)) parts.push(describeLine(line, names.get(line.id) ?? "A line"));
  for (const region of regionsOf(graph)) parts.push(describeRegion(region, names.get(region.id) ?? "A region", graph));
  return parts.join(". ");
}

export const DEFAULT_PARAMETER: Omit<GraphParameter, "name"> = { value: 1, min: -10, max: 10, step: 0.1 };

/**
 * The sliders a set of functions needs: one per letter other than x and y (other
 * than a number line's own letter, like n in n ≥ 5). Keeps the
 * values of sliders that are still used, adds new ones, drops unused ones.
 */
export function parametersFor(
  functions: readonly GraphFunction[],
  existing: readonly GraphParameter[],
): GraphParameter[] {
  const names = new Set<string>();
  for (const fn of functions) {
    // As read for the plane, or for a number line (1 < x < b only reads as one).
    const parsed = parseShape(fn.latex);
    const line = parsed.ok ? null : parseNumberLine(fn.latex);
    if (parsed.ok) parsed.parameters.forEach((p) => names.add(p));
    else if (line?.ok) line.parameters.forEach((p) => names.add(p));
  }
  return [...names].sort().map((name) => existing.find((p) => p.name === name) ?? { name, ...DEFAULT_PARAMETER });
}

/** The next unused point name: A, B, … Z, then A1, B1, … */
export function nextPointName(taken: readonly string[]): string {
  for (let round = 0; ; round++) {
    for (let i = 0; i < 26; i++) {
      const name = String.fromCharCode(65 + i) + (round ? String(round) : "");
      if (!taken.includes(name)) return name;
    }
  }
}
