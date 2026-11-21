/**
 * Are two shapes similar, or congruent (docs/geometry-spec.md, section 7)?
 * Polygons are matched corner to corner, either way round and starting
 * anywhere (so a flipped or turned copy matches): similar when every angle
 * matches and every side is the same number of times as long; congruent when
 * that number is 1. Circles are always similar. Pure.
 */
import type { Figure, GeoPoint } from "../doc/types";
import { figureName, figurePoints, formatMeasure, interiorAngles, sideLengths } from "./geoMeasure";

export interface Comparison {
  readonly similar: boolean;
  readonly congruent: boolean;
  /** How many times as long the second's sides are as the first's. */
  readonly ratio?: number;
  /** Which corner of the second matches each corner of the first, by name: [["A", "D"], …]. */
  readonly matches?: readonly (readonly [string, string])[];
  /** The whole answer, in words. */
  readonly sentence: string;
}

/** A ratio as small whole numbers when it's close to one ("2:1", "3:2"), or else to 2 decimal places ("1.41:1"). */
export function ratioText(k: number): string {
  for (let q = 1; q <= 12; q++) {
    const p = Math.round(k * q);
    if (p >= 1 && Math.abs(p / q - k) < 1e-6) return `${p}:${q}`;
  }
  return `${formatMeasure(k)}:1`;
}

const ANGLE_MATCH = 0.01;
const RATIO_MATCH = 1e-4;

/** How two shapes compare: similar, congruent, or neither and why. */
export function compareFigures(f: Figure, g: Figure, byId: ReadonlyMap<string, GeoPoint>): Comparison {
  const fName = figureName(f, byId);
  const gName = figureName(g, byId);
  const both = `${fName} and ${gName}`;
  if (f.type === "circle" && g.type === "circle") {
    const k = g.radius / f.radius;
    const congruent = Math.abs(k - 1) < RATIO_MATCH;
    return {
      similar: true,
      congruent,
      ratio: k,
      sentence: congruent
        ? `${both} are congruent: both have radius ${formatMeasure(f.radius)}`
        : `${both} are similar, as every two circles are: ratio ${ratioText(k)}`,
    };
  }
  if (f.type !== "polygon" || g.type !== "polygon")
    return { similar: false, congruent: false, sentence: `Only two polygons, or two circles, can be compared.` };
  const p = figurePoints(f, byId);
  const q = figurePoints(g, byId);
  const n = p.length;
  if (q.length !== n)
    return {
      similar: false,
      congruent: false,
      sentence: `${both} aren't similar: one has ${n} corners and the other ${q.length}`,
    };
  const ap = interiorAngles(p);
  const aq = interiorAngles(q);
  const sp = sideLengths(p);
  const sq = sideLengths(q);
  let anglesMatch = false;
  for (const dir of [1, -1]) {
    for (let start = 0; start < n; start++) {
      const at = (i: number) => (((start + dir * i) % n) + n) % n;
      if (!ap.every((a, i) => Math.abs(a - aq[at(i)]!) < ANGLE_MATCH)) continue;
      anglesMatch = true;
      // Side i (corner i to i + 1) matches the side between their matches.
      const side = (i: number) => (dir === 1 ? sq[at(i)]! : sq[at(i + 1)]!);
      if (sp.some((s) => s < 1e-12)) continue;
      const k = side(0) / sp[0]!;
      if (!sp.every((s, i) => Math.abs(side(i) / s - k) < RATIO_MATCH * Math.max(1, k))) continue;
      const matches = p.map((c, i) => [c.name, q[at(i)]!.name] as const);
      const congruent = Math.abs(k - 1) < RATIO_MATCH;
      const pairs = matches.map(([a, b]) => `${a} with ${b}`).join(", ");
      const sentence = congruent
        ? `${both} are congruent: the same shape and size, matching ${pairs}`
        : `${both} are similar, ratio ${ratioText(k)}: each side of ${gName} is ${formatMeasure(k)} times as long, matching ${pairs}`;
      return { similar: true, congruent, ratio: k, matches, sentence };
    }
  }
  return {
    similar: false,
    congruent: false,
    sentence: anglesMatch
      ? `${both} aren't similar: their angles match, but their sides aren't in proportion`
      : `${both} aren't similar: their angles are different`,
  };
}
