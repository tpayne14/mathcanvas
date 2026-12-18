/**
 * Snapping and settling tiles (roadmap 2.26, Track O step O2): where a tile being moved comes to rest. Pure functions
 * of plain data, in tile units.
 *
 * Decision 5: a tile snaps to a side of another only when the two sides are the same length, flush against each
 * other and end to end (so a 1 tile meets the end of an x tile, an x tile meets the long side of an x squared tile,
 * but a 1 tile does not meet an x tile's long side). Decision 7: a single x tile also turns on its own when
 * turning it gives a matching side that runs the other way.
 */
import { pieceList, pieceRect, round, tileDims, type IdPiece, type TileRect, type TileResult } from "./tilePieces";
import type { TilePiece, Tiles } from "./types";

/** How far (tile units) a tile may be from a matching side and still be drawn to it. */
export const SNAP_RADIUS = 0.9;
/** Lengths this close count as the same (tile units). */
const SAME = 0.02;
/** A turned tile has to be this much nearer (tile units) than a tile that needn't turn, to be turned for it. */
const TURN_COST = 0.15;
/** The finest step positions are searched in (tile units). */
const STEP = 0.25;

type MatShape = Pick<Tiles, "pieces" | "matLayout" | "size" | "unit" | "equalsX">;

/** The side a tile snapped to: a line in tile units, drawn as a highlight and said as a side. */
export interface SnapEdge {
  readonly to: string;
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly side: "left" | "right" | "above" | "below";
}

/** One place a moving group could be drawn to: the shift it takes, a turn of a lone x tile, and the side it meets. */
export interface SnapSpot {
  /** The change to every mover's place (tile units), from where it is now. */
  readonly dx: number;
  readonly dy: number;
  /** The lone mover is turned a quarter first (its middle stays put, then it shifts by dx, dy). */
  readonly turn: boolean;
  /** What stays put when it turns. */
  readonly anchor: TurnAnchor;
  readonly edge: SnapEdge;
  /** How far it is from where the mover is now (tile units). */
  readonly cost: number;
}

const same = (a: number, b: number) => Math.abs(a - b) < SAME;

/** Whether two rectangles share area (touching along an edge is not sharing area). */
export function overlapping(a: TileRect, b: TileRect): boolean {
  return a.x < b.x + b.w - 1e-6 && b.x < a.x + a.w - 1e-6 && a.y < b.y + b.h - 1e-6 && b.y < a.y + a.h - 1e-6;
}

/** Which part of a tile stays put when it turns: its left end, its right end, or its middle. */
export type TurnAnchor = "left" | "right" | "middle";
const ANCHORS: readonly TurnAnchor[] = ["left", "right", "middle"];

/** The rectangle an x tile covers once turned a quarter about an anchor. */
function turnedRect(p: TilePiece, anchor: TurnAnchor = "middle"): TileRect {
  const before = pieceRect(p);
  const after = tileDims(p.kind, !p.turned);
  if (anchor === "middle")
    return { x: before.x + (before.w - after.w) / 2, y: before.y + (before.h - after.h) / 2, ...after };
  return { x: anchor === "left" ? before.x : before.x + before.w - after.w, y: before.y, ...after };
}

/**
 * Every spot a group of tiles could be drawn to against the tiles that stay: for each side of each mover and each
 * side of each stationary tile that is the same length and faces it, the shift that puts them flush with their ends
 * together. A shift that would put any mover over a stationary tile is left out. Sorted nearest first.
 * A lone x tile also gets the same spots turned a quarter.
 */
export function snapSpots(stationary: readonly IdPiece[], moving: readonly IdPiece[]): SnapSpot[] {
  if (!moving.length) return [];
  const rects = (turn: boolean, anchor: TurnAnchor) => moving.map((m) => (turn ? turnedRect(m, anchor) : pieceRect(m)));
  const others = stationary.map((s) => ({ id: s.id, r: pieceRect(s) }));
  const out: SnapSpot[] = [];
  const variants: { turn: boolean; anchor: TurnAnchor }[] = [{ turn: false, anchor: "middle" }];
  if (moving.length === 1 && moving[0]!.kind === "x")
    for (const anchor of ANCHORS) variants.push({ turn: true, anchor });
  for (const { turn, anchor } of variants) {
    const mine = rects(turn, anchor);
    const seen = new Set<string>();
    for (const m of mine) {
      for (const o of others) {
        const t = o.r;
        const cands: { dx: number; dy: number; edge: SnapEdge }[] = [];
        if (same(m.h, t.h)) {
          cands.push({
            dx: t.x - m.w - m.x,
            dy: t.y - m.y,
            edge: { to: o.id, x1: t.x, y1: t.y, x2: t.x, y2: t.y + t.h, side: "right" },
          });
          cands.push({
            dx: t.x + t.w - m.x,
            dy: t.y - m.y,
            edge: { to: o.id, x1: t.x + t.w, y1: t.y, x2: t.x + t.w, y2: t.y + t.h, side: "left" },
          });
        }
        if (same(m.w, t.w)) {
          cands.push({
            dx: t.x - m.x,
            dy: t.y - m.h - m.y,
            edge: { to: o.id, x1: t.x, y1: t.y, x2: t.x + t.w, y2: t.y, side: "below" },
          });
          cands.push({
            dx: t.x - m.x,
            dy: t.y + t.h - m.y,
            edge: { to: o.id, x1: t.x, y1: t.y + t.h, x2: t.x + t.w, y2: t.y + t.h, side: "above" },
          });
        }
        for (const c of cands) {
          const key = `${round(c.dx)}|${round(c.dy)}|${turn}${anchor}|${o.id}|${c.edge.side}`;
          if (seen.has(key)) continue;
          seen.add(key);
          const moved = mine.map((r) => ({ x: r.x + c.dx, y: r.y + c.dy, w: r.w, h: r.h }));
          if (moved.some((r) => others.some((s) => overlapping(r, s.r)))) continue;
          out.push({
            dx: round(c.dx),
            dy: round(c.dy),
            turn,
            anchor,
            edge: c.edge,
            cost: Math.hypot(c.dx, c.dy) + (turn ? TURN_COST : 0),
          });
        }
      }
    }
  }
  return out.sort(
    (a, b) => a.cost - b.cost || a.edge.to.localeCompare(b.edge.to) || a.edge.side.localeCompare(b.edge.side),
  );
}

/** The result of snapping what is being dragged. */
export interface Snapped {
  /** Where each mover is drawn (with a lone x tile turned if it had to be). */
  readonly pieces: Readonly<Record<string, TilePiece>>;
  /** The side it met, when it snapped. */
  readonly edge: SnapEdge | null;
}

/** Applies a spot to the movers: `dx, dy` are from the place a mover covers (turned first, for a turned spot). */
export function applySpot(moving: readonly IdPiece[], spot: SnapSpot): Record<string, TilePiece> {
  const pieces: Record<string, TilePiece> = {};
  for (const m of moving) {
    const { id, ...p } = m;
    const turn = spot.turn && m.kind === "x";
    const from = turn ? turnedRect(m, spot.anchor) : pieceRect(m);
    pieces[id] = { ...p, turned: turn ? !m.turned : m.turned, x: round(from.x + spot.dx), y: round(from.y + spot.dy) };
  }
  return pieces;
}

/**
 * The movers as they would be drawn: the nearest matching side within the snap radius, or where they are.
 * `moving` is where they are now (as dragged, not where they began).
 */
export function snapTiles(stationary: readonly IdPiece[], moving: readonly IdPiece[], radius = SNAP_RADIUS): Snapped {
  const best = snapSpots(stationary, moving).find((s) => s.cost <= radius);
  if (!best) return { pieces: Object.fromEntries(moving.map(({ id, ...p }) => [id, p])), edge: null };
  return { pieces: applySpot(moving, best), edge: best.edge };
}

/** The place a mat's tiles may lie in, in tile units. */
const area = (obj: MatShape): TileRect => ({ x: 0, y: 0, w: obj.size.width / obj.unit, h: obj.size.height / obj.unit });

/**
 * Where a dropped group comes to rest: kept inside the mat, and, if that leaves it over another tile, moved the
 * least that clears them. `null` when there's no room (the caller puts the tiles back).
 */
export function settleTiles(
  obj: MatShape,
  stationary: readonly IdPiece[],
  moving: readonly IdPiece[],
): Record<string, TilePiece> | null {
  if (!moving.length) return {};
  const rects = moving.map(pieceRect);
  const x0 = Math.min(...rects.map((r) => r.x));
  const y0 = Math.min(...rects.map((r) => r.y));
  const x1 = Math.max(...rects.map((r) => r.x + r.w));
  const y1 = Math.max(...rects.map((r) => r.y + r.h));
  const a = area(obj);
  if (x1 - x0 > a.w + 1e-9 || y1 - y0 > a.h + 1e-9) return null;
  const clampX = Math.max(a.x - x0, Math.min(0, a.x + a.w - x1));
  const clampY = Math.max(a.y - y0, Math.min(0, a.y + a.h - y1));
  const others = stationary.map(pieceRect);
  const fits = (dx: number, dy: number) => {
    const at = (r: TileRect): TileRect => ({ ...r, x: r.x + dx, y: r.y + dy });
    if (rects.some((r) => at(r).x < a.x - 1e-9 || at(r).y < a.y - 1e-9)) return false;
    if (rects.some((r) => at(r).x + r.w > a.x + a.w + 1e-9 || at(r).y + r.h > a.y + a.h + 1e-9)) return false;
    return !rects.some((r) => others.some((o) => overlapping(at(r), o)));
  };
  let pick: { dx: number; dy: number } | null = null;
  if (fits(clampX, clampY)) pick = { dx: clampX, dy: clampY };
  else {
    let bestD = Infinity;
    const reach = 10;
    for (let i = -reach / STEP; i <= reach / STEP; i += 1)
      for (let j = -reach / STEP; j <= reach / STEP; j += 1) {
        const dx = clampX + i * STEP;
        const dy = clampY + j * STEP;
        const d = Math.hypot(i, j);
        if (d < bestD && fits(dx, dy)) {
          bestD = d;
          pick = { dx, dy };
        }
      }
  }
  if (!pick) return null;
  const out: Record<string, TilePiece> = {};
  for (const m of moving) {
    const { id, ...p } = m;
    out[id] = { ...p, x: round(m.x + pick.dx), y: round(m.y + pick.dy) };
  }
  return out;
}

/** Whether a tile's middle is on the mat (a tile dropped with its middle off the mat is taken away). */
export function middleOnMat(obj: MatShape, p: TilePiece): boolean {
  const r = pieceRect(p);
  const a = area(obj);
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  return cx >= a.x && cx <= a.x + a.w && cy >= a.y && cy <= a.y + a.h;
}

/**
 * The tiles named turned a quarter each about its middle, then, where that leaves one over another tile or off the
 * mat, moved the least that clears it. A plain reason when there's no room (nothing is turned then).
 */
export function turnTilesClear(obj: MatShape, ids: readonly string[]): TileResult {
  const all = pieceList(obj.pieces);
  const chosen = all.filter((p) => ids.includes(p.id) && p.kind === "x");
  if (!chosen.length) return { error: "Only an x tile turns: a 1 tile and an x squared tile look the same turned." };
  const pieces: Record<string, TilePiece> = { ...obj.pieces };
  const turned: IdPiece[] = [];
  for (const c of chosen) {
    const r = turnedRect(c);
    const next = { ...c, turned: !c.turned, x: round(r.x), y: round(r.y) };
    const rest = pieceList(pieces).filter((p) => p.id !== c.id);
    const settled = settleTiles(obj, rest, [next]);
    if (!settled) return { error: "There isn't room to turn that tile there." };
    pieces[c.id] = settled[c.id]!;
    turned.push(next);
  }
  return { pieces, said: `Turned ${chosen.length} ${chosen.length === 1 ? "tile" : "tiles"}` };
}
