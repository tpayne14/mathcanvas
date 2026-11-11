/**
 * Plain-language analysis of graphs (SPEC item 8): what each function looks
 * like, where it crosses the axes, and where the student's points sit.
 * Works numerically, so it handles any function the Compute Engine can evaluate.
 */
import type { Graph, GraphFunction, GraphParameter, Viewport } from "../doc/types";
import { formatNumber, formatPair, listPhrase } from "./format";
import { parseFunction, type ParameterValues } from "./functions";
import { speakLatex } from "./speech";

export type FunctionShape =
  | { kind: "line"; slope: number; intercept: number }
  | { kind: "parabola"; a: number; vertex: { x: number; y: number }; yIntercept: number; roots: number[] }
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
function findRoots(f: (x: number) => number, viewport: Viewport, limit = 5): number[] {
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

export function analyzeFunction(f: (x: number) => number, viewport: Viewport): FunctionShape {
  const xs = sampleXs(viewport);
  const ys = xs.map(f);
  if (!ys.some(Number.isFinite)) return { kind: "undefined" };

  const poly = fitPolynomial(f, xs);
  if (poly && poly.a === 0) return { kind: "line", slope: poly.b, intercept: poly.c };
  if (poly) {
    const { a, b, c } = poly;
    const h = -b / (2 * a);
    const vertex = { x: h, y: a * h * h + b * h + c };
    const disc = b * b - 4 * a * c;
    let roots: number[] = [];
    if (close(disc, 0)) roots = [h];
    else if (disc > 0) {
      const s = Math.sqrt(disc);
      roots = [(-b - s) / (2 * a), (-b + s) / (2 * a)].sort((p, q) => p - q);
    }
    return { kind: "parabola", a, vertex, yIntercept: c, roots };
  }

  const y0 = f(0);
  return {
    kind: "curve",
    yIntercept: Number.isFinite(y0) ? y0 : null,
    roots: findRoots(f, viewport),
    gaps: ys.some((y) => !Number.isFinite(y)),
  };
}

function xList(roots: number[]): string {
  return listPhrase(roots.map((r) => `x = ${formatNumber(r)}`));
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

export function parameterValues(parameters: readonly GraphParameter[]): ParameterValues {
  return Object.fromEntries(parameters.map((p) => [p.name, p.value]));
}

/** How a function is named out loud: its spoken form, e.g. "y equals 2 x plus 1". */
export function functionName(fn: GraphFunction): string {
  return speakLatex(fn.latex) || "an empty function";
}

export function describeFunction(fn: GraphFunction, graph: Pick<Graph, "parameters" | "viewport">): string {
  const parsed = parseFunction(fn.latex);
  if (!parsed.ok) return `can't be graphed: ${parsed.error}`;
  const values = parameterValues(graph.parameters);
  return describeShape(analyzeFunction((x) => parsed.evaluate(x, values), graph.viewport));
}

/** The whole graph in words, for the outline, the details panel and read-aloud. */
export function describeGraph(graph: Pick<Graph, "functions" | "plotPoints" | "parameters" | "viewport">): string {
  const v = graph.viewport;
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
    const on = graph.functions.filter((fn) => {
      const parsed = parseFunction(fn.latex);
      if (!parsed.ok) return false;
      const y = parsed.evaluate(point.x, values);
      return Number.isFinite(y) && Math.abs(y - point.y) < 1e-6 * (1 + Math.abs(y)) + 0.005;
    });
    const onText = on.length ? `, on ${listPhrase(on.map(functionName))}` : "";
    parts.push(`Point ${point.name} at ${formatPair(point.x, point.y)}${onText}`);
  }
  return parts.join(". ");
}

export const DEFAULT_PARAMETER: Omit<GraphParameter, "name"> = { value: 1, min: -10, max: 10, step: 0.1 };

/**
 * The sliders a set of functions needs: one per letter other than x. Keeps the
 * values of sliders that are still used, adds new ones, drops unused ones.
 */
export function parametersFor(
  functions: readonly GraphFunction[],
  existing: readonly GraphParameter[],
): GraphParameter[] {
  const names = new Set<string>();
  for (const fn of functions) {
    const parsed = parseFunction(fn.latex);
    if (parsed.ok) parsed.parameters.forEach((p) => names.add(p));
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
