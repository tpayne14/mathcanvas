import type { GraphDisplay, NumberLinePiece } from "../doc/types";
import { formatNumber, listPhrase } from "./format";
import { compileNumber, readMath, unknownsOf, type ParameterValues } from "./functions";

/**
 * Number lines: inequalities in one variable (x > 3, −2 ≤ x < 5, x < −1 or
 * x > 3, |x − 2| ≤ 4), solved by numbers, not algebra. Each comparison is its
 * left side minus its right side, a number for each x; the places where one is
 * 0, jumps, blows up or stops being defined split the line into stretches that
 * are true or false all the way along, and those places are true or false on
 * their own: closed dots and open circles.
 */

type Relation = "<" | "<=" | ">" | ">=" | "=" | "!=";

const RELATIONS: Readonly<Record<string, Relation>> = {
  Less: "<",
  LessEqual: "<=",
  Greater: ">",
  GreaterEqual: ">=",
  Equal: "=",
  NotEqual: "!=",
};

interface Comparison {
  readonly kind: "compare";
  /** Its place among the inequality's comparisons, left to right. */
  readonly index: number;
  readonly relation: Relation;
  /** Left side − right side. NaN where it isn't defined. */
  readonly level: (values: Record<string, number>) => number;
}

/** Comparisons joined by "and" and "or" (a chain like 1 < x < 3 is an "and"). */
export type Condition = Comparison | { readonly kind: "and" | "or"; readonly parts: readonly Condition[] };

export type NumberLineParse =
  | {
      readonly ok: true;
      /** What the line counts: x if it's used, else y, else the one letter used. */
      readonly variable: string;
      /** Its other letters, shown as sliders. Sorted. */
      readonly parameters: readonly string[];
      readonly condition: Condition;
      /** Whether it has an inequality (<, ≤, >, ≥ or ≠), not only equals signs. */
      readonly inequality: boolean;
    }
  | { readonly ok: false; readonly error: string };

type Parsed = Extract<NumberLineParse, { ok: true }>;

const HINT = "Try something like x < 3, -2 ≤ x < 5, x < -1 or x > 3, or |x - 2| ≤ 4.";

function fail(error: string): NumberLineParse {
  return { ok: false, error };
}

function parseUncached(latex: string): NumberLineParse {
  if (!latex) return fail(`Type an inequality. ${HINT}`);
  const json = readMath(latex);
  if (json === null) return fail(`MathCanvas couldn't read this. ${HINT}`);
  const letters = new Set<string>();
  let count = 0;
  let inequality = false;
  const read = (node: unknown): Condition | string => {
    if (!Array.isArray(node)) return `Use an inequality. ${HINT}`;
    const [head, ...args] = node as unknown[];
    if (head === "And" || head === "Or") {
      const parts: Condition[] = [];
      for (const arg of args) {
        const part = read(arg);
        if (typeof part === "string") return part;
        parts.push(part);
      }
      return { kind: head === "And" ? "and" : "or", parts };
    }
    const relation = typeof head === "string" ? RELATIONS[head] : undefined;
    if (!relation || args.length < 2) return `Use an inequality. ${HINT}`;
    if (relation !== "=") inequality = true;
    // A chain like 1 < x ≤ 3 is each neighboring pair, all of them true.
    const parts: Comparison[] = [];
    for (let i = 0; i + 1 < args.length; i++) {
      const difference = ["Subtract", args[i], args[i + 1]];
      for (const name of unknownsOf(difference)) letters.add(name);
      const level = compileNumber(difference);
      if (!level) return `MathCanvas can't show this yet. ${HINT}`;
      parts.push({ kind: "compare", index: count++, relation, level });
    }
    return parts.length === 1 ? parts[0]! : { kind: "and", parts };
  };
  const condition = read(json);
  if (typeof condition === "string") return fail(condition);

  if (letters.has("x") && letters.has("y")) {
    return fail("A number line shows one variable, and this uses both x and y. Show it on a coordinate plane instead.");
  }
  const names = [...letters].sort();
  const variable = letters.has("x") ? "x" : letters.has("y") ? "y" : names.length === 1 ? names[0]! : null;
  if (!variable) {
    return fail(
      names.length
        ? `Use x for the number line's variable; other letters become sliders. ${HINT}`
        : `Use a variable, like x. ${HINT}`,
    );
  }
  return { ok: true, variable, parameters: names.filter((n) => n !== variable), condition, inequality };
}

const cache = new Map<string, NumberLineParse>();

/** Reads an inequality in one variable for a number line. Results are cached. */
export function parseNumberLine(latex: string): NumberLineParse {
  const key = latex.trim();
  const hit = cache.get(key);
  if (hit) return hit;
  const parsed = parseUncached(key);
  if (cache.size > 500) cache.clear();
  cache.set(key, parsed);
  return parsed;
}

/**
 * Whether a new graph starting with this should be a number line: an
 * inequality in one variable (x > 3, 1 < x < 3, |x| ≥ 2, x ≠ 0), not one in
 * x and y, and not an equation.
 */
export function opensAsNumberLine(latex: string): boolean {
  const parsed = parseNumberLine(latex);
  return parsed.ok && parsed.inequality;
}

/**
 * Whether a graph shows number lines: as chosen, or, before it's been chosen
 * (a graph with no functions yet), when its first function opens as one.
 */
export function showsNumberLine(display: GraphDisplay | undefined, functions: readonly { latex: string }[]): boolean {
  if (display) return display === "numberLine";
  const first = functions.find((fn) => fn.latex.trim());
  return first !== undefined && opensAsNumberLine(first.latex);
}

/** A stretch of the line where it's true (from = to for a single number). */
export interface Interval {
  /** −Infinity when it goes on forever to the left. */
  readonly from: number;
  /** Infinity when it goes on forever to the right. */
  readonly to: number;
  readonly fromIncluded: boolean;
  readonly toIncluded: boolean;
}

export interface Range {
  readonly min: number;
  readonly max: number;
}

/** How far out the line is searched; past this, what's true is taken to go on forever. */
const FAR = 1e6;

/**
 * Where each comparison is checked: closely across the part of the line on
 * show, and farther out at steps that grow with the distance from 0.
 */
function samplesFor(view: Range): number[] {
  const points = [0];
  for (let i = -150; i <= 300; i++) {
    const m = 10 ** (i / 50);
    points.push(m, -m);
  }
  const steps = 1000;
  for (let i = 0; i <= steps; i++) points.push(view.min + (i / steps) * (view.max - view.min));
  points.sort((a, b) => a - b);
  return points.filter((p, i) => Math.abs(p) <= FAR && (i === 0 || p !== points[i - 1]));
}

/**
 * What a comparison does at a place it changes: crosses 0 there ("zero"),
 * blows up ("pole"), or jumps or stops being defined, so it's simply checked
 * there ("point").
 */
type Role = "zero" | "pole" | "point";
const RANK: Record<Role, number> = { point: 1, pole: 2, zero: 3 };

/** A number found by searching, as a fraction with a small denominator if it's one (2.5, 1/3). */
function tidy(v: number): number {
  for (let d = 1; d <= 12; d++) {
    const r = Math.round(v * d) / d;
    if (Math.abs(v - r) <= 1e-9 * Math.max(1, Math.abs(v))) return r === 0 ? 0 : r;
  }
  return v;
}

type Level = (v: number) => number;

/** Where f changes sign between lo and hi, and how. */
function crossing(f: Level, lo: number, hi: number, flo: number, fhi: number): { at: number; role: Role } {
  let a = lo;
  let b = hi;
  let fa = flo;
  for (let i = 0; i < 200; i++) {
    const m = (a + b) / 2;
    if (m <= a || m >= b) break;
    const fm = f(m);
    if (fm === 0) return { at: m, role: "zero" };
    if (Number.isNaN(fm)) return { at: m, role: "point" };
    if (fm < 0 === fa < 0) {
      a = m;
      fa = fm;
    } else b = m;
  }
  const end = Math.max(Math.abs(f(a)), Math.abs(f(b)));
  const start = Math.max(Math.abs(flo), Math.abs(fhi));
  return { at: (a + b) / 2, role: end < start * 1e-3 ? "zero" : end > start * 1e3 ? "pole" : "point" };
}

/** The last place f is defined between lo and hi, where it is defined at one end and not the other. */
function domainEdge(f: Level, lo: number, hi: number, definedAtLo: boolean): number {
  let a = lo;
  let b = hi;
  for (let i = 0; i < 200; i++) {
    const m = (a + b) / 2;
    if (m <= a || m >= b) break;
    if (!Number.isNaN(f(m)) === definedAtLo) a = m;
    else b = m;
  }
  return definedAtLo ? a : b;
}

/** Where f touches 0 between lo and hi without crossing it (like (x − 2)² at 2), if it does. */
function touchdown(f: Level, lo: number, hi: number, scale: number): number | null {
  const golden = (Math.sqrt(5) - 1) / 2;
  let a = lo;
  let b = hi;
  let c = b - golden * (b - a);
  let d = a + golden * (b - a);
  let fc = Math.abs(f(c));
  let fd = Math.abs(f(d));
  for (let i = 0; i < 200 && b - a > 1e-15 * Math.max(1, Math.abs(a)); i++) {
    if (fc < fd) {
      b = d;
      d = c;
      fd = fc;
      c = b - golden * (b - a);
      fc = Math.abs(f(c));
    } else {
      a = c;
      c = d;
      fc = fd;
      d = a + golden * (b - a);
      fd = Math.abs(f(d));
    }
  }
  const m = (a + b) / 2;
  return Math.abs(f(m)) <= scale * 1e-7 ? m : null;
}

function comparisonsOf(condition: Condition): Comparison[] {
  return condition.kind === "compare" ? [condition] : condition.parts.flatMap(comparisonsOf);
}

function test(condition: Condition, level: (c: Comparison) => number): boolean {
  if (condition.kind !== "compare") {
    return condition.kind === "and"
      ? condition.parts.every((p) => test(p, level))
      : condition.parts.some((p) => test(p, level));
  }
  const value = level(condition);
  if (Number.isNaN(value)) return false;
  switch (condition.relation) {
    case "<":
      return value < 0;
    case "<=":
      return value <= 0;
    case ">":
      return value > 0;
    case ">=":
      return value >= 0;
    case "=":
      return value === 0;
    case "!=":
      return value !== 0;
  }
}

/**
 * Where an inequality is true on the number line, as separate stretches from
 * left to right. `view` is the part on show, searched most closely.
 */
export function solveNumberLine(parsed: Parsed, values: ParameterValues, view: Range): Interval[] {
  // The same answer is wanted many times over (the drawing, the outline, the
  // details panel, the editor), so it's kept for each inequality, view and slider values.
  let answers = solved.get(parsed);
  if (!answers) solved.set(parsed, (answers = new Map()));
  const key = `${view.min} ${view.max} ${parsed.parameters.map((p) => values[p]).join(" ")}`;
  const hit = answers.get(key);
  if (hit) return hit;
  const answer = solve(parsed, values, view);
  if (answers.size > 30) answers.clear();
  answers.set(key, answer);
  return answer;
}

const solved = new WeakMap<Parsed, Map<string, Interval[]>>();

function solve(parsed: Parsed, values: ParameterValues, view: Range): Interval[] {
  const args: Record<string, number> = { ...values, [parsed.variable]: 0 };
  const comparisons = comparisonsOf(parsed.condition);
  const levelOf =
    (c: Comparison): Level =>
    (v) => {
      args[parsed.variable] = v;
      const result = c.level(args);
      return Number.isFinite(result) ? result : Number.NaN;
    };
  const samples = samplesFor(view);

  // Each comparison's turning places.
  const found: { at: number; index: number; role: Role }[] = [];
  for (const comparison of comparisons) {
    const f = levelOf(comparison);
    const g = samples.map(f);
    const add = (at: number, role: Role) => found.push({ at: tidy(at), index: comparison.index, role });
    for (let k = 0; k < samples.length; k++) {
      const a = g[k]!;
      if (a === 0) add(samples[k]!, "zero");
      if (k + 1 >= samples.length) continue;
      const b = g[k + 1]!;
      const definedA = !Number.isNaN(a);
      const definedB = !Number.isNaN(b);
      if (definedA && definedB && a * b < 0) {
        const c = crossing(f, samples[k]!, samples[k + 1]!, a, b);
        add(c.at, c.role);
      } else if (definedA !== definedB) {
        add(domainEdge(f, samples[k]!, samples[k + 1]!, definedA), "point");
      }
      const before = k > 0 ? g[k - 1]! : Number.NaN;
      if (
        definedA &&
        definedB &&
        before * a > 0 &&
        a * b > 0 &&
        Math.abs(a) < Math.abs(before) &&
        Math.abs(a) <= Math.abs(b)
      ) {
        const touch = touchdown(f, samples[k - 1]!, samples[k + 1]!, Math.max(Math.abs(before), Math.abs(b)));
        if (touch !== null) add(touch, "zero");
      }
    }
  }

  // The same place found for several comparisons (or twice) is one place.
  found.sort((p, q) => p.at - q.at);
  const places: { at: number; roles: Map<number, Role> }[] = [];
  for (const f of found) {
    const last = places.at(-1);
    if (last && Math.abs(f.at - last.at) <= 1e-9 * Math.max(1, Math.abs(f.at))) {
      const had = last.roles.get(f.index);
      if (!had || RANK[f.role] > RANK[had]) last.roles.set(f.index, f.role);
    } else places.push({ at: f.at, roles: new Map([[f.index, f.role]]) });
  }

  const truthAt = (v: number, roles?: ReadonlyMap<number, Role>) =>
    test(parsed.condition, (c) => {
      const role = roles?.get(c.index);
      if (role === "zero") return 0;
      if (role === "pole") return Number.NaN;
      return levelOf(c)(v);
    });

  // Between places it's true or false all the way along: check the middle.
  const k = places.length;
  const stretchTrue = Array.from({ length: k + 1 }, (_, j) => {
    if (!k) return truthAt(0);
    if (j === 0) return truthAt(places[0]!.at - Math.max(1, Math.abs(places[0]!.at)));
    if (j === k) return truthAt(places[k - 1]!.at + Math.max(1, Math.abs(places[k - 1]!.at)));
    return truthAt((places[j - 1]!.at + places[j]!.at) / 2);
  });
  const placeTrue = places.map((p) => truthAt(p.at, p.roles));

  // Joined up: true stretches and places next to each other are one interval.
  // In order: stretch 0, place 0, stretch 1, place 1, … stretch k.
  const intervals: Interval[] = [];
  let current: { from: number; fromIncluded: boolean; to: number; toIncluded: boolean } | undefined;
  for (let n = 0; n <= 2 * k; n++) {
    const j = Math.floor(n / 2);
    const isPlace = n % 2 === 1;
    if (!(isPlace ? placeTrue[j] : stretchTrue[j])) {
      if (current) intervals.push(current);
      current = undefined;
      continue;
    }
    const from = isPlace ? places[j]!.at : j === 0 ? Number.NEGATIVE_INFINITY : places[j - 1]!.at;
    const to = isPlace ? places[j]!.at : j === k ? Number.POSITIVE_INFINITY : places[j]!.at;
    if (!current) current = { from, fromIncluded: isPlace, to, toIncluded: isPlace };
    else {
      current.to = to;
      current.toIncluded = isPlace;
    }
  }
  if (current) intervals.push(current);
  return intervals;
}

/** The text with its first letter a capital. */
function capitalized(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function meaning(i: Interval): string {
  const from = formatNumber(i.from);
  const to = formatNumber(i.to);
  if (i.from === i.to) return `exactly ${from}`;
  if (i.from === Number.NEGATIVE_INFINITY) return `less than ${i.toIncluded ? "or equal to " : ""}${to}`;
  if (i.to === Number.POSITIVE_INFINITY) return `greater than ${i.fromIncluded ? "or equal to " : ""}${from}`;
  const ends =
    i.fromIncluded && i.toIncluded
      ? "including both"
      : !i.fromIncluded && !i.toIncluded
        ? "not including either"
        : i.fromIncluded
          ? `including ${from} but not ${to}`
          : `including ${to} but not ${from}`;
  return `between ${from} and ${to}, ${ends}`;
}

function shading(i: Interval): string | null {
  if (i.from === i.to) return null;
  if (i.from === Number.NEGATIVE_INFINITY) return `to the left of ${formatNumber(i.to)}`;
  if (i.to === Number.POSITIVE_INFINITY) return `to the right of ${formatNumber(i.from)}`;
  return `between ${formatNumber(i.from)} and ${formatNumber(i.to)}`;
}

/**
 * A number line's answer in words: what it means ("x is between -2 and 5,
 * including -2 but not 5") and how it's drawn ("Closed dot at -2 and open
 * circle at 5, shaded between -2 and 5").
 */
export function describeSolution(intervals: readonly Interval[], variable: string, view?: Range): string {
  if (!intervals.length) return "No number makes it true, so nothing is shaded";
  const first = intervals[0]!;
  const last = intervals.at(-1)!;
  if (intervals.length === 1 && first.from === Number.NEGATIVE_INFINITY && first.to === Number.POSITIVE_INFINITY) {
    return "Every number makes it true: the whole line is shaded";
  }
  const unseen = view && intervals.every((i) => i.to < view.min || i.from > view.max) ? ". None of it is in view" : "";

  // Everything but a few numbers (x ≠ 3): open circles where it breaks.
  const allBut =
    first.from === Number.NEGATIVE_INFINITY &&
    last.to === Number.POSITIVE_INFINITY &&
    intervals.every(
      (i, n) => n === 0 || (i.from === intervals[n - 1]!.to && !i.fromIncluded && !intervals[n - 1]!.toIncluded),
    );
  if (allBut) {
    const holes = intervals.slice(1).map((i) => formatNumber(i.from));
    return `${variable} is any number except ${listPhrase(holes)}. Open circle${holes.length > 1 ? "s" : ""} at ${listPhrase(holes)}, and the rest of the line is shaded${unseen}`;
  }

  // The dots, left to right, with runs of the same kind said together.
  const ends: { at: number; open: boolean }[] = [];
  for (const i of intervals) {
    if (Number.isFinite(i.from)) ends.push({ at: i.from, open: !i.fromIncluded });
    if (Number.isFinite(i.to) && i.to !== i.from) ends.push({ at: i.to, open: !i.toIncluded });
  }
  const runs: { open: boolean; at: string[] }[] = [];
  for (const end of ends) {
    const run = runs.at(-1);
    if (run && run.open === end.open) run.at.push(formatNumber(end.at));
    else runs.push({ open: end.open, at: [formatNumber(end.at)] });
  }
  const dots = listPhrase(
    runs.map((r) => `${r.open ? "open circle" : "closed dot"}${r.at.length > 1 ? "s" : ""} at ${listPhrase(r.at)}`),
  );
  const shaded = intervals.map(shading).filter((s): s is string => s !== null);
  const drawn = [dots, shaded.length ? `shaded ${listPhrase(shaded)}` : ""].filter(Boolean).join(", ");
  return `${variable} is ${intervals.map(meaning).join(", or ")}. ${capitalized(drawn)}${unseen}`;
}

/** A tidy step for a range: 1, 2 or 5 times a power of ten, at least `least`. */
export function niceStep(least: number): number {
  const power = 10 ** Math.floor(Math.log10(least));
  for (const m of [1, 2, 5, 10]) if (m * power >= least * (1 - 1e-9)) return m * power;
  return 10 * power;
}

/**
 * The part of the line a new number line shows: −6 to 6 when everything it
 * marks is near 0, and otherwise everything it marks with room around it,
 * taking in 0 when that's nearby.
 */
export function numberLineRange(latexes: readonly string[], values: ParameterValues): Range {
  const marks: number[] = [];
  for (const latex of latexes) {
    const parsed = parseNumberLine(latex);
    if (!parsed.ok) continue;
    for (const i of solveNumberLine(parsed, values, { min: -10, max: 10 })) {
      if (Number.isFinite(i.from)) marks.push(i.from);
      if (Number.isFinite(i.to)) marks.push(i.to);
    }
  }
  if (!marks.length) return { min: -6, max: 6 };
  let lo = Math.min(...marks);
  let hi = Math.max(...marks);
  if (lo >= -5 && hi <= 5) return { min: -6, max: 6 };
  if (Math.abs(lo) <= 50 && Math.abs(hi) <= 50) {
    lo = Math.min(lo, 0);
    hi = Math.max(hi, 0);
  }
  const width = Math.max((hi - lo) * 1.4, 12);
  const middle = (lo + hi) / 2;
  const step = niceStep(width / 12);
  return {
    min: Math.floor((middle - width / 2) / step) * step,
    max: Math.ceil((middle + width / 2) / step) * step,
  };
}

/** A piece as the stretch of the line it marks, like an answer. */
export function pieceInterval(piece: NumberLinePiece): Interval {
  switch (piece.kind) {
    case "point":
      return { from: piece.at, to: piece.at, fromIncluded: !piece.open, toIncluded: !piece.open };
    case "segment":
      return { from: piece.from, to: piece.to, fromIncluded: !piece.fromOpen, toIncluded: !piece.toOpen };
    case "ray":
      return piece.toward === "right"
        ? { from: piece.at, to: Number.POSITIVE_INFINITY, fromIncluded: !piece.open, toIncluded: false }
        : { from: Number.NEGATIVE_INFINITY, to: piece.at, fromIncluded: false, toIncluded: !piece.open };
  }
}
