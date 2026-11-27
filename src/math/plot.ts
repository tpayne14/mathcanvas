import type { Viewport } from "../doc/types";

/**
 * Sampling a curve to draw (docs/canvas-plan.md, section 4, step 15): once per screen pixel across the view,
 * split where it isn't defined (√x below 0) and where it jumps (1/x and tan x at their asymptotes), so no
 * line is drawn across a gap. A steep but unbroken curve isn't split: a jump is told from a steep stretch by
 * halving the step between the two samples until the gap either closes (steep) or doesn't (a jump).
 */

/** A curve as runs of points (graph units); each run is drawn as one unbroken line. */
export type Runs = { x: number; y: number }[][];

/** How many times the step across a big gap is halved to tell a jump from a steep stretch. */
const BISECTIONS = 24;

/**
 * Whether `f` jumps between `a` and `b` (a and b's values given), rather than climbing steeply: halving the
 * interval toward the bigger change, the change never gets small. `limit` is a change in y the view would
 * show as a real gap.
 */
function jumps(f: (t: number) => number, a: number, fa: number, b: number, fb: number, limit: number): boolean {
  for (let i = 0; i < BISECTIONS; i++) {
    const m = (a + b) / 2;
    const fm = f(m);
    if (!Number.isFinite(fm)) return true;
    if (Math.abs(fm - fa) >= Math.abs(fb - fm)) {
      b = m;
      fb = fm;
    } else {
      a = m;
      fa = fm;
    }
    if (Math.abs(fb - fa) < limit) return false;
  }
  return true;
}

/**
 * Samples `f` over `from` to `to` at `steps` steps, as runs split where it's undefined or jumps. Values far
 * outside the view (`low` to `high`) are kept to a few views beyond it, so a line off the edge still leaves
 * at the right slope but the numbers stay small.
 */
export function sample(
  f: (t: number) => number,
  from: number,
  to: number,
  steps: number,
  low: number,
  high: number,
): { t: number; v: number }[][] {
  const runs: { t: number; v: number }[][] = [];
  const n = Math.max(2, Math.ceil(steps));
  const span = high - low;
  const clamp = (v: number) => Math.max(low - span * 4, Math.min(high + span * 4, v));
  let run: { t: number; v: number }[] = [];
  let prev: { t: number; v: number } | null = null;
  for (let i = 0; i <= n; i++) {
    const t = from + ((to - from) * i) / n;
    const v = f(t);
    if (!Number.isFinite(v)) {
      if (run.length) runs.push(run);
      run = [];
      prev = null;
      continue;
    }
    // A change bigger than the view itself might be a jump: look closer before drawing across it.
    if (prev && Math.abs(v - prev.v) > span && jumps(f, prev.t, prev.v, t, v, span / 4)) {
      if (run.length) runs.push(run);
      run = [];
    }
    run.push({ t, v: clamp(v) });
    prev = { t, v };
  }
  if (run.length) runs.push(run);
  return runs.filter((r) => r.length > 1 || runs.length === 1);
}

/** y = f(x) across the view, one sample per screen pixel. */
export function plotY(f: (x: number) => number, view: Viewport, pixelsAcross: number): Runs {
  return sample(f, view.xMin, view.xMax, pixelsAcross, view.yMin, view.yMax).map((r) =>
    r.map(({ t, v }) => ({ x: t, y: v })),
  );
}

/** x = g(y) up the view, one sample per screen pixel. */
export function plotX(g: (y: number) => number, view: Viewport, pixelsUp: number): Runs {
  return sample(g, view.yMin, view.yMax, pixelsUp, view.xMin, view.xMax).map((r) =>
    r.map(({ t, v }) => ({ x: v, y: t })),
  );
}

/** Runs from lists of x and y with NaN between them (as `traceImplicit` gives them). */
export function runsFromLists(xs: readonly number[], ys: readonly number[]): Runs {
  const runs: Runs = [];
  let run: { x: number; y: number }[] = [];
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i]!;
    const y = ys[i]!;
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      if (run.length) runs.push(run);
      run = [];
    } else run.push({ x, y });
  }
  if (run.length) runs.push(run);
  return runs;
}
