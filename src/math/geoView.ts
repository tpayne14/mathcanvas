/**
 * Keeping a geometry's shapes in view as they change: when a typed length or
 * a scale factor makes them bigger or smaller, the view zooms by as much, so
 * they always take up the same share of it. Pure.
 */
import type { Geometry, Size } from "../doc/types";
import { isGuide, type GeoContent } from "./geoEdits";
import { figurePoints, pointsById } from "./geoMeasure";

export type GeoView = Pick<Geometry, "center" | "unit">;

/** How far a geometry's view can zoom out and in (board units per unit): as far as its gridlines have steps for. */
export const VIEW_UNIT_MIN = 0.05;
export const VIEW_UNIT_MAX = 3200;

export const clampUnit = (unit: number) => Math.min(VIEW_UNIT_MAX, Math.max(VIEW_UNIT_MIN, unit));

export interface Extent {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
}

/** The box around everything drawn, in the geometry's units: each point (not guides) and every circle's whole round. */
export function contentExtent(content: GeoContent): Extent | null {
  const byId = pointsById(content);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const figure of content.figures) {
    const r = figure.type === "circle" ? figure.radius : 0;
    for (const p of figurePoints(figure, byId)) {
      if (isGuide(p)) continue;
      minX = Math.min(minX, p.x - r);
      minY = Math.min(minY, p.y - r);
      maxX = Math.max(maxX, p.x + r);
      maxY = Math.max(maxY, p.y + r);
    }
  }
  return Number.isFinite(minX) ? { minX, minY, maxX, maxY } : null;
}

/** How much of the view (as a share of its width or height, whichever is more) an extent takes, per unit of zoom. */
const share = (e: Extent, size: Size) => Math.max((e.maxX - e.minX) / size.width, (e.maxY - e.minY) / size.height);

const middleOf = (e: Extent) => ({ x: (e.minX + e.maxX) / 2, y: (e.minY + e.maxY) / 2 });

/** Room kept clear around the shapes when the view has to move to show them, as a share of the view. */
const MARGIN = 0.08;

/** Whether all of `e` is in the view, `margin` (a share of it) in from its edges. */
function inside(e: Extent, view: GeoView, size: Size, margin: number): boolean {
  const halfW = (size.width / 2 / view.unit) * (1 - 2 * margin);
  const halfH = (size.height / 2 / view.unit) * (1 - 2 * margin);
  return (
    e.minX >= view.center.x - halfW - 1e-9 &&
    e.maxX <= view.center.x + halfW + 1e-9 &&
    e.minY >= view.center.y - halfH - 1e-9 &&
    e.maxY <= view.center.y + halfH + 1e-9
  );
}

/** The view zoomed out (never in) and moved as little as it takes to show all of `e`, or null if it already does. */
function contain(e: Extent, view: GeoView, size: Size): GeoView | null {
  if (inside(e, view, size, MARGIN)) return null;
  const room = 1 - 2 * MARGIN;
  const w = e.maxX - e.minX;
  const h = e.maxY - e.minY;
  const unit = clampUnit(
    Math.min(view.unit, (room * size.width) / Math.max(w, 1e-9), (room * size.height) / Math.max(h, 1e-9)),
  );
  // Moved only as far as it must be, each way: an edge that's out comes just in.
  const halfW = (size.width / 2 / unit) * room;
  const halfH = (size.height / 2 / unit) * room;
  const along = (min: number, max: number, middle: number, half: number) =>
    max - min > 2 * half ? (min + max) / 2 : Math.min(Math.max(middle, max - half), min + half);
  return {
    unit,
    center: {
      x: along(e.minX, e.maxX, view.center.x, halfW),
      y: along(e.minY, e.maxY, view.center.y, halfH),
    },
  };
}

/**
 * The view to show shapes in once they've changed from `before` to `after`
 * (a geometry's box is `size`), or null when it can stay as it is.
 *
 * - "proportional" (a typed length or angle, Scale, a dilation): zoomed by as
 *   much as the shapes grew or shrank, so they take up the same share of the
 *   view as before, their middle staying where it was on screen (or moved to
 *   the middle, if that would leave some of them out of view).
 * - "contain" (a copy turned, flipped or slid): zoomed out or moved only if some
 *   of the shapes would be out of view.
 */
export function keptInView(
  before: GeoContent,
  after: GeoContent,
  view: GeoView,
  size: Size,
  how: "proportional" | "contain",
): GeoView | null {
  const now = contentExtent(after);
  if (!now) return null;
  const was = contentExtent(before);
  const tiny = 1e-9;
  if (how === "contain" || !was || share(was, size) < tiny || share(now, size) < tiny) return contain(now, view, size);
  const unit = clampUnit((view.unit * share(was, size)) / share(now, size));
  // Where the middle of the shapes was on screen (from the middle of the view, in board units): it stays there.
  const from = middleOf(was);
  const to = middleOf(now);
  const offset = { x: (from.x - view.center.x) * view.unit, y: (from.y - view.center.y) * view.unit };
  let next: GeoView = { unit, center: { x: to.x - offset.x / unit, y: to.y - offset.y / unit } };
  // They fitted before but wouldn't now (the box isn't square, and they turned): put them in the middle.
  if (inside(was, view, size, 0) && !inside(now, next, size, 0)) next = { unit, center: to };
  const same =
    Math.abs(next.unit - view.unit) <= tiny * view.unit &&
    Math.abs(next.center.x - view.center.x) <= tiny &&
    Math.abs(next.center.y - view.center.y) <= tiny;
  return same ? null : next;
}
