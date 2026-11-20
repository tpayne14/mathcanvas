import type { Viewport } from "../../doc/types";
import { axisSteps, gridLines } from "./gridSteps";

/**
 * Where a graph's numbers are written along its axes, in board pixels: under
 * the x-axis and to the left of the y-axis, at the step gridSteps works out.
 *
 * An axis panned out of view keeps its numbers: they stay at the nearest edge
 * of the graph (the bottom or top for x, the left or right for y), marked
 * `pinned` so they're drawn lighter. An axis right by an edge has its numbers
 * on its other side, so they're never cut off. Numbers that would run past the
 * edge are left out, and so is 0 (where the axes cross).
 */
export interface AxisNumber {
  readonly axis: "x" | "y";
  readonly value: number;
  /** As written: "−5", "0.5". */
  readonly text: string;
  /** Where it's written: x is its anchor (start, middle or end of the text), y its baseline. */
  readonly x: number;
  readonly y: number;
  readonly anchor: "start" | "middle" | "end";
  /** Its axis is out of view: written at the graph's edge instead, lighter. */
  readonly pinned: boolean;
}

/** About how wide a number is, per pixel of text size: digits and minus signs 0.6, a decimal point 0.3. */
const widthOf = (text: string) => [...text].reduce((sum, c) => sum + (c === "." ? 0.3 : 0.6), 0);
/** How far digits reach above their baseline, per pixel of text size. */
const ASCENT = 0.75;
/** A number is kept at least this far inside the graph's edge (pixels). */
const EDGE = 1;

/** A number as it's written on an axis, with a real minus sign. */
export const written = (n: number) => String(Number(n.toPrecision(10))).replace("-", "−");

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const overlaps = (a: Box, b: Box, gap: number) =>
  a.left < b.right + gap && b.left < a.right + gap && a.top < b.bottom + gap && b.top < a.bottom + gap;

/**
 * The numbers for a graph showing `view` in a box `size` board pixels big,
 * with numbers `textSize` pixels tall, and the size they're drawn at (smaller
 * on a graph too small for them).
 */
export function axisNumbers(
  view: Viewport,
  size: { width: number; height: number },
  textSize: number,
): { numbers: AxisNumber[]; text: number } {
  const { width: w, height: h } = size;
  const spanX = view.xMax - view.xMin;
  const spanY = view.yMax - view.yMin;
  if (!(w > 0 && h > 0 && spanX > 0 && spanY > 0)) return { numbers: [], text: textSize };
  const steps = { x: axisSteps(w / spanX, textSize, 1, w), y: axisSteps(h / spanY, textSize, 1, h) };
  // Both axes' numbers the same size.
  const text = Math.min(steps.x.text, steps.y.text);
  const pad = Math.max(3, text * 0.25);
  const ascent = ASCENT * text;
  const toX = (x: number) => ((x - view.xMin) / spanX) * w;
  const toY = (y: number) => ((view.yMax - y) / spanY) * h;

  const numbers: AxisNumber[] = [];
  const boxes: Box[] = [];

  // Along x: under the x-axis (over it if it's by the bottom edge), or at the bottom or top edge.
  const axisY = toY(0);
  let baseline: number;
  let pinnedX = false;
  if (view.yMin > 0) {
    baseline = h - pad;
    pinnedX = true;
  } else if (view.yMax < 0) {
    baseline = pad + ascent;
    pinnedX = true;
  } else {
    baseline = axisY + pad + ascent;
    if (baseline > h - EDGE) baseline = axisY - pad;
  }
  for (const value of gridLines(view.xMin, view.xMax, steps.x.label)) {
    if (value === 0) continue;
    const label = written(value);
    const half = (widthOf(label) * text) / 2;
    const x = toX(value);
    if (x - half < EDGE || x + half > w - EDGE) continue;
    numbers.push({ axis: "x", value, text: label, x, y: baseline, anchor: "middle", pinned: pinnedX });
    boxes.push({ left: x - half, right: x + half, top: baseline - ascent, bottom: baseline });
  }

  // Along y: left of the y-axis (right of it if it's by the left edge), or at the left or right edge.
  const ys = gridLines(view.yMin, view.yMax, steps.y.label).filter((v) => v !== 0);
  const widest = Math.max(0, ...ys.map((v) => widthOf(written(v)) * text));
  const axisX = toX(0);
  let at: number;
  let anchor: "start" | "end";
  let pinnedY = false;
  if (view.xMin > 0) {
    [at, anchor, pinnedY] = [pad, "start", true];
  } else if (view.xMax < 0) {
    [at, anchor, pinnedY] = [w - pad, "end", true];
  } else if (axisX - pad - widest >= EDGE) {
    [at, anchor] = [axisX - pad, "end"];
  } else {
    [at, anchor] = [axisX + pad, "start"];
  }
  for (const value of ys) {
    const label = written(value);
    const width = widthOf(label) * text;
    const y = toY(value);
    if (y - ascent / 2 < EDGE || y + ascent / 2 > h - EDGE) continue;
    const box = {
      left: anchor === "start" ? at : at - width,
      right: anchor === "start" ? at + width : at,
      top: y - ascent / 2,
      bottom: y + ascent / 2,
    };
    // Where the two axes' numbers meet (in a corner, when both are pinned), the x-axis's are kept.
    if (boxes.some((b) => overlaps(b, box, pad / 2))) continue;
    numbers.push({ axis: "y", value, text: label, x: at, y: y + ascent / 2, anchor, pinned: pinnedY });
  }
  return { numbers, text };
}
