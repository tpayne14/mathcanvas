/** A box on screen, in client pixels. */
export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

const overlap = (a: Box, b: Box) => {
  const w = Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left);
  const h = Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top);
  return w > 0 && h > 0 ? w * h : 0;
};

/**
 * Where a small panel goes beside a box being typed in so it covers no floating bar (the owner, 17 December 2026, T48:
 * the Keyboard button covered the formula's edit menu). It tries below the box, above it, to its right and to its
 * left, each kept on screen and above `bottomLimit` (the top of the keyboard); the first that touches no bar wins,
 * else the one that covers the least.
 */
export function placeClear(
  size: { width: number; height: number },
  field: Box,
  avoid: readonly Box[],
  viewport: { width: number; height: number },
  bottomLimit: number,
  gap = 8,
): { left: number; top: number } {
  const clampLeft = (left: number) => Math.max(gap, Math.min(left, viewport.width - gap - size.width));
  const candidates = [
    { left: clampLeft(field.left), top: field.top + field.height + gap },
    { left: clampLeft(field.left), top: field.top - gap - size.height },
    { left: clampLeft(field.left + field.width + gap), top: field.top },
    { left: clampLeft(field.left - gap - size.width), top: field.top },
  ];
  let best = candidates[0]!;
  let bestCost = Infinity;
  for (const c of candidates) {
    const box = { ...c, ...size };
    // Off the screen or under the keyboard costs more than any bar.
    const off = c.top < gap || c.top + size.height > bottomLimit ? 1e9 : 0;
    // Over the box being typed in is as bad as over a bar.
    const cost = off + avoid.reduce((sum, a) => sum + overlap(box, a), 0) + overlap(box, field);
    if (cost < bestCost) {
      best = c;
      bestCost = cost;
      if (cost === 0) break;
    }
  }
  return { left: Math.round(best.left), top: Math.round(Math.max(gap, best.top)) };
}
