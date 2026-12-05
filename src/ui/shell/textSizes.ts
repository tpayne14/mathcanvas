/** The sizes the Text size field offers (and the bar's Bigger and Smaller step through). */
export const FONT_SIZES = [16, 20, 28, 36, 48, 64] as const;

/** The next size up (1) or down (-1) from `size`, which may be a size the list doesn't have. Stays at the ends. */
export function stepFontSize(size: number, direction: 1 | -1): number {
  if (direction === 1) return FONT_SIZES.find((s) => s > size) ?? FONT_SIZES[FONT_SIZES.length - 1] ?? 64;
  return [...FONT_SIZES].reverse().find((s) => s < size) ?? FONT_SIZES[0] ?? 16;
}
