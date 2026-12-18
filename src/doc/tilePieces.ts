/**
 * The tiles on a mat (roadmap 2.26, Track O step O1): where each one is, what the mat adds up to, how an old
 * count-only set becomes a mat, and the plain changes to a mat's tiles (add, take away, move, rotate, flip).
 * Pure functions of plain data. The board changes a mat only by an `update` of its `pieces` (and `size`), built
 * here, so every change is one checked, undoable command.
 */
import {
  NO_TILES,
  TILES_MAX,
  TILE_PIECES_MAX,
  type TileCounts,
  type TileKind,
  type TilePiece,
  type TileSign,
  type Tiles,
} from "./types";

/**
 * How long an x tile is, in units of the 1 tile: not a whole number, like classroom tiles, so x can't be counted
 * in 1s. A 1 tile is 1 by 1, an x tile 1 by X, an x squared tile X by X.
 */
export const X_LENGTH = 3.6;

/** The size of a tile in tile units, across and down, as it lies. */
export function tileDims(kind: TileKind, turned = false): { readonly w: number; readonly h: number } {
  const [w, h] = kind === "one" ? [1, 1] : kind === "x" ? [X_LENGTH, 1] : [X_LENGTH, X_LENGTH];
  return turned && kind === "x" ? { w: h, h: w } : { w, h };
}

/** Where a tile is: its top left corner and size, in tile units. */
export interface TileRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}
export const pieceRect = (p: TilePiece): TileRect => ({ x: p.x, y: p.y, ...tileDims(p.kind, p.turned) });

/** A tile and its id. */
export interface IdPiece extends TilePiece {
  readonly id: string;
}
/** The tiles of a mat as a list, oldest first (an id starts with the time it was made). */
export function pieceList(pieces: Readonly<Record<string, TilePiece>>): IdPiece[] {
  return Object.keys(pieces)
    .sort()
    .map((id) => ({ id, ...pieces[id]! }));
}

let idCounter = 0;
/** A new tile's id: the time first, so the ids sort in the order the tiles were made; then something to tell two makers apart. */
export function newTileId(): string {
  idCounter = (idCounter + 1) % 1296;
  const rand = Math.floor(Math.random() * 1296)
    .toString(36)
    .padStart(2, "0");
  return `${Date.now().toString(36)}${idCounter.toString(36).padStart(2, "0")}${rand}`;
}

// ---------------------------------------------------------------- counts

const KEY: Record<TileKind, { positive: keyof TileCounts; negative: keyof TileCounts }> = {
  one: { positive: "one", negative: "negOne" },
  x: { positive: "x", negative: "negX" },
  xx: { positive: "xx", negative: "negXx" },
};
export const countKeyOf = (kind: TileKind, sign: TileSign): keyof TileCounts => KEY[kind][sign];

/** How many of each kind and sign there are in these tiles. */
export function countsOfPieces(pieces: readonly TilePiece[]): TileCounts {
  const counts = { ...NO_TILES };
  for (const p of pieces) counts[KEY[p.kind][p.sign]] += 1;
  return counts;
}

/** The mat's area in tile units. */
export const matUnits = (obj: Pick<Tiles, "size" | "unit">) => ({
  w: obj.size.width / obj.unit,
  h: obj.size.height / obj.unit,
});

/** Where an equation mat's = line is, in tile units (halfway across if it was never moved). */
export const equalsAt = (obj: Pick<Tiles, "size" | "unit" | "equalsX">) => obj.equalsX ?? matUnits(obj).w / 2;

/**
 * Where on a mat a tile is: the left or right side of an equation mat; on an area frame, along the top edge, along
 * the left edge, in the corner where the edges meet, or inside. A plain mat has one zone, the left.
 */
export type TileZone = "left" | "right" | "top" | "edge" | "corner" | "inside";

/** Where an area frame's inside begins, in tile units (the factors lie along the edges, above and left of it). */
export const frameCornerOf = (obj: Pick<Tiles, "frameAt">) => obj.frameAt ?? { x: 5, y: 5 };

/** Which zone of the mat a tile is in, by its middle. */
export function zoneOf(
  obj: Pick<Tiles, "matLayout" | "size" | "unit" | "equalsX"> & { readonly frameAt?: Tiles["frameAt"] },
  p: TilePiece,
): TileZone {
  const r = pieceRect(p);
  const [mx, my] = [r.x + r.w / 2, r.y + r.h / 2];
  if (obj.matLayout === "area") {
    const c = frameCornerOf(obj);
    return mx >= c.x ? (my >= c.y ? "inside" : "top") : my >= c.y ? "edge" : "corner";
  }
  if (obj.matLayout !== "equation") return "left";
  return mx < equalsAt(obj) ? "left" : "right";
}

/** The counts on a mat: all of them, or, for an equation mat, each side's (the sides, by zone). */
export function tileCountsOf(obj: Pick<Tiles, "pieces" | "matLayout" | "size" | "unit" | "equalsX">): {
  readonly left: TileCounts;
  readonly right?: TileCounts;
} {
  const all = Object.values(obj.pieces);
  if (obj.matLayout !== "equation") return { left: countsOfPieces(all) };
  return {
    left: countsOfPieces(all.filter((p) => zoneOf(obj, p) === "left")),
    right: countsOfPieces(all.filter((p) => zoneOf(obj, p) === "right")),
  };
}

// ---------------------------------------------------------------- room

/** The room kept clear around a tile put down by the mat itself, so tiles it places don't touch (and don't look like zero pairs). */
export const PLACE_GAP = 0.25;

const overlaps = (a: TileRect, b: TileRect, gap: number) =>
  a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;

/** The bounds of some rectangles, or null for none. */
export function boundsOfRects(rects: readonly TileRect[]): TileRect | null {
  if (!rects.length) return null;
  const x0 = Math.min(...rects.map((r) => r.x));
  const y0 = Math.min(...rects.map((r) => r.y));
  const x1 = Math.max(...rects.map((r) => r.x + r.w));
  const y1 = Math.max(...rects.map((r) => r.y + r.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** The part of a mat a tile may be put in: all of it, or one side of an equation mat. */
export function zoneArea(
  obj: Pick<Tiles, "matLayout" | "size" | "unit" | "equalsX"> & { readonly frameAt?: Tiles["frameAt"] },
  zone: TileZone,
): TileRect {
  const { w, h } = matUnits(obj);
  if (obj.matLayout === "area") {
    const c = frameCornerOf(obj);
    // Tiles added without saying where go inside the frame.
    return zone === "top"
      ? { x: c.x, y: 0, w: w - c.x, h: c.y }
      : zone === "edge"
        ? { x: 0, y: c.y, w: c.x, h: h - c.y }
        : zone === "corner"
          ? { x: 0, y: 0, w: c.x, h: c.y }
          : { x: c.x, y: c.y, w: w - c.x, h: h - c.y };
  }
  if (obj.matLayout !== "equation") return { x: 0, y: 0, w, h };
  const e = equalsAt(obj);
  return zone === "right" ? { x: e, y: 0, w: w - e, h } : { x: 0, y: 0, w: e, h };
}

const STEP = 0.25;
const EDGE = 0.5;

/**
 * The next free spot for a tile: the first place, reading left to right and top to bottom from the zone's top
 * left corner, where it fits inside the zone with a little room round it and touches no other tile. `null` if the
 * zone is full.
 */
export function nextFreeSpot(
  obj: Pick<Tiles, "pieces" | "matLayout" | "size" | "unit" | "equalsX">,
  kind: TileKind,
  zone: TileZone = "left",
  turned = false,
  also: readonly TileRect[] = [],
): { readonly x: number; readonly y: number } | null {
  const area = zoneArea(obj, zone);
  const { w, h } = tileDims(kind, turned);
  const taken = [...Object.values(obj.pieces).map(pieceRect), ...also];
  for (let y = area.y + EDGE; y + h <= area.y + area.h - EDGE + 1e-9; y += STEP)
    for (let x = area.x + EDGE; x + w <= area.x + area.w - EDGE + 1e-9; x += STEP) {
      const at = { x, y, w, h };
      if (!taken.some((t) => overlaps(at, t, PLACE_GAP))) return { x: round(x), y: round(y) };
    }
  return null;
}

/** Tile units to a quarter, so positions are tidy numbers. */
export const round = (n: number) => Math.round(n * 1000) / 1000;

// ---------------------------------------------------------------- building a mat

/** The size a new mat takes, in board units: wide enough for a few x squared tiles side by side. */
export function defaultMatSize(unit: number, matLayout: "plain" | "equation" | "area" = "plain") {
  const w = matLayout === "equation" ? 26 : matLayout === "area" ? 16 : 18;
  return { width: w * unit, height: (matLayout === "area" ? 16 : 12) * unit };
}

/** How many tiles of a kind fit along a row of the tidy matLayout before it wraps (as the old count matLayout did). */
const PER_ROW: Record<TileKind, number> = { one: 10, x: 4, xx: 4 };
const GROUPS: readonly { kind: TileKind; sign: TileSign }[] = [
  { kind: "xx", sign: "positive" },
  { kind: "xx", sign: "negative" },
  { kind: "x", sign: "positive" },
  { kind: "x", sign: "negative" },
  { kind: "one", sign: "positive" },
  { kind: "one", sign: "negative" },
];
const TIDY_GAP = 0.25;

/**
 * Tiles for some counts in tidy rows from a corner: a block for each of the six counts (x squared, x, then 1;
 * the positive tiles above the negative ones), each wrapped in rows, one block under another. The way the old
 * count-only tiles were drawn, so a converted set looks as it did. `idFor` makes each tile's id.
 */
export function tidyPieces(
  counts: TileCounts,
  at: { x: number; y: number },
  idFor: (n: number) => string,
): { pieces: Record<string, TilePiece>; width: number; height: number } {
  const pieces: Record<string, TilePiece> = {};
  let top = 0;
  let width = 0;
  let n = 0;
  for (const g of GROUPS) {
    const count = counts[KEY[g.kind][g.sign]];
    if (!count) continue;
    const { w, h } = tileDims(g.kind);
    for (let i = 0; i < count; i += 1) {
      const col = i % PER_ROW[g.kind];
      const row = Math.floor(i / PER_ROW[g.kind]);
      pieces[idFor(n++)] = {
        kind: g.kind,
        sign: g.sign,
        x: round(at.x + col * (w + TIDY_GAP)),
        y: round(at.y + top + row * (h + TIDY_GAP)),
        turned: false,
      };
    }
    const rows = Math.ceil(count / PER_ROW[g.kind]);
    const cols = Math.min(count, PER_ROW[g.kind]);
    width = Math.max(width, cols * w + (cols - 1) * TIDY_GAP);
    top += rows * h + (rows - 1) * TIDY_GAP + TIDY_GAP * 2;
  }
  return { pieces, width, height: n ? top - TIDY_GAP * 2 : 0 };
}

/** What an old count-only set or mat holds, as `Tiles` reads it. */
export interface OldTiles {
  readonly counts: TileCounts;
  readonly right?: TileCounts;
  readonly unit: number;
}

const MIGRATED_EDGE = 1;
const MIGRATED_SIDE_MIN = { w: 6, h: 3 };
const MIGRATED_GAP = 3;

/**
 * An old count-only set or mat as the new mat (decision 18): the same tiles in tidy rows as they looked, each side
 * of an equation mat in its zone, the mat just big enough. The ids are the same wherever it is worked out (`m1`,
 * `m2`…), so two devices opening the same old board agree and what they write merges.
 */
export function migrateTiles(old: OldTiles): Pick<Tiles, "pieces" | "matLayout" | "size" | "equalsX"> {
  const m = (prefix: string) => (n: number) => `${prefix}${n + 1}`;
  const left = tidyPieces(old.counts, { x: MIGRATED_EDGE, y: MIGRATED_EDGE }, m("ml"));
  if (!old.right) {
    const w = Math.max(left.width + 2 * MIGRATED_EDGE, 8);
    const h = Math.max(left.height + 2 * MIGRATED_EDGE, 4);
    return { pieces: left.pieces, matLayout: "plain", size: { width: w * old.unit, height: h * old.unit } };
  }
  const leftW = Math.max(left.width, MIGRATED_SIDE_MIN.w);
  const equalsX = MIGRATED_EDGE + leftW + MIGRATED_GAP / 2;
  const rightAt = MIGRATED_EDGE + leftW + MIGRATED_GAP;
  const right = tidyPieces(old.right, { x: rightAt, y: MIGRATED_EDGE }, m("mr"));
  const rightW = Math.max(right.width, MIGRATED_SIDE_MIN.w);
  const h = Math.max(left.height, right.height, MIGRATED_SIDE_MIN.h) + 2 * MIGRATED_EDGE;
  return {
    pieces: { ...left.pieces, ...right.pieces },
    matLayout: "equation",
    equalsX,
    size: { width: (rightAt + rightW + MIGRATED_EDGE) * old.unit, height: h * old.unit },
  };
}

// ---------------------------------------------------------------- changing the tiles

/** What a change to a mat's tiles is: the new tiles (and size, if the mat grew), and what to say. */
export interface TileChange {
  readonly pieces: Readonly<Record<string, TilePiece>>;
  readonly size?: { readonly width: number; readonly height: number };
  readonly said: string;
}
export type TileResult = TileChange | { readonly error: string };

type MatShape = Pick<Tiles, "pieces" | "matLayout" | "size" | "unit" | "equalsX" | "frameAt">;

function baseName(kind: TileKind, variable: string) {
  return kind === "xx" ? `${variable} squared` : kind === "x" ? variable : "1";
}
/** "x squared tile", "negative 1 tile", "2 negative n tiles": how a tile is said, in the mat's letter. */
export function nameOf(kind: TileKind, sign: TileSign, count = 1, variable = "x"): string {
  const base = baseName(kind, variable);
  return `${sign === "negative" ? "negative " : ""}${base} ${count === 1 ? "tile" : "tiles"}`;
}
/** The tile as written on it: "+x²", "−x", "+1". */
export function labelOf(kind: TileKind, sign: TileSign, variable = "x"): string {
  const base = kind === "xx" ? `${variable}²` : kind === "x" ? variable : "1";
  return `${sign === "negative" ? "−" : "+"}${base}`;
}

/**
 * `n` more tiles of a kind and sign, each in the next free spot of the zone (the mat grows down if the zone is full),
 * or a plain reason it can't be done. A mat holds at most `TILES_MAX` of each kind and sign.
 */
export function addTiles(
  obj: MatShape & { readonly variable?: string },
  kind: TileKind,
  sign: TileSign,
  n: number,
  zone: TileZone = "left",
): TileResult {
  const v = obj.variable ?? "x";
  if (!Number.isInteger(n) || n < 1) return { error: "Say how many tiles, a whole number." };
  const have = Object.values(obj.pieces).filter((p) => p.kind === kind && p.sign === sign).length;
  if (have + n > TILES_MAX || Object.keys(obj.pieces).length + n > TILE_PIECES_MAX)
    return {
      error: `A mat holds at most ${TILES_MAX} of each kind of tile, so ${nameOf(kind, sign, 2, v)} stay at ${have}.`,
    };
  let current: MatShape = obj;
  const pieces: Record<string, TilePiece> = { ...obj.pieces };
  let size = obj.size;
  for (let i = 0; i < n; i += 1) {
    let spot = nextFreeSpot(current, kind, zone);
    while (!spot) {
      // Full: the mat grows down by a few tiles, and the spot is looked for again.
      size = { width: size.width, height: size.height + 4 * obj.unit };
      current = { ...current, size };
      spot = nextFreeSpot(current, kind, zone);
    }
    pieces[newTileId()] = { kind, sign, x: spot.x, y: spot.y, turned: false };
    current = { ...current, pieces: { ...pieces } };
  }
  return {
    pieces,
    ...(size === obj.size ? {} : { size }),
    said: `Added ${n} ${nameOf(kind, sign, n, v)}`,
  };
}

/**
 * One more tile of a kind and sign put at a place (tile units): what dropping a tile from the tray makes. The same
 * limits as `addTiles`.
 */
export function addTileAt(
  obj: MatShape & { readonly variable?: string },
  tile: TilePiece,
  id = newTileId(),
): TileResult {
  const v = obj.variable ?? "x";
  const have = Object.values(obj.pieces).filter((p) => p.kind === tile.kind && p.sign === tile.sign).length;
  if (have + 1 > TILES_MAX || Object.keys(obj.pieces).length + 1 > TILE_PIECES_MAX)
    return {
      error: `A mat holds at most ${TILES_MAX} of each kind of tile, so ${nameOf(tile.kind, tile.sign, 2, v)} stay at ${have}.`,
    };
  return { pieces: { ...obj.pieces, [id]: tile }, said: `Added 1 ${nameOf(tile.kind, tile.sign, 1, v)}` };
}

/**
 * `n` tiles of a kind and sign taken away, the most recently added first (in the zone, for a side of an equation mat).
 */
export function takeTiles(
  obj: MatShape & { readonly variable?: string },
  kind: TileKind,
  sign: TileSign,
  n: number,
  zone?: TileZone,
): TileResult {
  const v = obj.variable ?? "x";
  if (!Number.isInteger(n) || n < 1) return { error: "Say how many tiles, a whole number." };
  const own = pieceList(obj.pieces).filter(
    (p) => p.kind === kind && p.sign === sign && (zone === undefined || zoneOf(obj, p) === zone),
  );
  if (n > own.length)
    return {
      error: own.length
        ? `There ${own.length === 1 ? "is only 1" : `are only ${own.length}`} ${nameOf(kind, sign, own.length, v)} to take away.`
        : `There are no ${nameOf(kind, sign, 2, v)} to take away.`,
    };
  const pieces = { ...obj.pieces };
  for (const p of own.slice(-n)) delete pieces[p.id];
  return { pieces, said: `Took away ${n} ${nameOf(kind, sign, n, v)}` };
}

/** Which tiles are on which side, as counts: what `reconcile` is given. */
export interface ZoneCounts {
  readonly left: TileCounts;
  readonly right?: TileCounts;
}

/**
 * The mat's tiles made to match some counts (for each side of an equation mat), keeping every tile that still
 * belongs where it is, taking away any surplus (the most recently added first) and putting any new tiles in the next
 * free spots. The one rebuild behind a mat move said by voice and, later, a mat that follows its equation.
 */
export function reconcile(
  obj: MatShape,
  target: ZoneCounts,
): { pieces: Record<string, TilePiece>; size: Tiles["size"] } {
  let pieces: Record<string, TilePiece> = { ...obj.pieces };
  let size = obj.size;
  const zones: [TileZone, TileCounts][] =
    obj.matLayout === "equation"
      ? [
          ["left", target.left],
          ["right", target.right ?? NO_TILES],
        ]
      : [["left", target.left]];
  for (const [zone, counts] of zones) {
    for (const g of GROUPS) {
      const want = counts[KEY[g.kind][g.sign]];
      const have = pieceList(pieces).filter(
        (p) => p.kind === g.kind && p.sign === g.sign && (obj.matLayout !== "equation" || zoneOf(obj, p) === zone),
      );
      if (have.length > want) for (const p of have.slice(want)) delete pieces[p.id];
    }
  }
  for (const [zone, counts] of zones) {
    for (const g of GROUPS) {
      const want = counts[KEY[g.kind][g.sign]];
      const have = pieceList(pieces).filter(
        (p) => p.kind === g.kind && p.sign === g.sign && (obj.matLayout !== "equation" || zoneOf(obj, p) === zone),
      ).length;
      for (let i = have; i < want; i += 1) {
        let spot = nextFreeSpot({ ...obj, pieces, size }, g.kind, zone);
        while (!spot) {
          size = { width: size.width, height: size.height + 4 * obj.unit };
          spot = nextFreeSpot({ ...obj, pieces, size }, g.kind, zone);
        }
        pieces = { ...pieces, [newTileId()]: { kind: g.kind, sign: g.sign, x: spot.x, y: spot.y, turned: false } };
      }
    }
  }
  return { pieces, size };
}

// ---------------------------------------------------------------- zero pairs

/** Whether two tiles touch: they share part of an edge, or overlap (a hair of room is allowed for rounding). */
export function touching(a: TilePiece, b: TilePiece): boolean {
  const r = pieceRect(a);
  const s = pieceRect(b);
  const eps = 0.02;
  const xOverlap = Math.min(r.x + r.w, s.x + s.w) - Math.max(r.x, s.x);
  const yOverlap = Math.min(r.y + r.h, s.y + s.h) - Math.max(r.y, s.y);
  return xOverlap > -eps && yOverlap > -eps && (xOverlap > eps || yOverlap > eps);
}

/** A positive and a negative tile of one kind: ids. */
export type ZeroPair = readonly [positive: string, negative: string];

/**
 * The zero pairs on a mat that touch: a positive and a negative tile of the same kind, each in at most one pair
 * (the closest first). On an equation mat a pair is on one side.
 */
export function touchingZeroPairs(obj: MatShape): ZeroPair[] {
  return pairsOf(obj, (a, b) => touching(a, b));
}

/** Every zero pair there is, touching or not, each tile in one pair, the closest first: what "remove zero pairs" said aloud takes off. */
export function allZeroPairs(obj: MatShape): ZeroPair[] {
  return pairsOf(obj, () => true);
}

function pairsOf(obj: MatShape, ok: (a: TilePiece, b: TilePiece) => boolean): ZeroPair[] {
  const list = pieceList(obj.pieces);
  const candidates: { a: string; b: string; d: number }[] = [];
  for (const a of list) {
    if (a.sign !== "positive") continue;
    for (const b of list) {
      if (b.sign !== "negative" || b.kind !== a.kind || zoneOf(obj, a) !== zoneOf(obj, b) || !ok(a, b)) continue;
      candidates.push({ a: a.id, b: b.id, d: Math.hypot(a.x - b.x, a.y - b.y) });
    }
  }
  candidates.sort((p, q) => p.d - q.d || (p.a + p.b < q.a + q.b ? -1 : 1));
  const used = new Set<string>();
  const out: ZeroPair[] = [];
  for (const c of candidates) {
    if (used.has(c.a) || used.has(c.b)) continue;
    used.add(c.a);
    used.add(c.b);
    out.push([c.a, c.b]);
  }
  return out;
}

/** The mat without these pairs, and what to say. */
export function takePairs(obj: MatShape, pairs: readonly ZeroPair[]): TileResult {
  if (!pairs.length) return { error: "There are no zero pairs to remove." };
  const pieces = { ...obj.pieces };
  for (const [a, b] of pairs) {
    delete pieces[a];
    delete pieces[b];
  }
  return { pieces, said: `Removed ${pairs.length} ${pairs.length === 1 ? "zero pair" : "zero pairs"}` };
}

// ---------------------------------------------------------------- moving, turning, flipping

/** The tiles named, each moved by (dx, dy) tile units. */
export function moveTiles(obj: MatShape, ids: readonly string[], dx: number, dy: number): TileChange {
  const pieces = { ...obj.pieces };
  for (const id of ids) {
    const p = pieces[id];
    if (p) pieces[id] = { ...p, x: round(p.x + dx), y: round(p.y + dy) };
  }
  return { pieces, said: `Moved ${ids.length} ${ids.length === 1 ? "tile" : "tiles"}` };
}

/** The tiles named, each turned a quarter about its middle. A 1 tile and an x squared tile look the same turned, so they stay. */
export function turnTiles(obj: MatShape, ids: readonly string[]): TileResult {
  const pieces = { ...obj.pieces };
  let turned = 0;
  for (const id of ids) {
    const p = pieces[id];
    if (!p || p.kind !== "x") continue;
    const before = pieceRect(p);
    const after = tileDims(p.kind, !p.turned);
    pieces[id] = {
      ...p,
      turned: !p.turned,
      x: round(p.x + (before.w - after.w) / 2),
      y: round(p.y + (before.h - after.h) / 2),
    };
    turned += 1;
  }
  if (!turned) return { error: "Only an x tile turns: a 1 tile and an x squared tile look the same turned." };
  return { pieces, said: `Turned ${turned} ${turned === 1 ? "tile" : "tiles"}` };
}

/** The tiles named, each made positive if it was negative and negative if it was positive. */
export function flipTiles(obj: MatShape, ids: readonly string[], variable = "x"): TileResult {
  const pieces = { ...obj.pieces };
  const flipped: TilePiece[] = [];
  for (const id of ids) {
    const p = pieces[id];
    if (!p) continue;
    pieces[id] = { ...p, sign: p.sign === "positive" ? "negative" : "positive" };
    flipped.push(pieces[id]!);
  }
  if (!flipped.length) return { error: "There is no tile to flip." };
  const first = flipped[0]!;
  return {
    pieces,
    said:
      flipped.length === 1
        ? `Flipped to a ${nameOf(first.kind, first.sign, 1, variable)}`
        : `Flipped ${flipped.length} tiles`,
  };
}

/** The tiles named taken off the mat, and what to say: "2 x tiles taken away". */
export function deleteTiles(obj: MatShape, ids: readonly string[], variable = "x"): TileResult {
  const gone = ids.filter((id) => obj.pieces[id]);
  if (!gone.length) return { error: "There is no tile to take away." };
  const pieces = { ...obj.pieces };
  const kinds = new Map<string, number>();
  for (const id of gone) {
    const p = pieces[id]!;
    kinds.set(`${p.kind}|${p.sign}`, (kinds.get(`${p.kind}|${p.sign}`) ?? 0) + 1);
    delete pieces[id];
  }
  const words = [...kinds].map(([k, count]) => {
    const [kind, sign] = k.split("|") as [TileKind, TileSign];
    return `${count} ${nameOf(kind, sign, count, variable)}`;
  });
  return { pieces, said: `${words.join(" and ")} taken away` };
}

/** The least a mat's area can be, in board units: every tile still on it, with a little room past the farthest. */
export function tilesNeed(obj: Pick<Tiles, "pieces" | "unit">): { readonly width: number; readonly height: number } {
  const b = boundsOfRects(Object.values(obj.pieces).map(pieceRect));
  if (!b) return { width: 4 * obj.unit, height: 3 * obj.unit };
  return { width: (b.x + b.w + EDGE) * obj.unit, height: (b.y + b.h + EDGE) * obj.unit };
}

/** The size of the writing on a tile, in the same units as its `unit`; never under `minFont`. */
export function tileFont(unit: number, minFont = 12) {
  return Math.max(minFont, unit * 0.55);
}
