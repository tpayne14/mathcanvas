import { TEXT_SCALES } from "../../settings/settings";

/** The nearest step of the text size list, so a saved value off the list still steps sensibly. */
export function stepScale(current: number, direction: 1 | -1): number {
  const index = TEXT_SCALES.reduce(
    (best, scale, i) => (Math.abs(scale - current) < Math.abs(TEXT_SCALES[best]! - current) ? i : best),
    0,
  );
  return TEXT_SCALES[Math.min(TEXT_SCALES.length - 1, Math.max(0, index + direction))]!;
}
