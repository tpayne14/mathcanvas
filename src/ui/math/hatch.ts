/**
 * Patterns for shading that must be told from a plain fill without its color: diagonal stripes (a ≠: everything
 * but its boundary), cross-hatching (an "and": where all hold) and horizontal lines (an "or": where any holds).
 * Stripes are `HATCH_ON` cells wide in every `HATCH_PERIOD`, darker than a plain fill. A cell is the unit
 * GraphView shades in (`SHADE_CELL` pixels), so the stripes keep their size at any zoom.
 */
export const HATCH_PERIOD = 8;
export const HATCH_ON = 3;
export const HATCH_ALPHA = 0.5;
/** The width of a cross-hatching's lines, thinner so two directions together aren't a fill. */
export const CROSS_ON = 2;

export type Pattern = "diagonal" | "cross" | "horizontal";

/** Whether the shading cell at column i, row j is on a stripe of the diagonal hatching. */
export function onHatch(i: number, j: number): boolean {
  return (i + j) % HATCH_PERIOD < HATCH_ON;
}

/** Whether the cell at column i, row j is on the lines of a pattern. */
export function onPattern(pattern: Pattern, i: number, j: number): boolean {
  switch (pattern) {
    case "diagonal":
      return onHatch(i, j);
    case "cross":
      return (i + j) % HATCH_PERIOD < CROSS_ON || (((i - j) % HATCH_PERIOD) + HATCH_PERIOD) % HATCH_PERIOD < CROSS_ON;
    case "horizontal":
      return j % HATCH_PERIOD < HATCH_ON;
  }
}
