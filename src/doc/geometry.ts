import type { Point, Size } from "./types";

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function boundsOfPoints(points: readonly Point[]): Bounds {
  if (points.length === 0) return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  return { minX, minY, maxX, maxY };
}

export function sizeOfPoints(points: readonly Point[]): Size {
  const b = boundsOfPoints(points);
  return { width: b.maxX - b.minX, height: b.maxY - b.minY };
}

/**
 * Scales a relative path so its bounding box becomes `size`. A flat dimension
 * (all points on one line) stays flat, since there is nothing to stretch.
 */
export function scalePoints(points: readonly Point[], size: Size): Point[] {
  const current = sizeOfPoints(points);
  const sx = current.width === 0 ? 1 : size.width / current.width;
  const sy = current.height === 0 ? 1 : size.height / current.height;
  return points.map((p) => ({ x: p.x * sx, y: p.y * sy }));
}

/** Rounds for display and speech: whole numbers unless the value is small. */
export function roundForDisplay(n: number): number {
  return Math.abs(n) >= 10 ? Math.round(n) : Math.round(n * 10) / 10;
}

export function formatPoint(p: Point): string {
  return `(${roundForDisplay(p.x)}, ${roundForDisplay(p.y)})`;
}

const DIRECTIONS = ["right", "down-right", "down", "down-left", "left", "up-left", "up", "up-right"] as const;

/** Compass-style direction in screen terms (y grows downward). */
export function directionName(dx: number, dy: number): string {
  if (dx === 0 && dy === 0) return "nowhere";
  const angle = Math.atan2(dy, dx); // 0 = right, positive = clockwise on screen
  const sector = Math.round(angle / (Math.PI / 4));
  return DIRECTIONS[(sector + 8) % 8] ?? "right";
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}
