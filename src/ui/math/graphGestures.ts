import type { Viewport } from "../../doc/types";

/** Where the graph is drawn on screen, in client pixels. */
export interface ScreenBox {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export interface ScreenPoint {
  readonly x: number;
  readonly y: number;
}

export const sameView = (a: Viewport, b: Viewport) =>
  a.xMin === b.xMin && a.xMax === b.xMax && a.yMin === b.yMin && a.yMax === b.yMax;

/** How far in and out a graph's view can go: the narrowest and widest range shown. */
export const MIN_RANGE = 1e-3;
export const MAX_RANGE = 1e6;

/**
 * The view after dragging or pinching a graph: the point that was under `from`
 * on screen is now under `to`, and the view is `scale` times closer (2: twice
 * as close, half the range). Stays between MIN_RANGE and MAX_RANGE.
 */
export function moveView(start: Viewport, box: ScreenBox, from: ScreenPoint, to: ScreenPoint, scale: number): Viewport {
  const xRange = start.xMax - start.xMin;
  const yRange = start.yMax - start.yMin;
  const lowest = Math.max(xRange, yRange) / MAX_RANGE;
  const highest = Math.min(xRange, yRange) / MIN_RANGE;
  const s = Math.min(highest, Math.max(lowest, Number.isFinite(scale) && scale > 0 ? scale : 1));
  const width = Math.max(1, box.width);
  const height = Math.max(1, box.height);
  // The point in the graph that was under `from`.
  const gx = start.xMin + ((from.x - box.left) / width) * xRange;
  const gy = start.yMax - ((from.y - box.top) / height) * yRange;
  const newX = xRange / s;
  const newY = yRange / s;
  const xMin = gx - ((to.x - box.left) / width) * newX;
  const yMax = gy + ((to.y - box.top) / height) * newY;
  return { xMin, xMax: xMin + newX, yMin: yMax - newY, yMax };
}

/** How much one wheel event zooms: a mouse notch about 20%, a touchpad pinch (Ctrl) in finer steps. */
export function wheelScale(deltaY: number, deltaMode: number, ctrlKey: boolean, pageHeight: number): number {
  const pixels = deltaY * (deltaMode === 1 ? 16 : deltaMode === 2 ? pageHeight : 1);
  return Math.exp(-pixels * (ctrlKey ? 0.01 : 0.002));
}

/**
 * Rounds a view to about a thousandth of its range (e.g. to 0.1 when it spans
 * 20), so the View fields and descriptions read "x from -7.2 to 12.8", not the
 * exact place a drag happened to stop.
 */
export function tidyView(view: Viewport): Viewport {
  const round = (value: number, range: number) => {
    const step = 10 ** (Math.floor(Math.log10(range)) - 2);
    const rounded = Math.round(value / step) * step;
    // Clear floating-point dust like 0.30000000000000004.
    return Number(rounded.toPrecision(12));
  };
  const xRange = view.xMax - view.xMin;
  const yRange = view.yMax - view.yMin;
  return {
    xMin: round(view.xMin, xRange),
    xMax: round(view.xMax, xRange),
    yMin: round(view.yMin, yRange),
    yMax: round(view.yMax, yRange),
  };
}
