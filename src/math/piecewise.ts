import type { Viewport } from "../doc/types";
import type { ParameterValues, ParsedFunction } from "./functions";

/**
 * Where a piecewise function breaks (roadmap 2.11, Step C3): at each jump or end of a piece, whether the piece
 * reaches its end (a closed circle: the point is on the graph) or not (an open circle: it is left out). Found
 * from the numbers, not from the conditions typed, so any condition works (x < 0, 0 ≤ x < 2, x < −1 or x > 1,
 * otherwise): the function is sampled across the view, each place it jumps or stops being defined is narrowed
 * down, and the value at that very place says which side owns it.
 */

export interface PieceMark {
  /** Where along the axis the function runs (x for y = f(x), y for x = g(y)). */
  readonly at: number;
  /** The other coordinate of the end of the piece. */
  readonly value: number;
  /** True when the end is left out (an open circle), false when it is on the graph (closed). */
  readonly open: boolean;
}

const SAMPLES = 800;
/** A change between neighboring samples bigger than this share of the view's height is looked at closely. */
const LOOK = 0.02;
const BISECTIONS = 60;
const MAX_MARKS = 40;
/** Past this, a value is a pole (1/x), not the end of a piece. */
const POLE = 1e6;

const same = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * (1 + Math.abs(a) + Math.abs(b));

/** The ends of the pieces of `f` between `from` and `to`, left to right. `span` is the view's range of values. */
export function pieceMarks(f: (t: number) => number, from: number, to: number, span: number): PieceMark[] {
  const marks: PieceMark[] = [];
  const changes = (a: number, b: number) => {
    const [fa, fb] = [f(a), f(b)];
    if (Number.isFinite(fa) !== Number.isFinite(fb)) return true;
    return Number.isFinite(fa) && !same(fa, fb);
  };
  let prevT = from;
  let prev = f(from);
  for (let i = 1; i <= SAMPLES && marks.length < MAX_MARKS; i++) {
    const t = from + ((to - from) * i) / SAMPLES;
    const v = f(t);
    const looks =
      Number.isFinite(prev) !== Number.isFinite(v) || (Number.isFinite(v) && Math.abs(v - prev) > LOOK * span);
    if (looks) {
      // Narrow it to the half that changes more, until what's left is too small to be a slope.
      let [a, b] = [prevT, t];
      for (let k = 0; k < BISECTIONS; k++) {
        const mid = (a + b) / 2;
        const [fa, fm, fb] = [f(a), f(mid), f(b)];
        if (Number.isFinite(fa) !== Number.isFinite(fm)) b = mid;
        else if (Number.isFinite(fm) !== Number.isFinite(fb)) a = mid;
        else if (!Number.isFinite(fa)) break;
        else if (Math.abs(fm - fa) >= Math.abs(fb - fm)) b = mid;
        else a = mid;
      }
      if (changes(a, b) && b - a < (to - from) * 1e-6) {
        const [left, right] = [f(a), f(b)];
        // Snap to a tidy place (0, 2.5): that is where it was typed.
        const mid = (a + b) / 2;
        const at =
          Math.abs(Math.round(mid * 1e6) / 1e6 - mid) < (to - from) * 1e-6 ? Math.round(mid * 1e6) / 1e6 + 0 : mid;
        const here = f(at);
        if (![left, right].some((side) => Math.abs(side) > POLE)) {
          for (const side of [left, right]) {
            if (!Number.isFinite(side)) continue;
            const mark: PieceMark = { at, value: side, open: !(Number.isFinite(here) && same(here, side)) };
            if (!marks.some((m) => same(m.at, mark.at) && same(m.value, mark.value) && m.open === mark.open)) {
              marks.push(mark);
            }
          }
        }
      }
    }
    prevT = t;
    prev = v;
  }
  addHoles(f, from, to, marks);
  return marks;
}

/** A tidy step (1, 2 or 5 times a power of ten) giving about this many places across the view. */
function tidyStep(width: number, places: number): number {
  const raw = width / places;
  const power = 10 ** Math.floor(Math.log10(raw));
  const unit = raw / power;
  return (unit < 1.5 ? 1 : unit < 3.5 ? 2 : unit < 7.5 ? 5 : 10) * power;
}

/**
 * A single place a piece skips (x < 2 and x > 2, or x ≠ 2): between samples it is invisible, so the places a
 * person types (whole numbers, halves, tenths, in a step suited to the view) are tried. It is a hole where the
 * function isn't defined at the place but both sides, a hair away, agree on a value: an open circle at that value.
 */
function addHoles(f: (t: number) => number, from: number, to: number, marks: PieceMark[], onlyUndefined = false) {
  const width = to - from;
  if (!(width > 0)) return;
  const eps = width * 1e-7;
  // The coarse step is the places across the view; the fine one is a tenth of it (1.3, 130).
  const coarse = tidyStep(width, 40);
  for (const step of [coarse, coarse / 10]) {
    const first = Math.ceil(from / step);
    for (let k = first; k * step < to && marks.length < MAX_MARKS; k++) {
      const at = Math.round(k * step * 1e9) / 1e9 + 0;
      if (at <= from || at >= to || marks.some((m) => same(m.at, at))) continue;
      const here = f(at);
      if (Number.isFinite(here)) continue;
      // A removable hole is 0/0, undefined; ±Infinity is a pole or a log's edge, not a hole.
      if (onlyUndefined && !Number.isNaN(here)) continue;
      const [left, right] = [f(at - eps), f(at + eps)];
      if (!Number.isFinite(left) || !Number.isFinite(right)) continue;
      if (Math.abs(left) > POLE || Math.abs(right) > POLE) continue;
      if (Math.abs(left - right) > 1e-3 * (1 + Math.abs(left) + Math.abs(right))) continue;
      marks.push({ at, value: Math.round(((left + right) / 2) * 1e6) / 1e6 + 0, open: true });
    }
  }
}

/**
 * The removable holes of an ordinary function, like (x² − 1)/(x − 1) at x = 1: undefined at one place but both sides
 * agree on a value there (a loose end of 2.11). Open circles, found the way a piecewise function's skipped places are.
 */
export function removableHoles(f: (t: number) => number, from: number, to: number): PieceMark[] {
  const marks: PieceMark[] = [];
  addHoles(f, from, to, marks, true);
  return marks;
}

type Readable = Extract<ParsedFunction, { ok: true }>;

/** A piecewise function's piece ends as points of the graph, with the view and slider values it's drawn in. Empty for any other. */
export function piecewiseEnds(
  parsed: Readable,
  values: ParameterValues,
  view: Viewport,
): { x: number; y: number; open: boolean }[] {
  if (parsed.kind === "implicit") return [];
  if (parsed.piecewise === null) {
    if (parsed.inequality) return [];
    // An ordinary function: only its removable holes (open circles).
    if (parsed.kind === "y") {
      return removableHoles((x) => parsed.evaluate(x, values), view.xMin, view.xMax).map((m) => ({
        x: m.at,
        y: m.value,
        open: true,
      }));
    }
    return removableHoles((y) => parsed.evaluate(y, values), view.yMin, view.yMax).map((m) => ({
      x: m.value,
      y: m.at,
      open: true,
    }));
  }
  if (parsed.kind === "y") {
    const marks = pieceMarks((x) => parsed.evaluate(x, values), view.xMin, view.xMax, view.yMax - view.yMin);
    return marks.map((m) => ({ x: m.at, y: m.value, open: m.open }));
  }
  const marks = pieceMarks((y) => parsed.evaluate(y, values), view.yMin, view.yMax, view.xMax - view.xMin);
  return marks.map((m) => ({ x: m.value, y: m.at, open: m.open }));
}
