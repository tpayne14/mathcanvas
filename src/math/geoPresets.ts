/**
 * The More shapes presets (docs/geometry-spec.md, section 6): right triangles
 * with whole sides (3-4-5 and friends), triangles by their sides, squares,
 * rectangles, rhombuses, parallelograms, trapezoids, kites and regular
 * polygons, each with whole-number sides, the constraint that keeps it what it
 * is, and the numbers a student can type to change it. Also the Pythagorean
 * helper's sums. Pure.
 */
import type { FigureConstraint, Point } from "../doc/types";
import { formatMeasure, polygonKind } from "./geoMeasure";
import { parseAngle, parseLength } from "./geoSolve";

export type PresetGroup = "Right triangles" | "Triangles" | "Quadrilaterals" | "Regular polygons";

/** One number a preset is made from: a length or an angle in degrees. */
export interface PresetField {
  readonly key: string;
  readonly label: string;
  readonly kind: "length" | "angle";
  readonly value: number;
}

export interface Preset {
  readonly id: string;
  readonly label: string;
  readonly group: PresetGroup;
  /** What it is, for its button's title and its announcement. */
  readonly hint: string;
  /** The numbers it's made from, with the ones it starts with. None: it's fixed (3-4-5). */
  readonly fields: readonly PresetField[];
}

const len = (key: string, label: string, value: number): PresetField => ({ key, label, kind: "length", value });
const deg = (key: string, label: string, value: number): PresetField => ({ key, label, kind: "angle", value });

/** Right triangles whose sides are all whole numbers: [base leg, upright leg, hypotenuse]. */
const TRIPLES: readonly [number, number, number][] = [
  [4, 3, 5],
  [8, 6, 10],
  [12, 5, 13],
  [15, 8, 17],
];

const REGULAR_DEFAULT_SIDE: Record<number, number> = { 5: 3, 6: 3, 7: 3, 8: 2, 9: 2, 10: 2, 11: 2, 12: 2 };

export const PRESETS: readonly Preset[] = [
  ...TRIPLES.map(([a, b, c]): Preset => ({
    id: `right-${b}-${a}-${c}`,
    label: `${b}-${a}-${c}`,
    group: "Right triangles",
    hint: `A right triangle with sides ${b}, ${a} and ${c}`,
    fields: [],
  })),
  {
    id: "right",
    label: "Right triangle…",
    group: "Right triangles",
    hint: "A right triangle: type two of its sides and the third is worked out",
    fields: [len("legA", "Leg", 4), len("legB", "Leg", 3), len("hyp", "Hypotenuse", 0)],
  },
  {
    id: "equilateral",
    label: "Equilateral…",
    group: "Triangles",
    hint: "An equilateral triangle: all three sides the same",
    fields: [len("side", "Side", 4)],
  },
  {
    id: "isosceles",
    label: "Isosceles…",
    group: "Triangles",
    hint: "An isosceles triangle: two sides the same",
    fields: [len("legs", "Equal sides", 5), len("base", "Base", 6)],
  },
  {
    id: "scalene",
    label: "Triangle by its sides…",
    group: "Triangles",
    hint: "A triangle with the three sides you type",
    fields: [len("a", "Base", 6), len("b", "Right side", 4), len("c", "Left side", 5)],
  },
  {
    id: "square",
    label: "Square…",
    group: "Quadrilaterals",
    hint: "A square",
    fields: [len("side", "Side", 4)],
  },
  {
    id: "rectangle",
    label: "Rectangle…",
    group: "Quadrilaterals",
    hint: "A rectangle, width by height",
    fields: [len("width", "Width", 6), len("height", "Height", 4)],
  },
  {
    id: "rhombus",
    label: "Rhombus…",
    group: "Quadrilaterals",
    hint: "A rhombus: four equal sides",
    fields: [len("side", "Side", 5), deg("angle", "Angle", 60)],
  },
  {
    id: "parallelogram",
    label: "Parallelogram…",
    group: "Quadrilaterals",
    hint: "A parallelogram: opposite sides parallel",
    fields: [len("base", "Base", 6), len("side", "Side", 4), deg("angle", "Angle", 60)],
  },
  {
    id: "trapezoid",
    label: "Trapezoid…",
    group: "Quadrilaterals",
    hint: "A trapezoid by its four sides: the bottom and top parallel",
    fields: [
      len("bottom", "Bottom", 10),
      len("top", "Top", 4),
      len("left", "Left side", 5),
      len("right", "Right side", 4),
    ],
  },
  {
    id: "isosceles-trapezoid",
    label: "Isosceles trapezoid…",
    group: "Quadrilaterals",
    hint: "An isosceles trapezoid: its slanted sides the same",
    fields: [len("bottom", "Bottom", 10), len("top", "Top", 4), len("height", "Height", 4)],
  },
  {
    id: "kite",
    label: "Kite…",
    group: "Quadrilaterals",
    hint: "A kite: two pairs of equal sides next to each other",
    fields: [len("short", "Short sides", 3), len("long", "Long sides", 5), deg("angle", "Top angle", 100)],
  },
  ...[5, 6, 7, 8, 9, 10, 11, 12].map((n): Preset => ({
    id: `regular-${n}`,
    label: `${polygonKind(n)}…`,
    group: "Regular polygons",
    hint: `A regular ${polygonKind(n).toLowerCase()}: ${n} equal sides and equal angles`,
    fields: [len("side", "Side", REGULAR_DEFAULT_SIDE[n]!)],
  })),
];

export const PRESET_GROUPS: readonly PresetGroup[] = [
  "Right triangles",
  "Triangles",
  "Quadrilaterals",
  "Regular polygons",
];

export function presetById(id: string): Preset | undefined {
  return PRESETS.find((p) => p.id === id);
}

/** A preset's numbers as it starts. */
export function presetDefaults(preset: Preset): Record<string, number> {
  return Object.fromEntries(preset.fields.map((f) => [f.key, f.value]));
}

export type Built = { readonly corners: Point[]; readonly constraint?: FigureConstraint } | { readonly error: string };

const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** A regular polygon with sides `s`, its bottom side flat, corners counterclockwise from the bottom left. */
function regular(n: number, s: number): Point[] {
  const out: Point[] = [{ x: 0, y: 0 }];
  for (let i = 1; i < n; i++) {
    const prev = out[i - 1]!;
    const heading = radians((360 / n) * (i - 1));
    out.push({ x: prev.x + s * Math.cos(heading), y: prev.y + s * Math.sin(heading) });
  }
  return out;
}

/** The two shorter of three sides add up to more than the longest, or why not. */
export function triangleProblem(a: number, b: number, c: number): string | null {
  const [x, y, z] = [a, b, c].sort((p, q) => p - q) as [number, number, number];
  if (x + y > z + 1e-9) return null;
  return `Those sides can't make a triangle: ${formatMeasure(x)} + ${formatMeasure(y)} is ${x + y === z ? "only" : "less than"} ${formatMeasure(z)}. The two shorter sides have to add up to more than the longest.`;
}

/**
 * A preset's corners, counterclockwise from the bottom left with its bottom
 * side flat (A first), from its numbers, and what keeps it what it is; or why
 * those numbers can't make it.
 */
export function buildPreset(id: string, values: Readonly<Record<string, number | undefined>>): Built {
  const get = (key: string) => values[key] ?? presetById(id)?.fields.find((f) => f.key === key)?.value ?? 0;
  const triple = /^right-(\d+)-(\d+)-(\d+)$/.exec(id);
  if (triple) {
    const up = Number(triple[1]);
    const base = Number(triple[2]);
    return {
      corners: [
        { x: 0, y: 0 },
        { x: base, y: 0 },
        { x: 0, y: up },
      ],
      constraint: { kind: "right", at: 0 },
    };
  }
  const regularN = /^regular-(\d+)$/.exec(id);
  if (regularN) return { corners: regular(Number(regularN[1]), get("side")), constraint: { kind: "regular" } };
  switch (id) {
    case "right": {
      // Any two of its sides; none typed, it starts as its fields do.
      const typed = Object.keys(values).length ? values : { legA: get("legA"), legB: get("legB") };
      const legs = rightTriangleSides(typed);
      if ("error" in legs) return legs;
      return {
        corners: [
          { x: 0, y: 0 },
          { x: legs.legA, y: 0 },
          { x: 0, y: legs.legB },
        ],
        constraint: { kind: "right", at: 0 },
      };
    }
    case "equilateral":
      return { corners: regular(3, get("side")), constraint: { kind: "equilateral" } };
    case "isosceles": {
      const legs = get("legs");
      const base = get("base");
      if (legs * 2 <= base + 1e-9)
        return {
          error: `The two equal sides have to add up to more than the base: 2 × ${formatMeasure(legs)} isn't more than ${formatMeasure(base)}.`,
        };
      return {
        corners: [
          { x: 0, y: 0 },
          { x: base, y: 0 },
          { x: base / 2, y: Math.sqrt(legs * legs - (base * base) / 4) },
        ],
        constraint: { kind: "isosceles", at: 2 },
      };
    }
    case "scalene": {
      const [a, b, c] = [get("a"), get("b"), get("c")];
      const problem = triangleProblem(a, b, c);
      if (problem) return { error: problem };
      // Base a from A to B; side b from B to C; side c from C back to A.
      const x = (a * a + c * c - b * b) / (2 * a);
      return {
        corners: [
          { x: 0, y: 0 },
          { x: a, y: 0 },
          { x, y: Math.sqrt(Math.max(0, c * c - x * x)) },
        ],
      };
    }
    case "square": {
      const s = get("side");
      return {
        corners: [
          { x: 0, y: 0 },
          { x: s, y: 0 },
          { x: s, y: s },
          { x: 0, y: s },
        ],
        constraint: { kind: "square" },
      };
    }
    case "rectangle": {
      const [w, h] = [get("width"), get("height")];
      return {
        corners: [
          { x: 0, y: 0 },
          { x: w, y: 0 },
          { x: w, y: h },
          { x: 0, y: h },
        ],
        constraint: { kind: "rectangle" },
      };
    }
    case "rhombus":
    case "parallelogram": {
      const base = id === "rhombus" ? get("side") : get("base");
      const side = get("side");
      const angle = get("angle");
      if (angle >= 180) return { error: "The angle has to be less than 180 degrees." };
      const dx = side * Math.cos(radians(angle));
      const dy = side * Math.sin(radians(angle));
      return {
        corners: [
          { x: 0, y: 0 },
          { x: base, y: 0 },
          { x: base + dx, y: dy },
          { x: dx, y: dy },
        ],
        constraint: { kind: id === "rhombus" ? "rhombus" : "parallelogram" },
      };
    }
    case "trapezoid": {
      // The slanted sides and the difference between top and bottom make a triangle: that gives the height.
      const [bottom, top, left, right] = [get("bottom"), get("top"), get("left"), get("right")];
      const d = bottom - top;
      if (Math.abs(d) < 1e-9)
        return { error: "With the top as long as the bottom it would be a parallelogram. Make one of them longer." };
      const x = (d * d + left * left - right * right) / (2 * d);
      const h2 = left * left - x * x;
      if (!(h2 > 1e-9))
        return {
          error: `Those sides can't make a trapezoid: the top and bottom differ by ${formatMeasure(Math.abs(d))}, so the slanted sides have to add up to more than that, and neither can be longer than the other and ${formatMeasure(Math.abs(d))} together.`,
        };
      const h = Math.sqrt(h2);
      return {
        corners: [
          { x: 0, y: 0 },
          { x: bottom, y: 0 },
          { x: x + top, y: h },
          { x, y: h },
        ],
      };
    }
    case "isosceles-trapezoid": {
      const [bottom, top, height] = [get("bottom"), get("top"), get("height")];
      if (Math.abs(bottom - top) < 1e-9)
        return { error: "With the top as long as the bottom it would be a rectangle. Make one of them longer." };
      return {
        corners: [
          { x: 0, y: 0 },
          { x: bottom, y: 0 },
          { x: (bottom + top) / 2, y: height },
          { x: (bottom - top) / 2, y: height },
        ],
      };
    }
    case "kite": {
      const [short, long, angle] = [get("short"), get("long"), get("angle")];
      if (angle >= 180) return { error: "The top angle has to be less than 180 degrees." };
      const w = short * Math.sin(radians(angle / 2));
      if (long <= w + 1e-9)
        return {
          error: `The long sides have to be longer than ${formatMeasure(w)} to reach from the bottom corner. Make them longer, or the top angle smaller.`,
        };
      const top = short * Math.cos(radians(angle / 2));
      const low = Math.sqrt(long * long - w * w);
      // Bottom corner, right, top (between the short sides), left.
      return {
        corners: [
          { x: 0, y: 0 },
          { x: w, y: low },
          { x: 0, y: low + top },
          { x: -w, y: low },
        ],
        constraint: { kind: "kite", at: 2 },
      };
    }
    default:
      return { error: "That isn't one of the shapes." };
  }
}

/** A typed number for one of a preset's fields, or why it isn't one. */
export function readField(field: PresetField, text: string): { value: number } | { error: string } {
  const read = field.kind === "angle" ? parseAngle(text) : parseLength(text);
  if ("error" in read) return { error: `${field.label}: ${read.error}` };
  if (field.kind === "angle" && read.value >= 180)
    return { error: `${field.label}: an angle here has to be less than 180 degrees.` };
  return read;
}

// ---------------------------------------------------------------- the Pythagorean helper

/** √n written exactly: "5" when it's whole, "2√10", or "√41". */
export function exactRoot(n: number): { text: string; whole: boolean; value: number } {
  const value = Math.sqrt(n);
  if (!Number.isFinite(value) || n < 0) return { text: "?", whole: false, value: 0 };
  const rounded = Math.round(value);
  if (Math.abs(value - rounded) < 1e-9) return { text: String(rounded), whole: true, value: rounded };
  if (Math.abs(n - Math.round(n)) > 1e-9) return { text: formatMeasure(value), whole: false, value };
  let outside = 1;
  let inside = Math.round(n);
  for (let k = Math.floor(Math.sqrt(inside)); k >= 2; k--)
    if (inside % (k * k) === 0) {
      outside *= k;
      inside /= k * k;
      break;
    }
  return { text: `${outside > 1 ? outside : ""}√${inside}`, whole: false, value };
}

/**
 * The third side of a right triangle from the two typed (a missing field is
 * the one worked out): "Hypotenuse 5", or "Hypotenuse √41, about 6.4". With
 * all three typed, whether they fit.
 */
export function pythagorean(values: Readonly<Record<string, number | undefined>>): {
  /** Which side was worked out, or null when all three were typed. */
  readonly missing: "legA" | "legB" | "hyp" | null;
  readonly text: string;
  readonly ok: boolean;
  readonly value?: number;
} {
  const { legA, legB, hyp } = values;
  const has = (x: number | undefined): x is number => x !== undefined && x > 0;
  if (has(legA) && has(legB) && has(hyp)) {
    const ok = Math.abs(legA * legA + legB * legB - hyp * hyp) < 1e-6 * hyp * hyp;
    return {
      missing: null,
      ok,
      text: ok
        ? `${formatMeasure(legA)}² + ${formatMeasure(legB)}² = ${formatMeasure(hyp)}²: a right triangle.`
        : `${formatMeasure(legA)}² + ${formatMeasure(legB)}² = ${formatMeasure(legA * legA + legB * legB)}, so the hypotenuse is ${exactRoot(legA * legA + legB * legB).text}, not ${formatMeasure(hyp)}.`,
    };
  }
  if (has(legA) && has(legB)) {
    const root = exactRoot(legA * legA + legB * legB);
    return {
      missing: "hyp",
      ok: true,
      value: root.value,
      text: root.whole ? `Hypotenuse ${root.text}` : `Hypotenuse ${root.text}, about ${formatMeasure(root.value)}`,
    };
  }
  const leg = has(legA) ? legA : has(legB) ? legB : undefined;
  if (leg !== undefined && has(hyp)) {
    const missing = has(legA) ? "legB" : "legA";
    if (hyp <= leg) return { missing, ok: false, text: "The hypotenuse has to be longer than each leg." };
    const root = exactRoot(hyp * hyp - leg * leg);
    return {
      missing,
      ok: true,
      value: root.value,
      text: root.whole ? `Other leg ${root.text}` : `Other leg ${root.text}, about ${formatMeasure(root.value)}`,
    };
  }
  return { missing: null, ok: false, text: "Type two of the sides." };
}

/** A right triangle's two legs from two or three typed sides, or why they don't make one. */
export function rightTriangleSides(
  values: Readonly<Record<string, number | undefined>>,
): { legA: number; legB: number } | { error: string } {
  const result = pythagorean(values);
  if (!result.ok) return { error: result.text };
  const legA = result.missing === "legA" ? result.value! : values.legA!;
  const legB = result.missing === "legB" ? result.value! : values.legB!;
  return { legA, legB };
}
