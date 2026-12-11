/**
 * Algebra tiles (roadmap 2.10, Track B step B1): the counts, how they change, how they are laid out and how they are
 * said. Pure functions of plain data. The board changes a set of tiles only by an `update` of its `counts`, built
 * here, so every change is one checked, undoable command.
 */
import { formatNumber } from "../math/format";
import { checkStep, phraseText, tilePolynomials } from "../math/solving";
import { TILES_MAX, type TileCounts, type TileKind, type Tiles } from "./types";

export type TileSign = "positive" | "negative";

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

export const DEFAULT_TILE_UNIT = 28;

/** The key of the count for a kind and sign. */
export function countKey(kind: TileKind, sign: TileSign): keyof TileCounts {
  return TILE_GROUPS.find((g) => g.kind === kind && g.sign === sign)!.key;
}

/** How a tile is named aloud and on a button: "x squared tile", "negative 1 tile". */
export function tileName(kind: TileKind, sign: TileSign, count = 1): string {
  const base = kind === "xx" ? "x squared" : kind === "x" ? "x" : "1";
  const signed = sign === "negative" ? `negative ${base}` : base;
  return `${signed} ${count === 1 ? "tile" : "tiles"}`;
}

/** The text on a tile: "+x²", "−x", "+1". The sign is in the writing as well as the pattern. */
export function tileLabel(kind: TileKind, sign: TileSign): string {
  const base = kind === "xx" ? "x²" : kind === "x" ? "x" : "1";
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
export function tilesLatex(counts: TileCounts): string {
  const v = tilesValue(counts);
  let out = "";
  const term = (coef: number, letter: string) => {
    if (!coef) return;
    const size = Math.abs(coef);
    const body = letter ? `${size === 1 ? "" : formatNumber(size)}${letter}` : formatNumber(size);
    out += coef < 0 ? `-${body}` : out ? `+${body}` : body;
  };
  term(v.xx, "x^2");
  term(v.x, "x");
  term(v.one, "");
  return out || "0";
}

/** The sum in words for a screen reader: "x squared plus 2 x minus 3". */
export function tilesSpoken(counts: TileCounts): string {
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
  add(v.xx, "x squared");
  add(v.x, "x");
  add(v.one, "");
  if (!parts.length) return "zero";
  return parts
    .map((p, i) => (i === 0 ? (p.neg ? `negative ${p.text}` : p.text) : `${p.neg ? "minus" : "plus"} ${p.text}`))
    .join(" ");
}

function sideWords(c: TileCounts): string {
  if (!totalTiles(c)) return "no tiles";
  return TILE_GROUPS.filter((g) => c[g.key] > 0)
    .map((g) => `${c[g.key]} ${tileName(g.kind, g.sign, c[g.key])}`)
    .join(", ");
}

/** Read aloud: what is there, then what it adds up to. A mat says each side, then the equation they make. */
export function describeTiles(obj: Pick<Tiles, "counts" | "right">, linked?: string): string {
  const c = obj.counts;
  if (obj.right) {
    const r = obj.right;
    const pairs = zeroPairs(c) + zeroPairs(r);
    return [
      `Equation mat. Left side: ${sideWords(c)}. Right side: ${sideWords(r)}`,
      `Together: ${tilesSpoken(c)} equals ${tilesSpoken(r)}`,
      ...(pairs ? [`${pairs} ${pairs === 1 ? "zero pair" : "zero pairs"} can be taken away`] : []),
      ...(linked ? [`Linked to ${linked}`] : []),
    ].join(". ");
  }
  if (!totalTiles(c)) return "Algebra tiles, none yet. Add tiles with the Add tile menu";
  const groups = TILE_GROUPS.filter((g) => c[g.key] > 0).map(
    (g) => `${c[g.key]} ${tileName(g.kind, g.sign, c[g.key])}`,
  );
  const pairs = zeroPairs(c);
  return [
    `Algebra tiles: ${groups.join(", ")}`,
    `Together: ${tilesSpoken(c)}`,
    ...(pairs ? [`${pairs} ${pairs === 1 ? "zero pair" : "zero pairs"} can be taken away`] : []),
  ].join(". ");
}

// ---------------------------------------------------------------- the equation mat

export interface Mat {
  readonly left: TileCounts;
  readonly right: TileCounts;
}

/** The mat as an equation in x: `x^2+2x-3=4`. Zero pairs cancel in it, so it is what the tiles are worth. */
export function matLatex(mat: Mat): string {
  return `${tilesLatex(mat.left)}=${tilesLatex(mat.right)}`;
}

const countsFor = (c: number, a: number, b: number): TileCounts => ({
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
 * One move on a mat: the new sides, said in words, once the solver (`checkStep`) has agreed it keeps the same
 * answers. Or a plain reason it can't be done, and nothing changes.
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
  const checked = checkMat(mat, next);
  if ("error" in checked) return checked;
  return { ...next, said };
}

// ---------------------------------------------------------------- layout

/** One tile as drawn, in the object's own units from its top left. */
export interface PlacedTile {
  readonly kind: TileKind;
  readonly sign: TileSign;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** The side of the tiles of this kind in units of the 1 tile: 1 is a square, an x tile is 1 by 3, x squared 3 by 3. */
export const TILE_SIDES: Record<TileKind, { readonly w: number; readonly h: number }> = {
  one: { w: 1, h: 1 },
  x: { w: 3, h: 1 },
  xx: { w: 3, h: 3 },
};

/** How many tiles of a kind fit along a row before it wraps. */
const PER_ROW: Record<TileKind, number> = { one: 10, x: 4, xx: 4 };

/** The gap between tiles, as a part of the 1 tile. */
const GAP = 0.25;
/** The room an empty set takes, so it can be selected and found. */
export const EMPTY_TILES_SIZE = { width: 6, height: 2 };

/** One side's tiles (or one plain set): a block for each of the six counts, from the counts alone. */
function sideLayout(counts: TileCounts, u: number): { tiles: PlacedTile[]; width: number; height: number } {
  const tiles: PlacedTile[] = [];
  let top = 0;
  let width = 0;
  for (const g of TILE_GROUPS) {
    const n = counts[g.key];
    if (!n) continue;
    const side = TILE_SIDES[g.kind];
    const w = side.w * u;
    const h = side.h * u;
    const step = GAP * u;
    for (let i = 0; i < n; i += 1) {
      const col = i % PER_ROW[g.kind];
      const row = Math.floor(i / PER_ROW[g.kind]);
      tiles.push({ kind: g.kind, sign: g.sign, x: col * (w + step), y: top + row * (h + step), width: w, height: h });
    }
    const rows = Math.ceil(n / PER_ROW[g.kind]);
    const cols = Math.min(n, PER_ROW[g.kind]);
    width = Math.max(width, cols * w + (cols - 1) * step);
    top += rows * h + (rows - 1) * step + step * 2;
  }
  return { tiles, width, height: tiles.length ? top - GAP * u * 2 : 0 };
}

/** The room between the two sides of a mat, in 1 tiles, with the equals sign in the middle. */
const MAT_GAP = 3;
/** The least room a mat's side takes, so an empty side can be seen and found. */
const MAT_SIDE_MIN = { width: 3, height: 2 };

/**
 * Where each tile goes: a block for each of the six counts (x squared, x, then 1; the positive tiles above the
 * negative ones), each wrapped in rows, the blocks one under another. From the counts alone, so the same
 * counts always look the same and nothing is placed by hand. A mat (`right` given) lays its left side and its
 * right side next to each other with room for the equals sign between them (`equalsX`).
 */
export function tilesLayout(obj: Pick<Tiles, "counts" | "unit" | "right">): {
  readonly tiles: readonly PlacedTile[];
  readonly width: number;
  readonly height: number;
  readonly equalsX?: number;
} {
  const u = obj.unit;
  const left = sideLayout(obj.counts, u);
  if (!obj.right) {
    if (!left.tiles.length)
      return { tiles: [], width: EMPTY_TILES_SIZE.width * u, height: EMPTY_TILES_SIZE.height * u };
    return left;
  }
  const right = sideLayout(obj.right, u);
  const leftWidth = Math.max(left.width, MAT_SIDE_MIN.width * u);
  const rightWidth = Math.max(right.width, MAT_SIDE_MIN.width * u);
  const shift = leftWidth + MAT_GAP * u;
  return {
    tiles: [...left.tiles, ...right.tiles.map((t) => ({ ...t, x: t.x + shift }))],
    width: shift + rightWidth,
    height: Math.max(left.height, right.height, MAT_SIDE_MIN.height * u),
    equalsX: leftWidth + (MAT_GAP * u) / 2,
  };
}

/** The box a set of tiles takes, from its counts. */
export const tilesSize = (obj: Pick<Tiles, "counts" | "unit" | "right">) => {
  const { width, height } = tilesLayout(obj);
  return { width, height };
};
