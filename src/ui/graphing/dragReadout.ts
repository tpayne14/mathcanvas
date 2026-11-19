/**
 * The coordinates shown while a piece is dragged in Interactive graphing: what
 * they say (just the point held, when it's one of a line's points), and where
 * they go: beside the piece, never over any of it (its dots, its line, its
 * arrows, its highlight), nor under the pointer or finger, and kept on the graph.
 */
import type { Point, Viewport } from "../../doc/types";
import { formatNumber, formatPair } from "../../math/format";
import { clipLine } from "../../math/pieces";
import { ARROW_HALF_WIDTH, type ScreenPoint } from "../math/arrowheads";
import { partPoint, whereIs, type Part, type Piece } from "./pieceEdits";

// ---------------------------------------------------------------- what it says

/** A piece being dragged: as it was picked up, where it is now, and which part of it is held. */
export interface Held {
  readonly original: Piece;
  readonly current: Piece;
  readonly part: Part;
}

/**
 * The one point being dragged, where it is now: a point, or one end of a line
 * or segment. Null when the whole piece moves (a line by its middle, a ray).
 */
export function heldPoint({ original, current, part }: Held): Point | null {
  switch (current.list) {
    case "plotPoints":
      return partPoint(current, "point");
    case "plotLines":
      return part === "a" || part === "b" ? partPoint(current, part) : null;
    case "shadedRegions":
      return null;
    case "numberLinePieces": {
      const p = current.value;
      if (p.kind === "point") return { x: p.at, y: 0 };
      if (p.kind === "ray" || (part !== "from" && part !== "to")) return null;
      if (original.list !== "numberLinePieces" || original.value.kind !== "segment") return null;
      // Dragged past the other end, the ends swap: the one held is whichever isn't the end left behind.
      const other = part === "from" ? original.value.to : original.value.from;
      return { x: p.from === other ? p.to : p.from, y: 0 };
    }
  }
}

/** What the readout says: "(2, 3)" for the point held, or where the whole piece is ("(0, 0) and (2, 2)"). */
export function readoutText(held: Held): string {
  const point = heldPoint(held);
  if (!point) return whereIs(held.current);
  return held.current.list === "numberLinePieces" ? formatNumber(point.x) : formatPair(point.x, point.y);
}

// ---------------------------------------------------------------- what it mustn't cover

/** Something the readout mustn't cover, in screen pixels: a dot `r` across from its middle, or a stroke `r` either side of a to b. */
export type Shape =
  | { readonly kind: "circle"; readonly at: ScreenPoint; readonly r: number }
  | { readonly kind: "segment"; readonly a: ScreenPoint; readonly b: ScreenPoint; readonly r: number };

/** A box on screen. */
export interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** How the coordinate plane draws pieces (PlanePieces): for its view, with lines this wide (board units). */
export interface PlaneLook {
  readonly kind: "plane";
  readonly view: Viewport;
  readonly lineWidth: number;
}

/**
 * How a number line draws them (NumberLineView): its dots, answer line and
 * numbers (board units), and the values at the two ends of the line, where a
 * ray's arrow is drawn.
 */
export interface NumberLineLook {
  readonly kind: "numberLine";
  readonly dot: number;
  readonly answer: number;
  readonly text: number;
  readonly ends: readonly [number, number];
}

/**
 * A piece as it's drawn while it's held, highlight and all, as shapes on
 * screen: its line or stroke first, then its dots. `toScreen` says where a
 * value is drawn; `k` is screen pixels per board unit.
 */
export function heldShapes(
  piece: Piece,
  look: PlaneLook | NumberLineLook,
  toScreen: (p: Point) => ScreenPoint,
  k: number,
): Shape[] {
  const stroke = (a: ScreenPoint, b: ScreenPoint, r: number): Shape => ({ kind: "segment", a, b, r: r * k });
  if (look.kind === "plane") {
    const circle = (p: Point, r: number): Shape => ({ kind: "circle", at: toScreen(p), r: r * k });
    // A held point's highlight is twice the point's size. A line's own points
    // (closed or open) are smaller than that, so they get the same room.
    const dot = 2 * Math.max(6, look.lineWidth * 1.3);
    switch (piece.list) {
      case "plotPoints":
        return [circle(piece.value, dot)];
      case "plotLines": {
        const { a, b, kind } = piece.value;
        const ends = kind === "segment" ? [a, b] : clipLine(a, b, look.view);
        // The highlight is 3.2 lines wide; a whole line's arrows at the edges are wider still.
        const arrows = kind === "line" ? ARROW_HALF_WIDTH * Math.max(1, look.lineWidth / 3) : 0;
        const width = Math.max(look.lineWidth * 1.6, arrows);
        return [
          ...(ends ? [stroke(toScreen(ends[0]!), toScreen(ends[1]!), width)] : []),
          circle(a, dot),
          circle(b, dot),
        ];
      }
      case "shadedRegions":
        return [circle(piece.value.at, dot)];
      case "numberLinePieces":
        return [];
    }
  }
  if (piece.list !== "numberLinePieces") return [];
  const { dot, answer, text, ends } = look;
  const along = (x: number) => toScreen({ x: Math.min(ends[1], Math.max(ends[0], x)), y: 0 });
  // A dot with its highlight, and the number written above it when the line doesn't label it.
  const label = text * 0.9;
  const dotAt = (x: number): Shape[] => {
    if (x < ends[0] || x > ends[1]) return [];
    const at = along(x);
    const y = at.y - (dot + 5 + label * 0.35) * k;
    const half = label * 1.4 * k;
    return [{ kind: "circle", at, r: dot * 2 * k }, stroke({ x: at.x - half, y }, { x: at.x + half, y }, label * 0.5)];
  };
  // The answer's highlight is 3.2 lines wide; its arrow is a little wider than a dot.
  const width = Math.max(answer * 1.6, dot + 1.5);
  const p = piece.value;
  switch (p.kind) {
    case "point":
      return dotAt(p.at);
    case "segment":
      return [stroke(along(p.from), along(p.to), width), ...dotAt(p.from), ...dotAt(p.to)];
    case "ray":
      return [stroke(along(p.at), along(p.toward === "right" ? ends[1] : ends[0]), width), ...dotAt(p.at)];
  }
}

// ---------------------------------------------------------------- distances

const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));

function distanceToBox(p: ScreenPoint, box: Box): number {
  const dx = Math.max(box.left - p.x, 0, p.x - box.right);
  const dy = Math.max(box.top - p.y, 0, p.y - box.bottom);
  return Math.hypot(dx, dy);
}

function distanceToSegment(p: ScreenPoint, a: ScreenPoint, b: ScreenPoint): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const t = length ? clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / length, 0, 1) : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Whether the segment from a to b goes through the box (Liang–Barsky). */
function crossesBox(a: ScreenPoint, b: ScreenPoint, box: Box): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let low = 0;
  let high = 1;
  const edges: [number, number][] = [
    [-dx, a.x - box.left],
    [dx, box.right - a.x],
    [-dy, a.y - box.top],
    [dy, box.bottom - a.y],
  ];
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return false;
      continue;
    }
    const t = q / p;
    if (p < 0) low = Math.max(low, t);
    else high = Math.min(high, t);
    if (low > high) return false;
  }
  return true;
}

/** How far a box is from a shape's middle (a circle's center, a stroke's line), in pixels: 0 if it's over it. */
export function distanceToShape(box: Box, shape: Shape): number {
  if (shape.kind === "circle") return distanceToBox(shape.at, box);
  const { a, b } = shape;
  if (crossesBox(a, b, box)) return 0;
  const corners = [
    { x: box.left, y: box.top },
    { x: box.right, y: box.top },
    { x: box.right, y: box.bottom },
    { x: box.left, y: box.bottom },
  ];
  return Math.min(distanceToBox(a, box), distanceToBox(b, box), ...corners.map((c) => distanceToSegment(c, a, b)));
}

/** The room between a box and the nearest shape, past each shape's own size and `gap`: below 0 if it covers one. */
function room(box: Box, shapes: readonly Shape[], gap: number): number {
  let least = Number.POSITIVE_INFINITY;
  for (const shape of shapes) least = Math.min(least, distanceToShape(box, shape) - shape.r - gap);
  return least;
}

// ---------------------------------------------------------------- where it goes

/** How far apart the places tried along each way out are, in pixels. */
const STEP = 2;
/** How much farther a less preferred way out may be and still lose, in pixels per place in the order. */
const PREFERENCE = 3;
/** How much farther the side it was on last time may be and still win, so it doesn't hop about as the piece moves. */
const STAY = 12;
/** How much farther it may go to leave the graph's own numbers uncovered, in pixels. */
const AVOID = 60;
/** Clear space kept around everything it mustn't cover, in pixels. */
export const READOUT_GAP = 6;

/**
 * Ways out from the spot labeled, best first: beside a line (its upper side
 * first, or its right for one straight up and down), then straight up, round
 * by sixteenths both ways to straight down.
 */
function directions(along?: ScreenPoint): ScreenPoint[] {
  const out: ScreenPoint[] = [];
  const length = along ? Math.hypot(along.x, along.y) : 0;
  if (along && length > 0) {
    const n = { x: -along.y / length, y: along.x / length };
    const first = n.y < -1e-9 || (Math.abs(n.y) <= 1e-9 && n.x > 0) ? n : { x: -n.x, y: -n.y };
    out.push(first, { x: -first.x, y: -first.y });
  }
  for (let i = 0; i <= 8; i++) {
    for (const sign of i === 0 || i === 8 ? [1] : [1, -1]) {
      const angle = (sign * i * Math.PI) / 8;
      out.push({ x: Math.sin(angle), y: -Math.cos(angle) });
    }
  }
  return out;
}

export interface ReadoutRequest {
  /** The readout's size on screen. */
  readonly size: { readonly width: number; readonly height: number };
  /** The spot it labels: the point held, or the place on a line nearest the pointer. */
  readonly anchor: ScreenPoint;
  /** What it mustn't cover. */
  readonly shapes: readonly Shape[];
  /** Where it has to stay. */
  readonly bounds: Box;
  /** Better left uncovered (the graph's own numbers): it goes clear of these too, unless that's much farther. */
  readonly avoid?: readonly Box[];
  /** Which way the line held runs, if it's a line: the readout goes beside it rather than along it. */
  readonly along?: ScreenPoint;
  /** Clear space kept around every shape, in pixels. */
  readonly gap?: number;
  /** The side it was on last time (`side` from the last placement). */
  readonly side?: number;
}

export interface ReadoutPlace {
  readonly left: number;
  readonly top: number;
  /** Which way out it went, to pass back as `side` next time. */
  readonly side: number;
}

/**
 * Where the readout goes: the nearest place to the spot it labels that's clear
 * of every shape, kept in bounds, trying each way out from the spot and
 * sliding along an edge it meets (so near the edge of the graph it goes to the
 * other side). Ties go to the preferred ways out, and to the side it was on
 * last time. A place that leaves the `avoid` boxes uncovered too wins unless
 * it's much farther. If nowhere is clear, wherever covers least.
 */
export function placeReadout(request: ReadoutRequest): ReadoutPlace {
  const { size, anchor, shapes, bounds, along, avoid = [], gap = READOUT_GAP } = request;
  const { width: w, height: h } = size;
  const kept = (left: number, top: number) => ({
    left: Math.max(bounds.left, Math.min(left, bounds.right - w)),
    top: Math.max(bounds.top, Math.min(top, bounds.bottom - h)),
  });
  const covers = (box: Box) =>
    avoid.some((a) => box.left < a.right && a.left < box.right && box.top < a.bottom && a.top < box.bottom);
  const far = Math.hypot(bounds.right - bounds.left, bounds.bottom - bounds.top) + Math.hypot(w, h);
  type Found = { place: ReadoutPlace; score: number };
  let clear: Found | null = null;
  let neat: Found | null = null;
  let least: { place: ReadoutPlace; room: number } | null = null;
  const better = (found: Found | null, next: Found) => (!found || next.score < found.score ? next : found);
  for (const [side, d] of directions(along).entries()) {
    let last: { left: number; top: number } | null = null;
    let first: number | null = null;
    // From just touching the spot, outward.
    for (let t = (Math.abs(d.x) * w + Math.abs(d.y) * h) / 2; t <= far; t += STEP) {
      const at = kept(anchor.x + d.x * t - w / 2, anchor.y + d.y * t - h / 2);
      // Pinned against the edges: going farther changes nothing.
      if (last && Math.abs(at.left - last.left) < 0.01 && Math.abs(at.top - last.top) < 0.01) break;
      last = at;
      const box = { ...at, right: at.left + w, bottom: at.top + h };
      const free = room(box, shapes, gap);
      if (free < 0) {
        if (first === null && (!least || free > least.room)) least = { place: { ...at, side }, room: free };
        continue;
      }
      const distance = Math.hypot(at.left + w / 2 - anchor.x, at.top + h / 2 - anchor.y);
      const found = {
        place: { ...at, side },
        score: distance + side * PREFERENCE - (side === request.side ? STAY : 0),
      };
      if (first === null) {
        first = t;
        clear = better(clear, found);
      }
      if (!covers(box)) {
        neat = better(neat, found);
        break;
      }
      // Farther along this way, it could leave the numbers uncovered, but not much farther.
      if (t > first + AVOID) break;
    }
  }
  if (neat && (!clear || neat.score <= clear.score + AVOID)) return neat.place;
  return clear?.place ?? least?.place ?? { ...kept(anchor.x - w / 2, anchor.y - h - gap), side: 0 };
}

/**
 * Where the readout goes for a piece held: labeling the point held, or the
 * place on its line nearest the pointer, clear of the piece (see heldShapes)
 * and of the pointer or finger (`pointer`, `r` across).
 */
export function placeHeldReadout(
  held: Held,
  look: PlaneLook | NumberLineLook,
  toScreen: (p: Point) => ScreenPoint,
  k: number,
  pointer: { at: ScreenPoint; r: number },
  request: Pick<ReadoutRequest, "size" | "bounds" | "avoid" | "side">,
): ReadoutPlace {
  const shapes = heldShapes(held.current, look, toScreen, k);
  const point = heldPoint(held);
  // The piece's own line or stroke, if it has one on screen, comes before its dots.
  const line = shapes[0]?.kind === "segment" ? shapes[0] : null;
  const anchor = point
    ? toScreen(point)
    : line
      ? nearestOn(line.a, line.b, pointer.at)
      : shapes[0]?.kind === "circle"
        ? shapes[0].at
        : pointer.at;
  // Beside a line on the plane. On a number line, above it goes first anyway,
  // and below it would be over the line's numbers.
  let along: ScreenPoint | undefined;
  if (held.current.list === "plotLines") {
    const [p, q] = [toScreen(held.current.value.a), toScreen(held.current.value.b)];
    along = { x: q.x - p.x, y: q.y - p.y };
  }
  return placeReadout({
    ...request,
    anchor,
    along,
    shapes: [...shapes, { kind: "circle", at: pointer.at, r: pointer.r }],
  });
}

/** The point on the segment from a to b nearest p. */
function nearestOn(a: ScreenPoint, b: ScreenPoint, p: ScreenPoint): ScreenPoint {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const t = length ? clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / length, 0, 1) : 0;
  return { x: a.x + t * dx, y: a.y + t * dy };
}
