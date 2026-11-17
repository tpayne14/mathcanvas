/**
 * Arrowheads for a graphed curve where it carries on past the edge of the
 * graph, the way a textbook draws them: a curve that leaves the view (or
 * starts or ends right at its edge) gets an arrow there, pointing out. A curve
 * that ends inside the view (√x at 0) or closes on itself (a circle) gets none.
 * Works in screen pixels, on the points the curve was drawn through.
 */

export interface ScreenPoint {
  readonly x: number;
  readonly y: number;
}

/** An arrowhead's length, and its width either side of the curve, in pixels, at `size` 1. */
export const ARROW_LENGTH = 13;
export const ARROW_HALF_WIDTH = 6;

/** How near the edge an end has to be to count as running off it, in pixels. */
const EDGE = 1.5;

/**
 * Triangles (tip first) for every end of a curve that runs off the view, a box
 * `width` × `height` pixels from (0, 0). `points` are the curve's points in
 * order, with non-finite ones where it breaks into pieces. `size` scales the
 * arrows, for thicker curves.
 */
export function arrowheads(points: readonly ScreenPoint[], width: number, height: number, size = 1): ScreenPoint[][] {
  const arrowLength = ARROW_LENGTH * size;
  const half = ARROW_HALF_WIDTH * size;
  const pieces: ScreenPoint[][] = [[]];
  for (const p of points) {
    if (Number.isFinite(p.x) && Number.isFinite(p.y)) pieces.at(-1)!.push(p);
    else if (pieces.at(-1)!.length) pieces.push([]);
  }
  const inView = (p: ScreenPoint) => p.x >= -EDGE && p.x <= width + EDGE && p.y >= -EDGE && p.y <= height + EDGE;
  const atEdge = (p: ScreenPoint) => p.x <= EDGE || p.x >= width - EDGE || p.y <= EDGE || p.y >= height - EDGE;

  // The arrow at one end of a piece, given from that end inward.
  const arrowAt = (piece: readonly ScreenPoint[]): ScreenPoint[] | null => {
    const first = piece.findIndex(inView);
    if (first < 0) return null;
    let tip: ScreenPoint;
    if (first > 0) tip = leaving(piece[first]!, piece[first - 1]!, width, height);
    else if (atEdge(piece[0]!)) tip = piece[0]!;
    else return null;
    // Point it along the last stretch of the curve, an arrow's length long, so
    // tiny steps in the plotting don't swing it about.
    let back = piece[first]!;
    for (let i = first; i < piece.length; i++) {
      back = piece[i]!;
      if (Math.hypot(back.x - tip.x, back.y - tip.y) >= arrowLength) break;
    }
    const length = Math.hypot(tip.x - back.x, tip.y - back.y);
    if (length < 1) return null;
    const [dx, dy] = [(tip.x - back.x) / length, (tip.y - back.y) / length];
    const base = { x: tip.x - dx * arrowLength, y: tip.y - dy * arrowLength };
    return [tip, { x: base.x - dy * half, y: base.y + dx * half }, { x: base.x + dy * half, y: base.y - dx * half }];
  };

  const arrows: ScreenPoint[][] = [];
  for (const piece of pieces) {
    if (piece.length < 2) continue;
    // A piece that comes back to where it started is a closed curve: no ends.
    const [start, end] = [piece[0]!, piece.at(-1)!];
    if (Math.hypot(start.x - end.x, start.y - end.y) < 0.5 && inView(start)) continue;
    for (const end of [piece, [...piece].reverse()]) {
      const arrow = arrowAt(end);
      if (arrow) arrows.push(arrow);
    }
  }
  return arrows;
}

/** Where the segment from `inside` to `outside` leaves the box. */
function leaving(inside: ScreenPoint, outside: ScreenPoint, width: number, height: number): ScreenPoint {
  const dx = outside.x - inside.x;
  const dy = outside.y - inside.y;
  let t = 1;
  if (outside.x < 0 && dx) t = Math.min(t, (0 - inside.x) / dx);
  if (outside.x > width && dx) t = Math.min(t, (width - inside.x) / dx);
  if (outside.y < 0 && dy) t = Math.min(t, (0 - inside.y) / dy);
  if (outside.y > height && dy) t = Math.min(t, (height - inside.y) / dy);
  t = Math.max(0, t);
  return { x: inside.x + dx * t, y: inside.y + dy * t };
}
