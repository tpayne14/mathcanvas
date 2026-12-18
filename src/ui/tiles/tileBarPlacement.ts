/**
 * Where the tile mode's small bar (Flip, Rotate, Delete) goes (roadmap 2.26, decision 8): in clear space, so it hides
 * no tile, never the tray, the undo and zoom corners or the top line. Pure: boxes in client pixels.
 */
export interface Box {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

const GAP = 8;
const SCAN = 12;

const area = (a: Box, b: Box) => {
  const w = Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left);
  const h = Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top);
  return w > 0 && h > 0 ? w * h : 0;
};

/**
 * The bar's top left corner. It tries below the selection, above, to the right and to the left (each kept inside
 * `within`), then every place inside `within` on a grid; the first that covers nothing in `avoid` (or the selection
 * itself) wins, else the one that covers the least, nearest the selection.
 */
export function placeTileBar(
  selection: Box,
  size: { width: number; height: number },
  within: Box,
  avoid: readonly Box[],
): { left: number; top: number } {
  const minLeft = within.left + GAP;
  const maxLeft = Math.max(minLeft, within.left + within.width - GAP - size.width);
  const minTop = within.top + GAP;
  const maxTop = Math.max(minTop, within.top + within.height - GAP - size.height);
  const clampLeft = (n: number) => Math.min(Math.max(n, minLeft), maxLeft);
  const clampTop = (n: number) => Math.min(Math.max(n, minTop), maxTop);
  const centreLeft = clampLeft(selection.left + (selection.width - size.width) / 2);
  const middleTop = clampTop(selection.top + (selection.height - size.height) / 2);
  const cost = (at: { left: number; top: number }) => {
    const box = { ...at, ...size };
    return avoid.reduce((sum, a) => sum + area(box, a), 0) + area(box, selection);
  };
  const near = [
    { left: centreLeft, top: clampTop(selection.top + selection.height + GAP) },
    { left: centreLeft, top: clampTop(selection.top - GAP - size.height) },
    { left: clampLeft(selection.left + selection.width + GAP), top: middleTop },
    { left: clampLeft(selection.left - GAP - size.width), top: middleTop },
  ];
  const centreOf = (b: { left: number; top: number }) => ({
    x: b.left + size.width / 2 - (selection.left + selection.width / 2),
    y: b.top + size.height / 2 - (selection.top + selection.height / 2),
  });
  let best = near[0]!;
  let bestCost = cost(best);
  const consider = (at: { left: number; top: number }, tieBreak: number) => {
    const c = cost(at);
    if (c < bestCost || (c === bestCost && tieBreak < 0)) {
      best = at;
      bestCost = c;
    }
  };
  for (const at of near.slice(1)) consider(at, 0);
  if (bestCost > 0) {
    let bestDist = Infinity;
    for (let top = minTop; top <= maxTop; top += SCAN)
      for (let left = minLeft; left <= maxLeft; left += SCAN) {
        const at = { left, top };
        const c = cost(at);
        const d = Math.hypot(centreOf(at).x, centreOf(at).y);
        if (c < bestCost || (c === bestCost && d < bestDist)) {
          best = at;
          bestCost = c;
          bestDist = d;
        }
      }
  }
  return { left: Math.round(best.left), top: Math.round(best.top) };
}
