/**
 * Graph sounds (SPEC item 12), the math part: where a curve is as the sound
 * moves along it, the pitch for each height, and each point in words. The
 * Web Audio part is in src/audio/graphSound.ts.
 *
 * The sound moves left to right across the view (bottom to top for x = g(y)),
 * and its pitch follows the other coordinate: higher on the graph, higher
 * pitch. A tick marks each place it crosses the axis it moves along.
 */
import type { Graph, GraphLine, Point, Viewport } from "../doc/types";
import { formatNumber } from "./format";
import { piecewiseEnds } from "./piecewise";
import { parseShape, type ParsedFunction } from "./functions";
import { findRoots, parameterValues, transposed } from "./graph";
import { endOpen, lineLatex } from "./pieces";

/** The lowest pitch, at the bottom of the view (A3). */
export const LOW_HZ = 220;
/** How many octaves the view spans, bottom to top. */
export const OCTAVES = 2.5;

export interface Trace {
  /** How the equation was read: solved for y, solved for x, or neither (traced where it holds). */
  readonly kind: "y" | "x" | "implicit";
  /** What the sound moves along: x, left to right, or y, bottom to top (for x = g(y)). */
  readonly along: "x" | "y";
  /** The view's range of that coordinate. */
  readonly from: number;
  readonly to: number;
  /** The view's range of the other coordinate, which sets the pitch. */
  readonly low: number;
  readonly high: number;
  /**
   * The other coordinate wherever the curve is at `at`, lowest first: none where
   * it isn't defined, one for a function, or several (a circle has two). Values
   * outside the view are kept for a function, so a point can say it's above it.
   */
  valuesAt(at: number): number[];
  /** Where it crosses the axis the sound moves along (the x-axis, or the y-axis for x = g(y)), in view. */
  readonly crossings: readonly number[];
  /** Where a segment's open end leaves its point out, along the axis the sound moves along. Missing: nowhere. */
  readonly openEnds?: readonly number[];
  /** True for the boundary of a ≠: the sound follows it, but no point of it is in what's shaded. */
  readonly excluded?: boolean;
  /** A piecewise function's piece ends: where along the axis, the other coordinate, and whether the end is left out. */
  readonly marks?: readonly { readonly at: number; readonly value: number; readonly open: boolean }[];
}

type Traced = Pick<Graph, "parameters" | "viewport">;

/** How finely an equation that isn't solved for x or y is searched up each column. */
const COLUMN_STEPS = 160;

/** Where `level(x, ·)` is 0 between `low` and `high`: sign changes, narrowed down, poles left out. */
function rootsUp(level: (y: number) => number, low: number, high: number): number[] {
  const roots: number[] = [];
  const step = (high - low) / COLUMN_STEPS;
  let prevY = low;
  let prev = level(low);
  if (prev === 0) roots.push(low);
  for (let i = 1; i <= COLUMN_STEPS; i++) {
    const y = low + step * i;
    const value = level(y);
    if (value === 0) roots.push(y);
    else if (Number.isFinite(prev) && Number.isFinite(value) && prev * value < 0) {
      let [a, b, fa] = [prevY, y, prev];
      for (let k = 0; k < 40; k++) {
        const mid = (a + b) / 2;
        const fm = level(mid);
        if (!Number.isFinite(fm)) break;
        if (Math.sign(fm) === Math.sign(fa)) [a, fa] = [mid, fm];
        else b = mid;
      }
      const root = (a + b) / 2;
      // A jump from very positive to very negative (a pole) isn't the curve.
      if (Math.abs(level(root)) < 1e-6 * (1 + Math.abs(prev) + Math.abs(value))) roots.push(root);
    }
    prevY = y;
    prev = value;
  }
  return roots.filter((r, i) => i === 0 || r - roots[i - 1]! > step / 2);
}

/** The curve of an equation on a coordinate plane, as the sound will move along it. An error if it can't be graphed. */
export function traceFunction(latex: string, graph: Traced): Trace | { readonly error: string } {
  const shape = parseShape(latex);
  if (!shape.ok) return { error: shape.error };
  const traces = shape.parts.map((part) => traceParsed(part, graph));
  if (shape.mode === "single") {
    const trace = traces[0]!;
    return "error" in trace || shape.parts[0]!.inequality?.sign !== 0 ? trace : { ...trace, excluded: true };
  }
  // Inequalities joined by and or or: the sound follows every part's boundary, one tone for each at a place.
  const found: Trace[] = [];
  for (const trace of traces) {
    if ("error" in trace) return trace;
    found.push(trace);
  }
  const first = found[0]!;
  if (found.some((t) => t.along !== first.along)) {
    return { error: "This can't be played yet: its boundaries run in different directions (some y = …, some x = …)." };
  }
  return {
    ...first,
    kind: found.every((t) => t.kind === first.kind) ? first.kind : "implicit",
    valuesAt: (at) => found.flatMap((t) => t.valuesAt(at)).sort((p, q) => p - q),
    crossings: found.flatMap((t) => t.crossings).sort((p, q) => p - q),
  };
}

function traceParsed(parsed: Extract<ParsedFunction, { ok: true }>, graph: Traced): Trace | { readonly error: string } {
  const trace = traceBase(parsed, graph);
  if ("error" in trace || parsed.piecewise === null) return trace;
  // A piecewise function's piece ends, to say at each: closed (it's there) or open (it's left out).
  const ends = piecewiseEnds(parsed, parameterValues(graph.parameters), graph.viewport);
  if (!ends.length) return trace;
  return {
    ...trace,
    marks: ends.map((e) =>
      trace.along === "x" ? { at: e.x, value: e.y, open: e.open } : { at: e.y, value: e.x, open: e.open },
    ),
  };
}

function traceBase(parsed: Extract<ParsedFunction, { ok: true }>, graph: Traced): Trace | { readonly error: string } {
  const values = parameterValues(graph.parameters);
  const v = graph.viewport;
  const finite = (n: number) => (Number.isFinite(n) ? [n] : []);

  if (parsed.kind === "y") {
    const f = (x: number) => parsed.evaluate(x, values);
    return {
      kind: "y",
      along: "x",
      from: v.xMin,
      to: v.xMax,
      low: v.yMin,
      high: v.yMax,
      valuesAt: (x) => finite(f(x)),
      crossings: findRoots(f, v, 50),
    };
  }
  if (parsed.kind === "x") {
    const g = (y: number) => parsed.evaluate(y, values);
    return {
      kind: "x",
      along: "y",
      from: v.yMin,
      to: v.yMax,
      low: v.xMin,
      high: v.xMax,
      valuesAt: (y) => finite(g(y)),
      crossings: findRoots(g, transposed(v), 50),
    };
  }
  const level = parsed.level(values);
  return {
    kind: "implicit",
    along: "x",
    from: v.xMin,
    to: v.xMax,
    low: v.yMin,
    high: v.yMax,
    valuesAt: (x) => rootsUp((y) => level(x, y), v.yMin, v.yMax),
    crossings: findRoots((x) => level(x, 0), v, 50),
  };
}

/**
 * A line or segment placed on the graph, as the sound will move along it: the
 * curve of its equation (x = c, bottom to top, for an upright one), and for a
 * segment only between its two points, silent beyond them (and its open ends
 * marked, so exploring can say so).
 */
export function traceLine(line: GraphLine, graph: Traced): Trace | { readonly error: string } {
  const trace = traceFunction(lineLatex(line.a, line.b), graph);
  if ("error" in trace || line.kind === "line") return trace;
  const along = (p: Point) => (trace.along === "x" ? p.x : p.y);
  const [from, to] = [Math.min(along(line.a), along(line.b)), Math.max(along(line.a), along(line.b))];
  const on = (at: number) => at >= from - 1e-9 && at <= to + 1e-9;
  const openEnds = (["a", "b"] as const).filter((end) => endOpen(line, end)).map((end) => along(line[end]));
  const open = (at: number) => openEnds.some((end) => Math.abs(end - at) < 1e-9);
  return {
    ...trace,
    valuesAt: (at) => (on(at) ? trace.valuesAt(at) : []),
    crossings: trace.crossings.filter((at) => on(at) && !open(at)),
    ...(openEnds.length ? { openEnds } : {}),
  };
}

/** The pitch for a value, in hertz: low at the bottom of the view, high at the top. Null outside it. */
export function pitchOf(value: number, low: number, high: number): number | null {
  if (!(value >= low && value <= high) || !(high > low)) return null;
  return LOW_HZ * 2 ** (((value - low) / (high - low)) * OCTAVES);
}

/** Left (−1) to right (1) in the stereo field for an x across the view, kept a little in from the ends. */
export function panOf(x: number, view: Pick<Viewport, "xMin" | "xMax">): number {
  const t = (x - view.xMin) / (view.xMax - view.xMin);
  return Number.isFinite(t) ? Math.max(-0.8, Math.min(0.8, (t * 2 - 1) * 0.8)) : 0;
}

export interface SweepTrack {
  /** The pitch at each sample, or null where it's silent (not defined, or out of view). */
  readonly pitches: readonly (number | null)[];
  /** Where it sits between the speakers at each sample, −1 (left) to 1 (right). */
  readonly pans: readonly number[];
}

export interface SweepPlan {
  readonly along: "x" | "y";
  /** The positions sampled along the way, evenly spaced from `from` to `to`. */
  readonly ats: readonly number[];
  /** The curve's values at each position (see Trace.valuesAt). */
  readonly values: readonly (readonly number[])[];
  /** One tone for a function; two for a curve with points above each other (its lowest and highest). */
  readonly tracks: readonly SweepTrack[];
  /** When to tick, as fractions of the sweep (0 to 1): where it crosses the axis it moves along. */
  readonly ticks: readonly number[];
}

/** The whole sweep, sampled `samples` times from one end of the view to the other. */
export function planSweep(trace: Trace, samples = 240): SweepPlan {
  const ats = Array.from({ length: samples }, (_, i) => trace.from + ((trace.to - trace.from) * i) / (samples - 1));
  const values = ats.map((at) => trace.valuesAt(at));
  const inView = values.map((vs) => vs.filter((v) => v >= trace.low && v <= trace.high));
  const view = trace.along === "x" ? { xMin: trace.from, xMax: trace.to } : { xMin: trace.low, xMax: trace.high };
  const track = (pick: (vs: number[]) => number | undefined): SweepTrack => {
    let lastPan = 0;
    const pitches: (number | null)[] = [];
    const pans: number[] = [];
    inView.forEach((vs, i) => {
      const value = pick(vs);
      pitches.push(value === undefined ? null : pitchOf(value, trace.low, trace.high));
      const x = trace.along === "x" ? ats[i]! : value;
      if (x !== undefined) lastPan = panOf(x, view);
      pans.push(lastPan);
    });
    return { pitches, pans };
  };
  const lowest = track((vs) => vs[0]);
  const tracks = inView.some((vs) => vs.length > 1)
    ? [lowest, track((vs) => (vs.length > 1 ? vs.at(-1) : undefined))]
    : [lowest];
  const span = trace.to - trace.from;
  return {
    along: trace.along,
    ats,
    values,
    tracks,
    ticks: trace.crossings.map((c) => (c - trace.from) / span).filter((t) => t >= 0 && t <= 1),
  };
}

/** The pitches to sound for one point: one for each value in view. */
export function pitchesAt(trace: Trace, at: number): number[] {
  return trace
    .valuesAt(at)
    .map((v) => pitchOf(v, trace.low, trace.high))
    .filter((p): p is number => p !== null);
}

/** The points of the curve at `at` that are in view, as (x, y), to mark on the graph. */
export function pointsAt(trace: Trace, at: number): { x: number; y: number }[] {
  return trace
    .valuesAt(at)
    .filter((v) => v >= trace.low && v <= trace.high)
    .map((v) => (trace.along === "x" ? { x: at, y: v } : { x: v, y: at }));
}

/** "a", "a or b", "a, b or c". */
function orList(items: readonly string[]): string {
  return items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} or ${items.at(-1)}`;
}

/**
 * One point in words, for exploring a curve step by step: "x is 2, y is 4",
 * "x is 4, y is 16, above the view", "x is -1, y is not defined",
 * "x is 3, y is -4 or 4" (a circle), "y is 2, x is 4" (for x = g(y)),
 * "x is 0, y is 2, open circle (not included)" (a segment's open end).
 */
export function describePoint(trace: Trace, at: number): string {
  const [step, other] = trace.along === "x" ? ["x", "y"] : ["y", "x"];
  const values = trace.valuesAt(at);
  const start = `${step} is ${formatNumber(at)}`;
  // A ≠'s boundary is where the sound goes, but it's the one place the graph doesn't hold.
  const left = trace.excluded ? ", on the boundary, which is not included" : "";
  // A piecewise function's ends at this place: the closed one is where it is, an open one is left out.
  const ends = (trace.marks ?? []).filter((m) => Math.abs(m.at - at) < 1e-9);
  const circles = ends
    .map((m) =>
      m.open
        ? `, open circle where ${other} is ${formatNumber(m.value)} (not included)`
        : values.some((value) => Math.abs(value - m.value) < 1e-9)
          ? ", closed circle"
          : `, closed circle where ${other} is ${formatNumber(m.value)}`,
    )
    .join("");
  if (!values.length) {
    return trace.kind === "implicit" ? `${start}, the curve isn't here` : `${start}, ${other} is not defined${circles}`;
  }
  if (values.length > 1) return `${start}, ${other} is ${orList(values.map(formatNumber))}${left}${circles}`;
  const value = values[0]!;
  const where =
    value > trace.high
      ? trace.along === "x"
        ? ", above the view"
        : ", right of the view"
      : value < trace.low
        ? trace.along === "x"
          ? ", below the view"
          : ", left of the view"
        : formatNumber(value) === "0"
          ? `, on the ${step}-axis`
          : "";
  const open = trace.openEnds?.some((end) => Math.abs(end - at) < 1e-9) ? ", open circle (not included)" : "";
  return `${start}, ${other} is ${formatNumber(value)}${where}${open}${left}${circles}`;
}

/** A tidy step of about a twentieth of the range: 1, 2 or 5 times a power of ten. */
export function tidyStep(range: number): number {
  const raw = Math.abs(range) / 20;
  if (!(raw > 0) || !Number.isFinite(raw)) return 1;
  const power = 10 ** Math.floor(Math.log10(raw));
  const scaled = raw / power;
  return tidy((scaled < 1.5 ? 1 : scaled < 3.5 ? 2 : scaled < 7.5 ? 5 : 10) * power);
}

/** Rounds away the binary leftovers of adding steps (0.30000000000000004). */
function tidy(n: number): number {
  return Number(n.toPrecision(12));
}

/**
 * The stops for exploring a curve step by step: multiples of a tidy step,
 * inside the view, and where to start (0 if it's in view).
 */
export function exploreStops(trace: Pick<Trace, "from" | "to">): {
  min: number;
  max: number;
  step: number;
  start: number;
} {
  const step = tidyStep(trace.to - trace.from);
  const min = tidy(Math.ceil(trace.from / step - 1e-9) * step);
  const max = tidy(Math.floor(trace.to / step + 1e-9) * step);
  return { min, max, step, start: min <= 0 && max >= 0 ? 0 : min };
}

/* ------------------------------------------------------------ special points */

export type SpecialKind = "x-intercept" | "y-intercept" | "minimum" | "maximum" | "leftmost point" | "rightmost point";

/** A place along a curve worth jumping to: where it meets an axis, or turns round. */
export interface SpecialPoint {
  /** Where along the axis the sound moves along (an x, or a y for x = g(y)). */
  readonly at: number;
  /** What it is. More than one when they coincide (a touching root is an x-intercept and a minimum). */
  readonly kinds: readonly SpecialKind[];
  readonly x: number;
  readonly y: number;
  /** In words: "minimum at (1, −4)", "x-intercept and minimum at (2, 0)". */
  readonly words: string;
}

/** No more than this many are kept, so a wild curve can't flood the explorer. */
export const SPECIAL_POINTS_MAX = 12;
const SPECIAL_SAMPLES = 480;
const KIND_ORDER: readonly SpecialKind[] = [
  "x-intercept",
  "y-intercept",
  "minimum",
  "maximum",
  "leftmost point",
  "rightmost point",
];

/** "x-intercept, y-intercept and minimum". */
function listKinds(kinds: readonly SpecialKind[]): string {
  return kinds.length < 2 ? (kinds[0] ?? "") : `${kinds.slice(0, -1).join(", ")} and ${kinds[kinds.length - 1]}`;
}

/**
 * The x-intercepts, the y-intercept and the turning points of a curve, in order along it, inside the view and where
 * the curve is defined. Turning points are found only for a curve with one value at a place (a function, not a
 * circle), by looking for where it stops rising and starts falling, and then narrowing the place down.
 */
export function specialPoints(trace: Trace): SpecialPoint[] {
  const span = trace.to - trace.from;
  if (!(span > 0) || !Number.isFinite(span)) return [];
  const same = span * 1e-6;
  const found: { at: number; kind: SpecialKind; value: number }[] = [];
  const alongX = trace.along === "x";
  const single = (at: number): number | null => {
    const values = trace.valuesAt(at);
    return values.length === 1 && Number.isFinite(values[0]!) ? values[0]! : null;
  };
  const inView = (value: number) => value >= trace.low - 1e-9 && value <= trace.high + 1e-9;

  // Where it meets the axis the sound moves along (the value is 0 there).
  for (const at of trace.crossings) found.push({ at, kind: alongX ? "x-intercept" : "y-intercept", value: 0 });
  // Where it meets the other axis (at = 0), when that is in view and the curve is there.
  if (trace.from <= 0 && trace.to >= 0) {
    const value = single(0);
    if (value !== null && inView(value)) found.push({ at: 0, kind: alongX ? "y-intercept" : "x-intercept", value });
  }

  // Turning points: a strict rise then fall (or fall then rise) between neighbouring samples, then narrowed down.
  const ats: number[] = [];
  const values: (number | null)[] = [];
  for (let i = 0; i <= SPECIAL_SAMPLES; i++) {
    const at = trace.from + (span * i) / SPECIAL_SAMPLES;
    ats.push(at);
    values.push(single(at));
  }
  const flat = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * (1 + Math.abs(a) + Math.abs(b));
  for (let i = 1; i < SPECIAL_SAMPLES; i++) {
    const [a, b, c] = [values[i - 1], values[i], values[i + 1]];
    if (a == null || b == null || c == null || flat(a, b) || flat(b, c)) continue;
    const peak = b > a && b > c;
    const dip = b < a && b < c;
    if (!peak && !dip) continue;
    // Golden-section search on the three samples' stretch.
    let [lo, hi] = [ats[i - 1]!, ats[i + 1]!];
    const sign = peak ? -1 : 1;
    const g = (at: number) => {
      const v = single(at);
      return v === null ? Infinity : sign * v;
    };
    const phi = (Math.sqrt(5) - 1) / 2;
    for (let k = 0; k < 80 && hi - lo > span * 1e-12; k++) {
      const x1 = hi - phi * (hi - lo);
      const x2 = lo + phi * (hi - lo);
      if (g(x1) < g(x2)) hi = x2;
      else lo = x1;
    }
    const at = (lo + hi) / 2;
    const value = single(at);
    if (value === null || !inView(value)) continue;
    found.push({
      at,
      kind: alongX ? (peak ? "maximum" : "minimum") : peak ? "rightmost point" : "leftmost point",
      value,
    });
  }

  // A touching root (x²) is a minimum whose value is 0: it is an x-intercept too.
  for (const f of found.slice()) {
    if ((f.kind === "minimum" || f.kind === "maximum") && Math.abs(f.value) < 1e-7 * (1 + trace.high - trace.low))
      found.push({ at: f.at, kind: alongX ? "x-intercept" : "y-intercept", value: 0 });
    if (
      (f.kind === "leftmost point" || f.kind === "rightmost point") &&
      Math.abs(f.value) < 1e-7 * (1 + trace.high - trace.low)
    )
      found.push({ at: f.at, kind: alongX ? "x-intercept" : "y-intercept", value: 0 });
  }

  // Put the ones at the same place together, in order along the curve.
  found.sort((p, q) => p.at - q.at);
  const places: { at: number; kinds: SpecialKind[]; value: number }[] = [];
  for (const f of found) {
    const last = places[places.length - 1];
    if (last && f.at - last.at <= same) {
      if (!last.kinds.includes(f.kind)) last.kinds.push(f.kind);
    } else places.push({ at: f.at, kinds: [f.kind], value: f.value });
  }
  return places.slice(0, SPECIAL_POINTS_MAX).map((p) => {
    // Round off the leftovers of narrowing down ("1.0000000012" is 1).
    const clean = (n: number, digits: number) => (Math.abs(n) < 1e-9 ? 0 : Number(n.toPrecision(digits)));
    // A search for a top or bottom is only exact to about the square root of the machine's precision.
    const turning = p.kinds.some((k) => k !== "x-intercept" && k !== "y-intercept");
    const at = clean(p.at, turning ? 7 : 10);
    const value = clean(turning ? (single(at) ?? p.value) : p.value, 10);
    const [x, y] = alongX ? [at, value] : [value, at];
    const kinds = KIND_ORDER.filter((k) => p.kinds.includes(k));
    return { at, kinds, x, y, words: `${listKinds(kinds)} at (${formatNumber(x)}, ${formatNumber(y)})` };
  });
}
