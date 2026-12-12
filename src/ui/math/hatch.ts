/**
 * Hatching, for a region that must be told from a plain shading without its color (a ≠'s: everything but its
 * boundary): diagonal stripes, `HATCH_ON` cells wide in every `HATCH_PERIOD`, darker than a plain fill. A cell is
 * the unit GraphView shades in (`SHADE_CELL` pixels), so the stripes keep their size at any zoom.
 */
export const HATCH_PERIOD = 8;
export const HATCH_ON = 3;
export const HATCH_ALPHA = 0.5;

/** Whether the shading cell at column i, row j is on a stripe of the hatching. */
export function onHatch(i: number, j: number): boolean {
  return (i + j) % HATCH_PERIOD < HATCH_ON;
}
