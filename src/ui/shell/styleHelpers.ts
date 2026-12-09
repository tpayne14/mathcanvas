/** Small pure helpers for the style controls (StyleControls.tsx). */

export const capital = (s: string) => s[0]!.toUpperCase() + s.slice(1);
export const same = (a: string | null | undefined, b: string | null | undefined) =>
  a?.toLowerCase() === b?.toLowerCase();

/** A soft tint of a stroke color, the fill "Fill" gives (the triangle in the design: blue edge, pale blue inside). */
export function fillFor(stroke: string): string {
  const hex = /^#([0-9a-f]{6})$/i.exec(stroke)?.[1];
  if (!hex) return "#e7f5ff";
  const mix = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16);
    return Math.round(c + (255 - c) * 0.85)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${mix(0)}${mix(2)}${mix(4)}`;
}

/**
 * The patch for choosing a line color: a fill that is the tint of the old color follows it, so a filled
 * shape keeps matching when it's recolored.
 */
export function colorPatch(
  current: { stroke?: string | null; fill?: string | null | undefined },
  stroke: string,
): { stroke: string; fill?: string } {
  const follows = current.fill && current.stroke && same(current.fill, fillFor(current.stroke));
  return follows ? { stroke, fill: fillFor(stroke) } : { stroke };
}

/** The text sizes the bar offers, mapped onto the sizes of textSizes.ts. */
export const TEXT_SIZE_CHOICES = [
  { label: "S", name: "Small", size: 20 },
  { label: "M", name: "Medium", size: 28 },
  { label: "L", name: "Large", size: 36 },
  { label: "XL", name: "Extra large", size: 48 },
] as const;
