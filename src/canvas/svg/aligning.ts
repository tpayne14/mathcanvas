/**
 * Objects lining up with each other as they're moved (the owner's request, 1 December 2026): the pure parts.
 * While objects are dragged, their box's left, middle or right snaps to another object's left, middle or right
 * when it comes very close, and the same for top, middle and bottom; a dashed guide shows each line they're
 * lined up on, only while snapped. Nothing pulls from further away.
 */

/** A box in board units. */
export interface Box {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
}

/** A line objects are lined up on: upright at `x` (axis "x") or level at `y` (axis "y"), from `from` to `to`. */
export interface Guide {
  readonly axis: "x" | "y";
  readonly at: number;
  readonly from: number;
  readonly to: number;
}

/** How near, in screen pixels, an edge or middle has to come to another's to snap to it. */
export const ALIGN_REACH_PX = 6;

const lines = (b: Box, axis: "x" | "y") =>
  axis === "x" ? [b.minX, (b.minX + b.maxX) / 2, b.maxX] : [b.minY, (b.minY + b.maxY) / 2, b.maxY];

const shifted = (b: Box, dx: number, dy: number): Box => ({
  minX: b.minX + dx,
  minY: b.minY + dy,
  maxX: b.maxX + dx,
  maxY: b.maxY + dy,
});

/** The smallest change along one axis that lines `moving` up with one of `others`, if one is within `reach`. */
function snapAlong(moving: Box, others: readonly Box[], axis: "x" | "y", reach: number): number | null {
  let best: number | null = null;
  for (const other of others) {
    for (const o of lines(other, axis)) {
      for (const m of lines(moving, axis)) {
        const d = o - m;
        if (Math.abs(d) <= reach && (best === null || Math.abs(d) < Math.abs(best))) best = d;
      }
    }
  }
  return best;
}

/** The guides for what `moving` is lined up on, one per line, each running across all it lines up. */
function guidesFor(moving: Box, others: readonly Box[], axis: "x" | "y"): Guide[] {
  const across = (b: Box) => (axis === "x" ? [b.minY, b.maxY] : [b.minX, b.maxX]);
  const found = new Map<number, { from: number; to: number }>();
  for (const other of others) {
    for (const o of lines(other, axis)) {
      if (!lines(moving, axis).some((m) => Math.abs(o - m) < 0.01)) continue;
      const [a1, a2] = across(moving);
      const [b1, b2] = across(other);
      const key = Math.round(o * 100) / 100;
      const was = found.get(key);
      found.set(key, {
        from: Math.min(a1!, b1!, was?.from ?? Infinity),
        to: Math.max(a2!, b2!, was?.to ?? -Infinity),
      });
    }
  }
  return [...found].map(([at, span]) => ({ axis, at, ...span }));
}

/**
 * A move of `moving` by (dx, dy), lined up with `others` where it comes within `reach` (board units) of
 * them: the move to make instead, and the guides to show. `lock` keeps a Shift + drag on its one direction:
 * the other isn't snapped.
 */
export function alignMove(
  moving: Box,
  others: readonly Box[],
  dx: number,
  dy: number,
  reach: number,
  lock?: "x" | "y",
): { dx: number; dy: number; guides: Guide[] } {
  let box = shifted(moving, dx, dy);
  const sx = lock === "y" ? null : snapAlong(box, others, "x", reach);
  const sy = lock === "x" ? null : snapAlong(box, others, "y", reach);
  const nx = dx + (sx ?? 0);
  const ny = dy + (sy ?? 0);
  box = shifted(moving, nx, ny);
  return {
    dx: nx,
    dy: ny,
    guides: [...(sx !== null ? guidesFor(box, others, "x") : []), ...(sy !== null ? guidesFor(box, others, "y") : [])],
  };
}
