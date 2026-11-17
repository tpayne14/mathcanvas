/**
 * Equations that aren't solved for x or y, like x² + y² = 25: where on a view
 * they hold (to draw them), and whether they're a conic (to describe them).
 */
import type { Viewport } from "../doc/types";

/** The equation's left side minus its right side: 0 exactly on the graph. */
export type Level = (x: number, y: number) => number;

export interface Polylines {
  /** Every piece's points, one after another, with NaN between pieces (as JSXGraph draws them). */
  readonly xs: number[];
  readonly ys: number[];
  readonly pieces: number;
}

/**
 * Traces where `level` is 0 across a view, by marching squares: the view is cut
 * into columns × rows cells, and the curve crosses a cell's edge wherever the
 * level has different signs at its ends. Each crossing is found more exactly
 * along its edge, and the crossings are joined into as few pieces as possible.
 * Where the level jumps from very positive to very negative (a pole, like 1/x
 * at 0) nothing is drawn.
 */
export function traceImplicit(level: Level, view: Viewport, columns: number, rows: number): Polylines {
  const nx = Math.max(1, Math.round(columns)) + 1;
  const ny = Math.max(1, Math.round(rows)) + 1;
  const dx = (view.xMax - view.xMin) / (nx - 1);
  const dy = (view.yMax - view.yMin) / (ny - 1);
  const xAt = (i: number) => view.xMin + i * dx;
  const yAt = (j: number) => view.yMin + j * dy;

  const values = new Float64Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) values[j * nx + i] = level(xAt(i), yAt(j));

  // Each grid edge's crossing, by key: horizontal edges even, vertical ones odd.
  const crossings = new Map<number, { x: number; y: number } | null>();
  const crossing = (key: number): { x: number; y: number } | null => {
    const known = crossings.get(key);
    if (known !== undefined) return known;
    const corner = key >> 1;
    const i = corner % nx;
    const j = (corner - i) / nx;
    const vertical = (key & 1) === 1;
    const [x0, y0] = [xAt(i), yAt(j)];
    const [x1, y1] = vertical ? [x0, yAt(j + 1)] : [xAt(i + 1), y0];
    const found = refine(level, x0, y0, values[corner]!, x1, y1, values[vertical ? corner + nx : corner + 1]!);
    crossings.set(key, found);
    return found;
  };
  const horizontal = (i: number, j: number) => (j * nx + i) * 2;
  const vertical = (i: number, j: number) => (j * nx + i) * 2 + 1;

  // Segments between two edge keys.
  const segments: [number, number][] = [];
  for (let j = 0; j < ny - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const v0 = values[j * nx + i]!;
      const v1 = values[j * nx + i + 1]!;
      const v2 = values[(j + 1) * nx + i + 1]!;
      const v3 = values[(j + 1) * nx + i]!;
      if (!(Number.isFinite(v0) && Number.isFinite(v1) && Number.isFinite(v2) && Number.isFinite(v3))) continue;
      const signs = (v0 > 0 ? 1 : 0) | (v1 > 0 ? 2 : 0) | (v2 > 0 ? 4 : 0) | (v3 > 0 ? 8 : 0);
      if (signs === 0 || signs === 15) continue;
      // Corners go anticlockwise from the bottom left; edge k runs from corner k to corner k + 1.
      const edges = [horizontal(i, j), vertical(i + 1, j), horizontal(i, j + 1), vertical(i, j)] as const;
      const crossed = [0, 1, 2, 3].filter((k) => ((signs >> k) & 1) !== ((signs >> ((k + 1) % 4)) & 1));
      if (crossed.length === 2) {
        segments.push([edges[crossed[0]!]!, edges[crossed[1]!]!]);
        continue;
      }
      // A saddle: all four edges are crossed. The middle decides which corners join up.
      const middle = level(xAt(i) + dx / 2, yAt(j) + dy / 2);
      const middlePositive = middle > 0;
      // Cut off each corner whose sign differs from the middle's.
      const cutOffOdd = (signs === 5) === middlePositive;
      if (cutOffOdd) {
        segments.push([edges[0], edges[1]], [edges[2], edges[3]]);
      } else {
        segments.push([edges[3], edges[0]], [edges[1], edges[2]]);
      }
    }
  }

  // Only segments whose both ends are real crossings (not poles).
  const usable = segments.filter(([a, b]) => crossing(a) && crossing(b));
  const touching = new Map<number, number[]>();
  usable.forEach(([a, b], index) => {
    for (const key of [a, b]) {
      const list = touching.get(key);
      if (list) list.push(index);
      else touching.set(key, [index]);
    }
  });

  const used = new Uint8Array(usable.length);
  const xs: number[] = [];
  const ys: number[] = [];
  let pieces = 0;
  // From a key, keep taking the unused segment that touches it.
  const walk = (from: number): number[] => {
    const keys: number[] = [];
    let at = from;
    for (;;) {
      const next = touching.get(at)?.find((index) => !used[index]);
      if (next === undefined) return keys;
      used[next] = 1;
      const [a, b] = usable[next]!;
      at = a === at ? b : a;
      keys.push(at);
    }
  };
  for (let index = 0; index < usable.length; index++) {
    if (used[index]) continue;
    used[index] = 1;
    const [a, b] = usable[index]!;
    const keys = [...walk(a).reverse(), a, b, ...walk(b)];
    if (pieces) {
      xs.push(Number.NaN);
      ys.push(Number.NaN);
    }
    for (const key of keys) {
      const p = crossing(key)!;
      xs.push(p.x);
      ys.push(p.y);
    }
    pieces++;
  }
  return { xs, ys, pieces };
}

/**
 * Where the level is 0 between two grid points whose levels have different
 * signs: a few steps of regula falsi (Illinois), which stay on the edge. Null
 * if the level is large there instead: a jump across a pole, not a crossing.
 */
function refine(level: Level, x0: number, y0: number, v0: number, x1: number, y1: number, v1: number) {
  let [lo, hi] = [0, 1];
  let [flo, fhi] = [v0, v1];
  let side = 0;
  let t = flo / (flo - fhi);
  let ft = Number.NaN;
  for (let step = 0; step < 4; step++) {
    t = (lo * fhi - hi * flo) / (fhi - flo);
    ft = level(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t);
    if (!Number.isFinite(ft)) return null;
    if (ft === 0) break;
    if (ft > 0 === flo > 0) {
      lo = t;
      flo = ft;
      if (side === -1) fhi /= 2;
      side = -1;
    } else {
      hi = t;
      fhi = ft;
      if (side === 1) flo /= 2;
      side = 1;
    }
  }
  if (Math.abs(ft) > Math.max(Math.abs(v0), Math.abs(v1))) return null;
  return { x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t };
}

/** A conic: a·x² + b·xy + c·y² + d·x + e·y + f = 0. */
export interface Conic {
  readonly a: number;
  readonly b: number;
  readonly c: number;
  readonly d: number;
  readonly e: number;
  readonly f: number;
}

/**
 * The conic an equation is, if it's one: its six numbers come from the level at
 * six points around the origin, and then it has to match the level all over
 * the view. Coefficients too small to matter next to the others become 0.
 */
export function fitConic(level: Level, view: Viewport): Conic | null {
  const f = level(0, 0);
  const [right, left, up, down, corner] = [level(1, 0), level(-1, 0), level(0, 1), level(0, -1), level(1, 1)];
  if (![f, right, left, up, down, corner].every(Number.isFinite)) return null;
  const a = (right + left) / 2 - f;
  const d = (right - left) / 2;
  const c = (up + down) / 2 - f;
  const e = (up - down) / 2;
  const b = corner - a - c - d - e - f;

  // Off the grid lines and away from whole numbers, so sin(πx) and the like can't sneak by.
  const checks: [number, number][] = [
    [0.37, -1.3],
    [-2.71, 0.53],
    [1.9, 2.2],
  ];
  for (let i = 0; i < 6; i++) {
    for (let j = 0; j < 6; j++) {
      checks.push([
        view.xMin + ((i + 0.31) / 6) * (view.xMax - view.xMin),
        view.yMin + ((j + 0.57) / 6) * (view.yMax - view.yMin),
      ]);
    }
  }
  for (const [x, y] of checks) {
    const terms = [a * x * x, b * x * y, c * y * y, d * x, e * y, f];
    const expected = terms.reduce((sum, t) => sum + t, 0);
    const size = terms.reduce((sum, t) => sum + Math.abs(t), 0);
    const actual = level(x, y);
    if (!Number.isFinite(actual) || Math.abs(actual - expected) > 1e-7 * (1 + size + Math.abs(actual))) return null;
  }

  const largest = Math.max(Math.abs(a), Math.abs(b), Math.abs(c), Math.abs(d), Math.abs(e), Math.abs(f));
  const tidy = (n: number) => (Math.abs(n) <= 1e-9 * largest ? 0 : n);
  return { a: tidy(a), b: tidy(b), c: tidy(c), d: tidy(d), e: tidy(e), f: tidy(f) };
}

/** How far (x, y) is from where the level is 0, estimated from the level and its slope there. */
export function distanceToCurve(level: Level, x: number, y: number): number {
  const v = level(x, y);
  if (!Number.isFinite(v)) return Number.POSITIVE_INFINITY;
  if (v === 0) return 0;
  const h = 1e-6 * (1 + Math.abs(x) + Math.abs(y));
  const gx = (level(x + h, y) - level(x - h, y)) / (2 * h);
  const gy = (level(x, y + h) - level(x, y - h)) / (2 * h);
  const slope = Math.hypot(gx, gy);
  return Number.isFinite(slope) && slope > 0 ? Math.abs(v) / slope : Number.POSITIVE_INFINITY;
}
