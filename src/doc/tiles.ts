/**
 * Algebra tiles (roadmap 2.10, Track B; 2.26, Track O): the counts, how they change, how they are said and the
 * equation mat's checked moves. Pure functions of plain data. Where each tile is on a mat, and the changes to a mat's
 * tiles, are in `tilePieces.ts`; the counts here are worked out from them (`tileCountsOf`).
 */
import { formatNumber } from "../math/format";
import { checkStep, phraseText, tilePolynomials } from "../math/solving";
import { tileCountsOf, touchingZeroPairs } from "./tilePieces";
import { TILES_MAX, type TileCounts, type TileKind, type TileSign, type Tiles } from "./types";

export type { TileSign };

/** The six counts, in the order they are drawn and read: x squared, x, then 1; positive before negative. */
export const TILE_GROUPS: readonly {
  readonly kind: TileKind;
  readonly sign: TileSign;
  readonly key: keyof TileCounts;
}[] = [
  { kind: "xx", sign: "positive", key: "xx" },
  { kind: "xx", sign: "negative", key: "negXx" },
  { kind: "x", sign: "positive", key: "x" },
  { kind: "x", sign: "negative", key: "negX" },
  { kind: "one", sign: "positive", key: "one" },
  { kind: "one", sign: "negative", key: "negOne" },
];

/** The side of the 1 tile on a new mat, in board units. */
export const DEFAULT_TILE_UNIT = 28;

/** The key of the count for a kind and sign. */
export function countKey(kind: TileKind, sign: TileSign): keyof TileCounts {
  return TILE_GROUPS.find((g) => g.kind === kind && g.sign === sign)!.key;
}

/** How a tile is named aloud and on a button: "x squared tile", "negative 1 tile". */
export function tileName(kind: TileKind, sign: TileSign, count = 1, variable = "x"): string {
  const base = kind === "xx" ? `${variable} squared` : kind === "x" ? variable : "1";
  const signed = sign === "negative" ? `negative ${base}` : base;
  return `${signed} ${count === 1 ? "tile" : "tiles"}`;
}

/** The text on a tile: "+x²", "−x", "+1". The sign is in the writing as well as the pattern. */
export function tileLabel(kind: TileKind, sign: TileSign, variable = "x"): string {
  const base = kind === "xx" ? `${variable}²` : kind === "x" ? variable : "1";
  return `${sign === "negative" ? "−" : "+"}${base}`;
}

export const totalTiles = (c: TileCounts) => c.one + c.negOne + c.x + c.negX + c.xx + c.negXx;

/**
 * `n` more tiles of a kind and sign (n may be negative to take some away). The new counts, or a plain reason it
 * can't be done. Taking away more than there are is not done by halves: it says how many there are.
 */
export function changeTiles(
  counts: TileCounts,
  kind: TileKind,
  sign: TileSign,
  n: number,
): { readonly counts: TileCounts } | { readonly error: string } {
  const key = countKey(kind, sign);
  const next = counts[key] + n;
  if (!Number.isInteger(n) || n === 0) return { error: "Say how many tiles, a whole number." };
  if (next < 0) {
    const have = counts[key];
    return {
      error: have
        ? `There ${have === 1 ? "is only 1" : `are only ${have}`} ${tileName(kind, sign, have)} to take away.`
        : `There are no ${tileName(kind, sign, 2)} to take away.`,
    };
  }
  if (next > TILES_MAX)
    return {
      error: `A set holds at most ${TILES_MAX} of each kind of tile, so ${tileName(kind, sign, 2)} stay at ${counts[key]}.`,
    };
  return { counts: { ...counts, [key]: next } };
}

/** A positive and a negative tile of one kind cancel (a zero pair): how many pairs there are in these counts. */
export function zeroPairs(counts: TileCounts): number {
  return Math.min(counts.one, counts.negOne) + Math.min(counts.x, counts.negX) + Math.min(counts.xx, counts.negXx);
}

/** The counts with every zero pair taken away: what is left says the same thing. */
export function withoutZeroPairs(counts: TileCounts): TileCounts {
  const one = Math.min(counts.one, counts.negOne);
  const x = Math.min(counts.x, counts.negX);
  const xx = Math.min(counts.xx, counts.negXx);
  return {
    one: counts.one - one,
    negOne: counts.negOne - one,
    x: counts.x - x,
    negX: counts.negX - x,
    xx: counts.xx - xx,
    negXx: counts.negXx - xx,
  };
}

/** What the tiles add up to: the coefficient of x squared, of x, and the number. */
export function tilesValue(counts: TileCounts): { readonly xx: number; readonly x: number; readonly one: number } {
  return { xx: counts.xx - counts.negXx, x: counts.x - counts.negX, one: counts.one - counts.negOne };
}

/** The sum as LaTeX ("x^2+2x-3"), or "0" when it adds up to nothing. */
export function tilesLatex(counts: TileCounts, variable = "x"): string {
  const v = tilesValue(counts);
  let out = "";
  const term = (coef: number, letter: string) => {
    if (!coef) return;
    const size = Math.abs(coef);
    const body = letter ? `${size === 1 ? "" : formatNumber(size)}${letter}` : formatNumber(size);
    out += coef < 0 ? `-${body}` : out ? `+${body}` : body;
  };
  term(v.xx, `${variable}^2`);
  term(v.x, variable);
  term(v.one, "");
  return out || "0";
}

/** The sum in words for a screen reader: "x squared plus 2 x minus 3". */
export function tilesSpoken(counts: TileCounts, variable = "x"): string {
  const v = tilesValue(counts);
  const parts: { neg: boolean; text: string }[] = [];
  const add = (coef: number, word: string) => {
    if (!coef) return;
    const size = Math.abs(coef);
    parts.push({
      neg: coef < 0,
      text: word ? (size === 1 ? word : `${formatNumber(size)} ${word}`) : formatNumber(size),
    });
  };
  add(v.xx, `${variable} squared`);
  add(v.x, variable);
  add(v.one, "");
  if (!parts.length) return "zero";
  return parts
    .map((p, i) => (i === 0 ? (p.neg ? `negative ${p.text}` : p.text) : `${p.neg ? "minus" : "plus"} ${p.text}`))
    .join(" ");
}

/** The sum as plain written text, "x² + 2x − 3" (or "0"): what a mat's top line shows as the tiles change. */
export function tilesText(counts: TileCounts, variable = "x"): string {
  const v = tilesValue(counts);
  const parts: string[] = [];
  const add = (coef: number, body: string) => {
    if (!coef) return;
    const size = Math.abs(coef);
    const term = body ? `${size === 1 ? "" : formatNumber(size)}${body}` : formatNumber(size);
    parts.push(parts.length ? `${coef < 0 ? "−" : "+"} ${term}` : `${coef < 0 ? "−" : ""}${term}`);
  };
  add(v.xx, `${variable}²`);
  add(v.x, variable);
  add(v.one, "");
  return parts.join(" ") || "0";
}

function sideWords(c: TileCounts, variable = "x"): string {
  if (!totalTiles(c)) return "no tiles";
  return TILE_GROUPS.filter((g) => c[g.key] > 0)
    .map((g) => `${c[g.key]} ${tileName(g.kind, g.sign, c[g.key], variable)}`)
    .join(", ");
}

/** Read aloud: what is there, then what it adds up to. An equation mat says each side, then the equation they make. */
export function describeTiles(
  obj: Pick<Tiles, "pieces" | "matLayout" | "size" | "unit" | "equalsX" | "variable">,
  linked?: string,
): string {
  const v = obj.variable ?? "x";
  const { left: c, right: r } = tileCountsOf(obj);
  const pairs = touchingZeroPairs(obj).length;
  const touching = pairs ? [`${pairs} ${pairs === 1 ? "zero pair" : "zero pairs"} touching`] : [];
  if (r) {
    return [
      `Equation mat. Left side: ${sideWords(c, v)}. Right side: ${sideWords(r, v)}`,
      `Together: ${tilesSpoken(c, v)} equals ${tilesSpoken(r, v)}`,
      ...touching,
      ...(linked ? [`Linked to ${linked}`] : []),
    ].join(". ");
  }
  if (!totalTiles(c)) return "Algebra tiles, none yet. Open the tile mode to add tiles, or say “add two x tiles”";
  const groups = TILE_GROUPS.filter((g) => c[g.key] > 0).map(
    (g) => `${c[g.key]} ${tileName(g.kind, g.sign, c[g.key], v)}`,
  );
  return [
    `Algebra tiles: ${groups.join(", ")}`,
    `Equals ${tilesSpoken(c, v)}`,
    ...touching,
    ...(linked ? [`Linked to ${linked}`] : []),
  ].join(". ");
}

// ---------------------------------------------------------------- the equation mat

export interface Mat {
  readonly left: TileCounts;
  readonly right: TileCounts;
}

/** The mat as an equation in x: `x^2+2x-3=4`. Zero pairs cancel in it, so it is what the tiles are worth. */
export function matLatex(mat: Mat, variable = "x"): string {
  return `${tilesLatex(mat.left, variable)}=${tilesLatex(mat.right, variable)}`;
}

/** The tiles for c·x² + a·x + b (whole numbers): positives and negatives, none for a zero. */
export const countsFor = (c: number, a: number, b: number): TileCounts => ({
  xx: Math.max(c, 0),
  negXx: Math.max(-c, 0),
  x: Math.max(a, 0),
  negX: Math.max(-a, 0),
  one: Math.max(b, 0),
  negOne: Math.max(-b, 0),
});

/** The tiles for an equation in x with whole-number coefficients, or why they can't show it. */
export function matFromEquation(latex: string): Mat | { readonly error: string } {
  const read = tilePolynomials(latex);
  if ("error" in read) return read;
  return {
    left: countsFor(read.left.c, read.left.a, read.left.b),
    right: countsFor(read.right.c, read.right.a, read.right.b),
  };
}

export type MatSide = "left" | "right";

export type MatMove =
  /** The same tile on both sides, or taken from both. */
  | {
      readonly kind: "addBoth" | "removeBoth";
      readonly tile: TileKind;
      readonly sign: TileSign;
      readonly count: number;
    }
  /** Every zero pair off each side. */
  | { readonly kind: "zeroPairs" }
  /** Each side shared into this many equal groups, one group kept. */
  | { readonly kind: "split"; readonly groups: number };

const sameCounts = (a: TileCounts, b: TileCounts) => TILE_GROUPS.every((g) => a[g.key] === b[g.key]);

/** Whether the solver agrees that `after` keeps the answers `before` has: the check every move goes through. */
export function checkMat(before: Mat, after: Mat): { readonly ok: true } | { readonly error: string } {
  const check = checkStep(matLatex(before), matLatex(after), "x");
  if (check.kind === "same" || check.kind === "unchanged") return { ok: true };
  return {
    error:
      check.kind === "different"
        ? `That changes the answers, so it isn't kept: ${phraseText(check.message)}`
        : `MathCanvas couldn't check that move: ${phraseText(check.message)}`,
  };
}

/**
 * One move on a mat: the new sides, said in words. Or a plain reason it can't be done, and nothing changes.
 */
export function applyMatMove(mat: Mat, move: MatMove): (Mat & { readonly said: string }) | { readonly error: string } {
  let next: Mat;
  let said: string;
  switch (move.kind) {
    case "addBoth":
    case "removeBoth": {
      const n = move.kind === "addBoth" ? move.count : -move.count;
      const l = changeTiles(mat.left, move.tile, move.sign, n);
      const r = changeTiles(mat.right, move.tile, move.sign, n);
      if ("error" in l || "error" in r) {
        const why = "error" in l ? l.error : (r as { error: string }).error;
        return { error: move.kind === "removeBoth" ? `Both sides need them to take them away. ${why}` : why };
      }
      next = { left: l.counts, right: r.counts };
      const name = tileName(move.tile, move.sign, move.count);
      said = `${move.kind === "addBoth" ? "Added" : "Took away"} ${move.count} ${name} ${move.kind === "addBoth" ? "to" : "from"} both sides`;
      break;
    }
    case "zeroPairs": {
      const pairs = zeroPairs(mat.left) + zeroPairs(mat.right);
      if (!pairs) return { error: "There are no zero pairs to remove." };
      next = { left: withoutZeroPairs(mat.left), right: withoutZeroPairs(mat.right) };
      said = `Removed ${pairs} ${pairs === 1 ? "zero pair" : "zero pairs"}`;
      break;
    }
    case "split": {
      const n = move.groups;
      if (!Number.isInteger(n) || n < 2) return { error: "Say how many equal groups, 2 or more." };
      const half = (c: TileCounts): TileCounts | null => {
        const v = tilesValue(c);
        return v.xx % n || v.x % n || v.one % n ? null : countsFor(v.xx / n, v.x / n, v.one / n);
      };
      const l = half(mat.left);
      const r = half(mat.right);
      if (!l || !r)
        return {
          error: `The tiles can't be shared into ${n} equal groups, because the numbers on the two sides don't all divide by ${n}. Try a different number of groups.`,
        };
      next = { left: l, right: r };
      said = `Shared both sides into ${n} equal groups and kept one group of each`;
      break;
    }
  }
  if (sameCounts(next.left, mat.left) && sameCounts(next.right, mat.right)) return { error: "That changes nothing." };
  // Moves are free on the mat now (the quiet ≠ says when the sides stop matching), and each of these keeps the
  // two sides equal by what it does, so there is no refusal here.
  return { ...next, said };
}

/** What a mat's tiles say, as written text: "x² + 2x − 3", or "2x + 3 = 7" for an equation mat. */
export function matText(mat: Pick<Tiles, "pieces" | "matLayout" | "size" | "unit" | "equalsX" | "variable">): string {
  const counts = tileCountsOf(mat);
  const v = mat.variable ?? "x";
  return counts.right ? `${tilesText(counts.left, v)} = ${tilesText(counts.right, v)}` : tilesText(counts.left, v);
}
