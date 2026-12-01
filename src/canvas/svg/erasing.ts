import type { Freehand, Point } from "../../doc/types";
import { PEN_SIZE_PER_WIDTH, rotatePoint, rotationCenter } from "./drawing";

/**
 * Whether the Eraser's ring, `radius` board units round `center` (on the board), touches a pen drawing as
 * it's drawn: its line, as thick as it's drawn, not the wider area that picks it with the pointer (the
 * owner's report, 1 December 2026: it erased strokes outside the ring).
 */
export function ringTouches(stroke: Freehand, center: Point, radius: number): boolean {
  // The ring's middle in the drawing's own units (from its position, turned back if it's turned).
  let p = { x: center.x - stroke.position.x, y: center.y - stroke.position.y };
  if (stroke.rotation) p = rotatePoint(p, rotationCenter(stroke), -stroke.rotation);
  const reach = radius + (stroke.style.strokeWidth * PEN_SIZE_PER_WIDTH) / 2;
  const pts = stroke.points;
  if (pts.length === 1) return Math.hypot(p.x - pts[0]!.x, p.y - pts[0]!.y) <= reach;
  for (let i = 1; i < pts.length; i++) if (distanceToSegment(p, pts[i - 1]!, pts[i]!) <= reach) return true;
  return false;
}

function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length2 = dx * dx + dy * dy;
  const t = length2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length2)) : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}
