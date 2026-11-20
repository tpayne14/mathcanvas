/**
 * Points, lines, segments and shading placed on a graph by dragging (or typed in
 * the details panel), and dots, segments and rays placed on a number line: where
 * they snap, how they're drawn, and how they're described in words.
 *
 * A placed line is its own thing, not one of the graph's typed functions: it's
 * kept as its two points, and its equation is worked out from them only to
 * describe it.
 */
import { colorName } from "../doc/palette";
import type { Graph, GraphLine, GraphPoint, GraphRegion, NumberLinePiece, Point, Viewport } from "../doc/types";
import { formatNumber, formatPair, listPhrase } from "./format";
import { speakLatex } from "./speech";

export type PlanePieces = Pick<Graph, "plotPoints" | "plotLines" | "shadedRegions">;

export const linesOf = (g: Pick<Graph, "plotLines">): readonly GraphLine[] => g.plotLines ?? [];
export const regionsOf = (g: Pick<Graph, "shadedRegions">): readonly GraphRegion[] => g.shadedRegions ?? [];
export const numberLinePiecesOf = (g: Pick<Graph, "numberLinePieces">): readonly NumberLinePiece[] =>
  g.numberLinePieces ?? [];

/** How many things on the graph have a color of their own: the next one placed takes the next color. */
export function coloredCount(
  g: Pick<Graph, "functions" | "plotPoints" | "plotLines" | "shadedRegions" | "numberLinePieces">,
) {
  return (
    g.functions.length +
    g.plotPoints.filter((p) => p.color).length +
    linesOf(g).length +
    regionsOf(g).length +
    numberLinePiecesOf(g).length
  );
}

// ---------------------------------------------------------------- snapping

/**
 * How far apart the gridlines a piece snaps to are, along x and y (graph
 * units): the ones the graph shows (whole numbers on a new graph, closer when
 * it's zoomed in, further apart when it's zoomed out).
 */
export interface Grid {
  readonly x: number;
  readonly y: number;
}

/** Gridlines at every whole number. */
export const WHOLE: Grid = { x: 1, y: 1 };

/**
 * The nearest gridline `step` apart, kept to the gridlines the view shows (so
 * a piece dropped by the edge stays on the graph). A view too small to show
 * one just rounds.
 */
export function snapToStep(value: number, min: number, max: number, step = 1): number {
  const low = Math.ceil(min / step - 1e-9);
  const high = Math.floor(max / step + 1e-9);
  const nearest = Math.round(value / step);
  return tidy((low <= high ? Math.min(high, Math.max(low, nearest)) : nearest) * step);
}

/** The nearest whole number, kept to the whole numbers the view shows. */
export function snapWhole(value: number, min: number, max: number): number {
  return snapToStep(value, min, max, 1);
}

export function snapPoint(p: Point, v: Viewport, grid: Grid = WHOLE): Point {
  return { x: snapToStep(p.x, v.xMin, v.xMax, grid.x), y: snapToStep(p.y, v.yMin, v.yMax, grid.y) };
}

/** The last gridline `step` apart at or before `max`. */
const lastLine = (max: number, step: number) => tidy(Math.floor(max / step + 1e-9) * step);

/**
 * How far apart a new piece's two ends start, along an axis whose gridlines
 * are `step` apart and whose view is `span` wide: at least 2 gridlines, and
 * about a tenth of the view (2 on a new graph), so both can be grabbed.
 */
export function startingGap(step: number, span: number): number {
  return tidy(step * Math.max(2, Math.ceil(span / 10 / step - 1e-9)));
}

/**
 * How finely a piece is placed with snapping turned off (Ctrl held while it's
 * dragged), for a view from `min` to `max`: about a pixel, never finer than
 * 0.01, as numbers are written. 0.01 on a view 20 wide, 1 on one 2000 wide.
 */
export function freeStep(min: number, max: number): number {
  const range = max - min;
  return range > 0 ? Math.max(0.01, 10 ** Math.floor(Math.log10(range / 1000))) : 0.01;
}

/** A sum without floating-point dust: 0.1 + 0.2 is 0.3. */
export const tidy = (n: number) => {
  const t = Number(n.toPrecision(12));
  return t === 0 ? 0 : t;
};

/** A distance moved with snapping off: to the view's free step (see freeStep). */
export function freeShift(distance: number, min: number, max: number): number {
  const step = freeStep(min, max);
  return tidy(Math.round(distance / step) * step);
}

/**
 * A value with snapping off: just where it was let go, to the view's free step
 * (see freeStep), kept on the view.
 */
export function freeValue(value: number, min: number, max: number): number {
  const step = freeStep(min, max);
  const low = Math.ceil(min / step - 1e-9);
  const high = Math.floor(max / step + 1e-9);
  const nearest = Math.round(value / step);
  return tidy((low <= high ? Math.min(high, Math.max(low, nearest)) : nearest) * step);
}

export function freePoint(p: Point, v: Viewport): Point {
  return { x: freeValue(p.x, v.xMin, v.xMax), y: freeValue(p.y, v.yMin, v.yMax) };
}

export const samePoint = (a: Point, b: Point) => a.x === b.x && a.y === b.y;

/**
 * A new line's two points as it's dragged out: the one under the finger, and
 * the other up and to the right of it, a few gridlines away (2 right and 2 up,
 * slope 1, on a new graph). If that one would be off the view, it goes down
 * and to the left instead, so both can be grabbed.
 */
export function newLinePoints(at: Point, v: Viewport, grid: Grid = WHOLE): { a: Point; b: Point } {
  const dx = startingGap(grid.x, v.xMax - v.xMin);
  const dy = startingGap(grid.y, v.yMax - v.yMin);
  const fits = at.x + dx <= lastLine(v.xMax, grid.x) + 1e-9 && at.y + dy <= lastLine(v.yMax, grid.y) + 1e-9;
  return fits
    ? { a: at, b: { x: tidy(at.x + dx), y: tidy(at.y + dy) } }
    : { a: { x: tidy(at.x - dx), y: tidy(at.y - dy) }, b: at };
}

/**
 * Moves a whole line or segment by a snapped step, as far as it can go while
 * both its points stay on the view (when they both started there): on the
 * gridlines the view shows (`grid`), or anywhere on it when there's none
 * (snapping off).
 */
export function shiftWithin(
  points: readonly Point[],
  dx: number,
  dy: number,
  v: Viewport,
  grid: Grid | null = WHOLE,
): { dx: number; dy: number } {
  const low = grid
    ? { x: tidy(Math.ceil(v.xMin / grid.x - 1e-9) * grid.x), y: tidy(Math.ceil(v.yMin / grid.y - 1e-9) * grid.y) }
    : { x: v.xMin, y: v.yMin };
  const high = grid ? { x: lastLine(v.xMax, grid.x), y: lastLine(v.yMax, grid.y) } : { x: v.xMax, y: v.yMax };
  const inView = points.every((p) => p.x >= low.x && p.x <= high.x && p.y >= low.y && p.y <= high.y);
  if (!inView) return { dx, dy };
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return {
    dx: tidy(Math.min(high.x - Math.max(...xs), Math.max(low.x - Math.min(...xs), dx))),
    dy: tidy(Math.min(high.y - Math.max(...ys), Math.max(low.y - Math.min(...ys), dy))),
  };
}

// ---------------------------------------------------------------- geometry

/** Which side of the line through a and b the point p is on: positive to the left of a → b, 0 on it. */
export function sideOf(line: Pick<GraphLine, "a" | "b">, p: Point): number {
  const { a, b } = line;
  const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / length;
}

/**
 * Where the whole line through a and b enters and leaves a view: its two ends
 * on the view's edges, or null if it misses the view.
 */
export function clipLine(a: Point, b: Point, v: Viewport): [Point, Point] | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let low = Number.NEGATIVE_INFINITY;
  let high = Number.POSITIVE_INFINITY;
  const edges: [number, number][] = [
    [-dx, a.x - v.xMin],
    [dx, v.xMax - a.x],
    [-dy, a.y - v.yMin],
    [dy, v.yMax - a.y],
  ];
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return null;
      continue;
    }
    const t = q / p;
    if (p < 0) low = Math.max(low, t);
    else high = Math.min(high, t);
  }
  if (!(low <= high) || !Number.isFinite(low) || !Number.isFinite(high)) return null;
  return [
    { x: a.x + dx * low, y: a.y + dy * low },
    { x: a.x + dx * high, y: a.y + dy * high },
  ];
}

/** A convex polygon cut down to where `keep` is 0 or more (Sutherland–Hodgman, for one straight edge). */
function clipPolygon(polygon: readonly Point[], keep: (p: Point) => number): Point[] {
  const out: Point[] = [];
  polygon.forEach((p, i) => {
    const q = polygon[(i + 1) % polygon.length]!;
    const fp = keep(p);
    const fq = keep(q);
    if (fp >= 0) out.push(p);
    // Only a real crossing: an end exactly on the edge is kept (or not) as it is.
    if ((fp > 0 && fq < 0) || (fp < 0 && fq > 0)) {
      const t = fp / (fp - fq);
      out.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
    }
  });
  // No corner twice (an edge through a corner meets it from both sides).
  return out.filter((p, i) => {
    const q = out[(i + 1) % out.length]!;
    return out.length < 2 || Math.hypot(p.x - q.x, p.y - q.y) > 1e-9 * (1 + Math.abs(p.x) + Math.abs(p.y));
  });
}

/** Which side of a line a region keeps: the side its point is on (on the line itself counts as the left). */
const keptSide = (line: GraphLine, at: Point) => (sideOf(line, at) < 0 ? -1 : 1);

const wholeLines = (lines: readonly GraphLine[]) => lines.filter((l) => l.kind === "line");

/**
 * A shaded region as a polygon within `box`: the part of it between the
 * graph's whole lines that holds the region's point. Segments don't divide the
 * plane, so they don't bound it. Empty if none of it is in the box.
 */
export function regionPolygon(at: Point, lines: readonly GraphLine[], box: Viewport): Point[] {
  let polygon: Point[] = [
    { x: box.xMin, y: box.yMin },
    { x: box.xMax, y: box.yMin },
    { x: box.xMax, y: box.yMax },
    { x: box.xMin, y: box.yMax },
  ];
  for (const line of wholeLines(lines)) {
    const side = keptSide(line, at);
    polygon = clipPolygon(polygon, (p) => side * sideOf(line, p));
    if (polygon.length < 3) return [];
  }
  return polygon;
}

export type Side = "above" | "below" | "left of" | "right of";

/** Which side of a line a point is on, in words. */
export function sideWord(line: Pick<GraphLine, "a" | "b">, p: Point): Side {
  const { a, b } = line;
  if (a.x === b.x) return p.x > a.x ? "right of" : "left of";
  const y = a.y + ((b.y - a.y) * (p.x - a.x)) / (b.x - a.x);
  return p.y > y ? "above" : "below";
}

/**
 * The lines that make up a region's edge (out of all the graph's whole lines,
 * some may not touch it), each with the side of it the region is on. Worked
 * out over a huge box, so a line counts wherever it bounds the region, on the
 * view or off it.
 */
export function regionBoundaries(at: Point, lines: readonly GraphLine[]): { line: GraphLine; side: Side }[] {
  const far = 1e6 + Math.abs(at.x) + Math.abs(at.y);
  const polygon = regionPolygon(at, lines, { xMin: at.x - far, xMax: at.x + far, yMin: at.y - far, yMax: at.y + far });
  const on = (line: GraphLine, p: Point) => Math.abs(sideOf(line, p)) < 1e-6 * (1 + Math.abs(p.x) + Math.abs(p.y));
  return wholeLines(lines)
    .filter((line) =>
      polygon.some((p, i) => {
        const q = polygon[(i + 1) % polygon.length]!;
        return on(line, p) && on(line, q);
      }),
    )
    .map((line) => ({ line, side: sideWord(line, at) }));
}

// ---------------------------------------------------------------- equations

const whole = (n: number) => Math.abs(n - Math.round(n)) < 1e-9;
function gcd(a: number, b: number): number {
  return b ? gcd(b, a % b) : Math.abs(a);
}

/** n / d as LaTeX, as a fraction in lowest terms when both are whole, otherwise as a decimal. Never negative. */
function magnitude(n: number, d: number): string {
  if (whole(n) && whole(d)) {
    const [p, q] = [Math.abs(Math.round(n)), Math.abs(Math.round(d))];
    const g = gcd(p, q) || 1;
    return q / g === 1 ? String(p / g) : `\\frac{${p / g}}{${q / g}}`;
  }
  return formatNumber(Math.abs(n / d));
}

/** n / d as LaTeX, with a minus sign if it's negative. */
function signed(n: number, d: number): string {
  return (n / d < 0 ? "-" : "") + magnitude(n, d);
}

/** The right-hand side of y = mx + c for the line through a and b (not vertical). */
function slopeIntercept(a: Point, b: Point): string {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const c = a.y * dx - dy * a.x; // the intercept is c / dx
  const slope = dy / dx;
  let rhs = "";
  if (Math.abs(slope) > 1e-12) {
    rhs = Math.abs(slope - 1) < 1e-12 ? "x" : Math.abs(slope + 1) < 1e-12 ? "-x" : `${signed(dy, dx)}x`;
  }
  const intercept = c / dx;
  if (Math.abs(intercept) < 1e-12) return rhs || "0";
  if (!rhs) return signed(c, dx);
  return `${rhs}${intercept < 0 ? "-" : "+"}${magnitude(c, dx)}`;
}

/** The equation of the line through a and b, as LaTeX: "y=2x+1", or "x=3" for a vertical one. */
export function lineLatex(a: Point, b: Point): string {
  if (a.x === b.x) return `x=${signed(a.x, 1)}`;
  return `y=${slopeIntercept(a, b)}`;
}

/** The inequality for one side of a line, as LaTeX: "y>2x+1" (dashed: not included) or "y\le 3" (solid). */
export function sideLatex(line: Pick<GraphLine, "a" | "b" | "dashed">, side: Side): string {
  const { a, b, dashed } = line;
  const greater = side === "above" || side === "right of";
  const sign = greater ? (dashed ? ">" : "\\ge ") : dashed ? "<" : "\\le ";
  return a.x === b.x ? `x${sign}${signed(a.x, 1)}` : `y${sign}${slopeIntercept(a, b)}`;
}

/** A number on its own as it's said: digits for a whole number, like the app's other descriptions; "3 over 2", "one half" (not just "half") for a fraction. */
function spokenNumber(n: number, d: number): string {
  if (whole(n / d)) return formatNumber(n / d);
  const said = speakLatex(signed(n, d)) || formatNumber(n / d);
  return said.replace(/^(negative |minus )?half$/, "$1one half");
}

// ---------------------------------------------------------------- names and words

/** Each placed line, segment and shaded region's name, numbered within its kind: "Line 1", "Segment 2". */
export function pieceNames(g: Pick<Graph, "plotLines" | "shadedRegions" | "numberLinePieces">): Map<string, string> {
  const names = new Map<string, string>();
  const count = { line: 0, segment: 0, region: 0, point: 0, ray: 0, piece: 0 };
  for (const l of linesOf(g))
    names.set(l.id, l.kind === "line" ? `Line ${++count.line}` : `Segment ${++count.segment}`);
  for (const r of regionsOf(g)) names.set(r.id, `Shaded region ${++count.region}`);
  const nl = { point: 0, segment: 0, ray: 0 };
  for (const p of numberLinePiecesOf(g)) {
    const label = p.kind === "point" ? "Point" : p.kind === "segment" ? "Segment" : "Ray";
    names.set(p.id, `${label} ${++nl[p.kind]}`);
  }
  return names;
}

/** A point's look in words, for one placed by dragging (whose look was chosen): "closed dot", "open circle". */
export function pointLook(p: Pick<GraphPoint, "open">): string {
  return p.open ? "open circle" : "closed dot";
}

/** What a line or segment is like: its slope, where it crosses the y-axis, and its equation. */
function lineShape(line: GraphLine): string {
  const { a, b } = line;
  const latex = lineLatex(a, b);
  const equation = speakLatex(latex) || latex;
  if (a.x === b.x) return `vertical, ${equation}`;
  if (a.y === b.y) return `horizontal, ${equation}`;
  const dx = b.x - a.x;
  const slope = spokenNumber(b.y - a.y, dx);
  const intercept = spokenNumber(a.y * dx - (b.y - a.y) * a.x, dx);
  return `slope ${slope}, y-intercept ${intercept}, ${equation}`;
}

const look = (dashed: boolean, color: string) => `${dashed ? "dashed" : "solid"} ${colorName(color)}`;

/** Whether a segment's first ("a") or second ("b") point is an open circle. A whole line's points never are. */
export function endOpen(line: Pick<GraphLine, "kind" | "aOpen" | "bOpen">, end: "a" | "b"): boolean {
  return line.kind === "segment" && Boolean(end === "a" ? line.aOpen : line.bOpen);
}

/**
 * Where a segment goes, in words: "from (0, 2) to (2, 4)", with each end's
 * look once either is open: "from (0, 2), open, to (2, 4), closed".
 */
export function segmentSpan(line: GraphLine): string {
  const { a, b } = line;
  if (!endOpen(line, "a") && !endOpen(line, "b")) return `from ${formatPair(a.x, a.y)} to ${formatPair(b.x, b.y)}`;
  const end = (end: "a" | "b") => (endOpen(line, end) ? "open" : "closed");
  return `from ${formatPair(a.x, a.y)}, ${end("a")}, to ${formatPair(b.x, b.y)}, ${end("b")}`;
}

export function describeLine(line: GraphLine, name: string): string {
  const { a, b } = line;
  if (line.kind === "segment") {
    const length = formatNumber(Math.hypot(b.x - a.x, b.y - a.y));
    return `${name}, ${look(line.dashed, line.color)}, ${segmentSpan(line)}, length ${length}: ${lineShape(line)}`;
  }
  return `${name}, ${look(line.dashed, line.color)}, through ${formatPair(a.x, a.y)} and ${formatPair(b.x, b.y)}: ${lineShape(line)}`;
}

export function describeRegion(
  region: GraphRegion,
  name: string,
  g: Pick<Graph, "plotLines" | "shadedRegions" | "numberLinePieces">,
): string {
  const shade = colorName(region.color);
  const bounds = regionBoundaries(region.at, linesOf(g));
  if (!bounds.length) return `${name}, ${shade}: the whole graph is shaded`;
  const names = pieceNames(g);
  const sides = bounds.map((b) => `${b.side} ${names.get(b.line.id) ?? "a line"}`);
  const where = bounds.map((b) => speakLatex(sideLatex(b.line, b.side)) || sideLatex(b.line, b.side));
  const edges = bounds.every((b) => b.line.dashed)
    ? bounds.length > 1
      ? ", not including the lines"
      : ", not including the line"
    : bounds.every((b) => !b.line.dashed)
      ? bounds.length > 1
        ? ", including the lines"
        : ", including the line"
      : "";
  return `${name}, ${shade}: ${listPhrase(sides)}${edges}, where ${listPhrase(where)}`;
}

/** The inequality a number line piece shows, as LaTeX (in x), or "" for a lone dot. */
export function numberLineLatex(piece: NumberLinePiece): string {
  const n = (v: number) => signed(v, 1);
  switch (piece.kind) {
    case "point":
      return piece.open ? "" : `x=${n(piece.at)}`;
    case "segment":
      return `${n(piece.from)}${piece.fromOpen ? "<" : "\\le "}x${piece.toOpen ? "<" : "\\le "}${n(piece.to)}`;
    case "ray":
      return piece.toward === "right"
        ? `x${piece.open ? ">" : "\\ge "}${n(piece.at)}`
        : `x${piece.open ? "<" : "\\le "}${n(piece.at)}`;
  }
}

const dot = (open: boolean) => (open ? "open circle" : "closed dot");

export function describeNumberLinePiece(piece: NumberLinePiece, name: string): string {
  const color = colorName(piece.color);
  const latex = numberLineLatex(piece);
  const meaning = latex ? `, meaning ${speakLatex(latex) || latex}` : "";
  switch (piece.kind) {
    case "point":
      return `${name}, ${color}: ${dot(piece.open)} at ${formatNumber(piece.at)}${meaning}`;
    case "segment":
      return `${name}, ${color}: from ${formatNumber(piece.from)} to ${formatNumber(piece.to)}, ${dot(piece.fromOpen)} at ${formatNumber(piece.from)} and ${dot(piece.toOpen)} at ${formatNumber(piece.to)}${meaning}`;
    case "ray":
      return `${name}, ${color}: ${dot(piece.open)} at ${formatNumber(piece.at)} and a ray to the ${piece.toward}${meaning}`;
  }
}
