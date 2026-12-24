/** The plane of a graph question: where the cursor can stand, and turning a press into a point. */
import type { Question } from "../../../../shared/questions";

export type GridWindow = (Question & { type: "graph" })["window"];

/** A round step for this width, so that there are about 20 places across at most: 0.1, 0.2, 0.5, 1, 2, 5, 10… */
export function stepFor(min: number, max: number): number {
  const rough = (max - min) / 20;
  const power = 10 ** Math.floor(Math.log10(rough));
  const unit = [1, 2, 5, 10].find((u) => u * power >= rough - power * 1e-9)!;
  return unit * power;
}

const tidy = (v: number) => Math.round(v * 1e6) / 1e6;

/** The nearest place on the grid, kept inside the window. */
export function snap(window: GridWindow, x: number, y: number): [number, number] {
  const one = (v: number, min: number, max: number) => {
    const step = stepFor(min, max);
    return tidy(Math.min(max, Math.max(min, Math.round(v / step) * step)));
  };
  return [one(x, window.xMin, window.xMax), one(y, window.yMin, window.yMax)];
}

/** One step across (dx) or up (dy). */
export function move(window: GridWindow, [x, y]: [number, number], dx: number, dy: number): [number, number] {
  return snap(window, x + dx * stepFor(window.xMin, window.xMax), y + dy * stepFor(window.yMin, window.yMax));
}

/** Where the cursor starts: the origin, or the middle if the window doesn't hold it. */
export const startAt = (window: GridWindow): [number, number] => snap(window, 0, 0);
