import { niceStep } from "../../math/numberLine";

/**
 * How far apart a graph's numbers and gridlines are, along one axis.
 *
 * Numbers go at the smallest tidy step (1, 2 or 5 × 10ⁿ) that leaves room for
 * them, so zooming in brings in finer numbers as soon as they fit. Light
 * gridlines split each numbered step into 2, 4 or 5 equal parts (still tidy
 * steps) whenever those would be at least GRID_GAP pixels apart on screen, so
 * the space between numbered lines never sits empty for long. With the usual
 * number size, gridlines stay 14 to 40 pixels apart as a graph zooms (they
 * used to spread to 124 before filling in).
 */
export interface AxisSteps {
  /** Numbers, and the darker gridlines under them, this far apart (graph units). */
  readonly label: number;
  /** Gridlines this far apart: the numbers' step, or an even split of it. */
  readonly line: number;
}

/** Light gridlines at least this many pixels apart on screen. */
export const GRID_GAP = 14;

/** A number as JSXGraph writes it on an axis, near enough to measure: "-0.45". */
const written = (n: number) => String(Number(n.toPrecision(6)));

/**
 * Pixels between numbers on an axis whose numbers are `step` apart: about
 * 2.4 numbers' height for short numbers like "−15", more for longer ones like
 * "−0.45" or "−1800", so neighbors never touch. Measured from a number nine
 * steps from 0, so moving the view doesn't change it.
 */
export function labelGap(step: number, textSize: number): number {
  const sample = written(-9 * step);
  // Digits and the minus sign about 0.6 of the text size wide; a decimal point half that.
  const width = [...sample].reduce((sum, c) => sum + (c === "." ? 0.3 : 0.6), 0);
  return textSize * Math.max(2.4, width + 0.6);
}

/** The next tidy step up: 1 → 2 → 5 → 10. */
const nextStep = (step: number) => niceStep(step * 1.01);

/** The first digit of a tidy step: 1, 2 or 5. */
const leading = (step: number) => Math.round(step / 10 ** Math.floor(Math.log10(step) + 1e-9));

/**
 * The steps for one axis drawn `perUnit` board pixels to a graph unit, with
 * numbers `textSize` pixels tall. `screenScale` is how many pixels on screen a
 * board pixel takes (the board's zoom, or how much Interactive graphing
 * enlarges the graph): numbers grow with it, so their step doesn't change, but
 * gridlines fill in between them once they'd be far enough apart on screen.
 */
export function axisSteps(perUnit: number, textSize: number, screenScale = 1): AxisSteps {
  if (!(perUnit > 0) || !Number.isFinite(perUnit) || !(textSize > 0)) return { label: 1, line: 1 };
  let label = niceStep((2.4 * textSize) / perUnit);
  while (label * perUnit < labelGap(label, textSize)) label = nextStep(label);
  // A step of 5 only splits into fifths (halves, 2.5, aren't tidy). Where fifths
  // don't fit yet, numbering every 10 instead, split into fifths, keeps the
  // gridlines from spreading out just as zooming in brings the 5s in. Decided
  // in board pixels, so the board's zoom never changes which numbers show.
  if (leading(label) === 5 && (label / 5) * perUnit < GRID_GAP && ((label * 2) / 5) * perUnit >= GRID_GAP) {
    label = nextStep(label);
  }
  // Split into parts that are tidy steps too: 1 into 5 or 2, 2 into 4 or 2, 5 into 5.
  const parts = { 1: [5, 2], 2: [4, 2], 5: [5] }[leading(label) as 1 | 2 | 5] ?? [];
  const scale = screenScale > 0 && Number.isFinite(screenScale) ? screenScale : 1;
  const split = parts.find((n) => (label / n) * perUnit * scale >= GRID_GAP);
  return { label, line: split ? Number((label / split).toPrecision(12)) : label };
}

/**
 * Where gridlines go from `min` to `max`, every `step`, leaving out the ones
 * on every `skip` (the numbered ones, drawn darker on their own). None if
 * there would be absurdly many.
 */
export function gridLines(min: number, max: number, step: number, skip?: number): number[] {
  if (!(step > 0) || !(max > min) || !Number.isFinite(min) || !Number.isFinite(max)) return [];
  const first = Math.ceil(min / step - 1e-9);
  const last = Math.floor(max / step + 1e-9);
  if (last - first > 2000) return [];
  const lines: number[] = [];
  for (let n = first; n <= last; n++) {
    const at = Number((n * step).toPrecision(12));
    if (skip && Math.abs(at / skip - Math.round(at / skip)) < 1e-6) continue;
    lines.push(at === 0 ? 0 : at);
  }
  return lines;
}
