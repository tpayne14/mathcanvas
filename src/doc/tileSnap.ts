/**
 * Snapping and settling tiles (roadmap 2.26, Track O step O2): where a tile being moved comes to rest. Pure functions
 * of plain data, in tile units.
 *
 * Decision 5: a tile snaps to a side of another only when the two sides are the same length, flush against each
 * other and end to end (so a 1 tile meets the end of an x tile, an x tile meets the long side of an x squared tile,
 * but a 1 tile does not meet an x tile's long side). Decision 7: a single x tile also turns on its own when
 * turning it gives a matching side that runs the other way.
 */
import {
  nameOf,
  pieceList,
  pieceRect,
  round,
  tileDims,
  zoneArea,
  type IdPiece,
  type TileRect,
  type TileResult,
  type TileZone,
} from "./tilePieces";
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

/** A place to put tiles down (pick up and place): a spot against a side, or an open place on a coarse grid. */
export type PlaceSpot = Omit<SnapSpot, "edge"> & { readonly edge: SnapEdge | null };

/** The result of snapping what is being dragged. */
export interface Snapped {
  /** Where each mover is drawn (with a lone x tile turned if it had to be). */
  readonly pieces: Readonly<Record<string, TilePiece>>;
  /** The side it met, when it snapped. */
  readonly edge: SnapEdge | null;
}

/** Applies a spot to the movers: `dx, dy` are from the place a mover covers (turned first, for a turned spot). */
export function applySpot(moving: readonly IdPiece[], spot: PlaceSpot): Record<string, TilePiece> {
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

// ---------------------------------------------------------------- pick up and place (no pointer)

/** The grid open places are offered on (tile units), and the most places offered at once. */
const GRID = 2;
const MAX_SPOTS = 24;
const MAX_SIDE_SPOTS = 16;
const EDGE = 0.5;

/** The rectangles the movers would cover at a spot. */
function rectsAt(moving: readonly IdPiece[], spot: PlaceSpot): TileRect[] {
  return moving.map((m) => {
    const r = spot.turn && m.kind === "x" ? turnedRect(m, spot.anchor) : pieceRect(m);
    return { x: r.x + spot.dx, y: r.y + spot.dy, w: r.w, h: r.h };
  });
}

/**
 * Where tiles picked up could be put down: every spot flush against a side of the same length that fits on the mat
 * (a lone x tile also turned), and open places on a coarse grid, nearest first (a side spot before an open place at
 * the same distance), at most 24. Where they are now is not offered.
 */
export function pickUpSpots(obj: MatShape, ids: readonly string[]): PlaceSpot[] {
  const all = pieceList(obj.pieces);
  const moving = all.filter((p) => ids.includes(p.id));
  if (!moving.length) return [];
  const stationary = all.filter((p) => !ids.includes(p.id));
  const a = area(obj);
  const others = stationary.map(pieceRect);
  const inside = (rs: readonly TileRect[]) =>
    rs.every(
      (r) => r.x >= a.x - 1e-9 && r.y >= a.y - 1e-9 && r.x + r.w <= a.x + a.w + 1e-9 && r.y + r.h <= a.y + a.h + 1e-9,
    );
  const seen = new Set<string>();
  const side: PlaceSpot[] = [];
  for (const s of snapSpots(stationary, moving)) {
    if (!s.turn && Math.abs(s.dx) < 0.01 && Math.abs(s.dy) < 0.01) continue;
    if (!inside(rectsAt(moving, s))) continue;
    const key = `${s.dx}|${s.dy}|${s.turn}${s.anchor}`;
    if (seen.has(key)) continue;
    seen.add(key);
    side.push(s);
  }
  const rects = moving.map(pieceRect);
  const x0 = Math.min(...rects.map((r) => r.x));
  const y0 = Math.min(...rects.map((r) => r.y));
  const x1 = Math.max(...rects.map((r) => r.x + r.w));
  const y1 = Math.max(...rects.map((r) => r.y + r.h));
  const free: PlaceSpot[] = [];
  // Open places are a group's width and height apart (and at least GRID), so their outlines don't pile up.
  const stepX = Math.max(GRID, Math.ceil((x1 - x0 + 0.5) * 2) / 2);
  const stepY = Math.max(GRID, Math.ceil((y1 - y0 + 0.5) * 2) / 2);
  for (let gy = a.y + EDGE; gy + (y1 - y0) <= a.y + a.h - EDGE + 1e-9; gy += stepY)
    for (let gx = a.x + EDGE; gx + (x1 - x0) <= a.x + a.w - EDGE + 1e-9; gx += stepX) {
      const spot: PlaceSpot = {
        dx: round(gx - x0),
        dy: round(gy - y0),
        turn: false,
        anchor: "middle",
        edge: null,
        cost: 0,
      };
      if (Math.abs(spot.dx) < 0.01 && Math.abs(spot.dy) < 0.01) continue;
      const at = rectsAt(moving, spot);
      if (!inside(at) || at.some((r) => others.some((o) => overlapping(r, o)))) continue;
      free.push({ ...spot, cost: Math.hypot(spot.dx, spot.dy) });
    }
  free.sort((p, q) => p.cost - q.cost);
  const keepSide = side.slice(0, MAX_SIDE_SPOTS);
  const picked = [...keepSide, ...free.slice(0, Math.max(0, MAX_SPOTS - keepSide.length))];
  return picked.sort((p, q) => p.cost - q.cost || (p.edge ? -1 : 0) - (q.edge ? -1 : 0));
}

const SIDE_WORDS: Record<SnapEdge["side"], string> = {
  // The side of the tile put down that meets the other: its right side meets, so it lies to the other's left.
  right: "on its left",
  left: "on its right",
  below: "above it",
  above: "below it",
};

/** What a spot is, in words: "next to the x squared tile, on its left", or "an open place, 3 across and 2 down". */
export function describeSpot(
  obj: Pick<Tiles, "pieces" | "variable" | "unit">,
  moving: readonly IdPiece[],
  spot: PlaceSpot,
): string {
  if (spot.edge) {
    const t = obj.pieces[spot.edge.to];
    const name = t ? nameOf(t.kind, t.sign, 1, obj.variable ?? "x") : "tile";
    return `next to the ${name}, ${SIDE_WORDS[spot.edge.side]}${spot.turn ? ", turned" : ""}`;
  }
  const r = rectsAt(moving, spot)[0]!;
  return `an open place, ${Math.floor(r.x / GRID) + 1} across and ${Math.floor(r.y / GRID) + 1} down`;
}

/** The tiles named moved by a spot, as the whole mat's tiles. */
export function placeAt(obj: MatShape, ids: readonly string[], spot: PlaceSpot): Record<string, TilePiece> | null {
  const all = pieceList(obj.pieces);
  const moving = all.filter((p) => ids.includes(p.id));
  const stationary = all.filter((p) => !ids.includes(p.id));
  const placed = Object.entries(applySpot(moving, spot)).map(([id, p]) => ({ id, ...p }));
  const settled = settleTiles(obj, stationary, placed);
  return settled ? { ...obj.pieces, ...settled } : null;
}

/** Which side of the other tile a spoken move names. */
export type NextSide = "left" | "right" | "above" | "below";

/**
 * One tile moved next to another (by voice: "move the x tile next to the x squared tile"): the nearest spot on a
 * matching side of the target, on the named side if one is named. A plain reason when no side matches.
 */
export function moveNextTo(
  obj: MatShape & { readonly variable?: string },
  id: string,
  targetId: string,
  on?: NextSide,
): TileResult {
  const v = obj.variable ?? "x";
  const all = pieceList(obj.pieces);
  const mover = all.find((p) => p.id === id);
  const target = all.find((p) => p.id === targetId);
  if (!mover || !target) return { error: "I can't find those tiles." };
  const a = area(obj);
  const want: Record<NextSide, SnapEdge["side"]> = { left: "right", right: "left", above: "below", below: "above" };
  const spots = snapSpots(
    all.filter((p) => p.id !== id),
    [mover],
  ).filter((s) => {
    if (s.edge.to !== targetId || (on && s.edge.side !== want[on])) return false;
    return rectsAt([mover], s).every(
      (r) => r.x >= -1e-9 && r.y >= -1e-9 && r.x + r.w <= a.w + 1e-9 && r.y + r.h <= a.h + 1e-9,
    );
  });
  const best = spots[0];
  const names = `${nameOf(mover.kind, mover.sign, 1, v)} and the ${nameOf(target.kind, target.sign, 1, v)}`;
  if (!best)
    return {
      error: on
        ? `There is no room for the ${nameOf(mover.kind, mover.sign, 1, v)} on the ${on} of the ${nameOf(target.kind, target.sign, 1, v)}, or their sides are not the same length.`
        : `The sides of the ${names} are not the same length, or there is no room.`,
    };
  const settled = placeAt(obj, [id], best);
  if (!settled) return { error: "There is no room there." };
  return {
    pieces: settled,
    said: `Moved the ${nameOf(mover.kind, mover.sign, 1, v)}, next to the ${nameOf(target.kind, target.sign, 1, v)}${best.turn ? ", turned" : ""}`,
  };
}

/**
 * Tiles moved to one side of the mat (by voice: "put the negative 1 tile on the right side"): the first open place in
 * that side's zone on an equation mat, or its left or right half on a plain mat, reading from the top left.
 */
export function moveToSide(
  obj: MatShape & { readonly variable?: string },
  ids: readonly string[],
  zone: TileZone,
): TileResult {
  const v = obj.variable ?? "x";
  const all = pieceList(obj.pieces);
  const moving = all.filter((p) => ids.includes(p.id));
  if (!moving.length) return { error: "There is no tile to move." };
  const stationary = all.filter((p) => !ids.includes(p.id));
  const whole = area(obj);
  const region: TileRect =
    obj.matLayout === "equation" || obj.matLayout === "area"
      ? zoneArea(obj, zone)
      : zone === "left"
        ? { x: 0, y: 0, w: whole.w / 2, h: whole.h }
        : { x: whole.w / 2, y: 0, w: whole.w / 2, h: whole.h };
  const place =
    zone === "top"
      ? "on the top edge"
      : zone === "edge"
        ? "on the left edge"
        : zone === "inside"
          ? "inside the frame"
          : `to the ${zone} side`;
  const rects = moving.map(pieceRect);
  const x0 = Math.min(...rects.map((r) => r.x));
  const y0 = Math.min(...rects.map((r) => r.y));
  const bw = Math.max(...rects.map((r) => r.x + r.w)) - x0;
  const bh = Math.max(...rects.map((r) => r.y + r.h)) - y0;
  const others = stationary.map(pieceRect);
  const clear = 0.25;
  for (let y = region.y + EDGE; y + bh <= region.y + region.h - EDGE + 1e-9; y += STEP)
    for (let x = region.x + EDGE; x + bw <= region.x + region.w - EDGE + 1e-9; x += STEP) {
      const spot: PlaceSpot = {
        dx: round(x - x0),
        dy: round(y - y0),
        turn: false,
        anchor: "middle",
        edge: null,
        cost: 0,
      };
      const at = rectsAt(moving, spot);
      const grown = at.map((r) => ({ x: r.x - clear, y: r.y - clear, w: r.w + 2 * clear, h: r.h + 2 * clear }));
      if (grown.some((r) => others.some((o) => overlapping(r, o)))) continue;
      const placed = placeAt(obj, ids, spot);
      if (!placed) continue;
      const first = moving[0]!;
      const what = moving.length === 1 ? `the ${nameOf(first.kind, first.sign, 1, v)}` : `${moving.length} tiles`;
      return { pieces: placed, said: `Moved ${what} ${place}` };
    }
  return { error: `There is no room ${place}.` };
}
