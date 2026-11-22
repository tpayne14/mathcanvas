import { describe, expect, it } from "vitest";
import type { FigureStyle, Point } from "../doc/types";
import { addCircle, addPolygon, type GeoContent } from "./geoEdits";
import { scaleCorners } from "./normalize";
import { clampUnit, contentExtent, keptInView, VIEW_UNIT_MAX, VIEW_UNIT_MIN, type GeoView } from "./geoView";

const BLUE: FigureStyle = { color: "#1971c2", filled: false, dashed: false };
const EMPTY: GeoContent = { geoPoints: [], figures: [] };
const SIZE = { width: 480, height: 360 };
/** A new geometry's view: 12 by 9 units from (0, 0). */
const VIEW: GeoView = { center: { x: 6, y: 4.5 }, unit: 40 };

let counter = 0;
const ids = () => `id${++counter}`;

const square = (at: Point, side: number): Point[] => [
  at,
  { x: at.x + side, y: at.y },
  { x: at.x + side, y: at.y + side },
  { x: at.x, y: at.y + side },
];

/** A geometry with one polygon, and the same polygon with its corners moved to `next`. */
function changed(corners: Point[], next: Point[]) {
  const { content, figure } = addPolygon(EMPTY, corners, BLUE, ids);
  if (figure.type !== "polygon") throw new Error("not a polygon");
  const moved = new Map(figure.vertexIds.map((id, i) => [id, next[i]!]));
  return {
    before: content,
    after: { ...content, geoPoints: content.geoPoints.map((p) => ({ ...p, ...moved.get(p.id) })) },
  };
}

/** Where a point is in the view's box (board units from its top-left), for a view. */
const onScreen = (p: Point, view: GeoView) => ({
  x: SIZE.width / 2 + (p.x - view.center.x) * view.unit,
  y: SIZE.height / 2 - (p.y - view.center.y) * view.unit,
});

describe("contentExtent", () => {
  it("is the box round every point and each circle's whole round", () => {
    const one = addPolygon(EMPTY, square({ x: 1, y: 1 }, 3), BLUE, ids).content;
    const both = addCircle(one, { x: 8, y: 2 }, 2, BLUE, ids).content;
    expect(contentExtent(both)).toEqual({ minX: 1, minY: 0, maxX: 10, maxY: 4 });
    expect(contentExtent(EMPTY)).toBeNull();
  });
});

describe("keptInView", () => {
  it("zooms out by as much as a shape grew, so it takes up the same share of the view", () => {
    const corners = square({ x: 3, y: 2 }, 3);
    const { before, after } = changed(corners, scaleCorners(corners, 10));
    const view = keptInView(before, after, VIEW, SIZE, "proportional")!;
    expect(view.unit).toBeCloseTo(4);
    // Its middle stays where it was on screen, and so does every corner.
    const was = onScreen({ x: 4.5, y: 3.5 }, VIEW);
    const now = onScreen({ x: 4.5, y: 3.5 }, view);
    expect(now.x).toBeCloseTo(was.x);
    expect(now.y).toBeCloseTo(was.y);
    const corner = after.geoPoints[0]!;
    expect(onScreen(corner, view).x).toBeCloseTo(onScreen(before.geoPoints[0]!, VIEW).x);
  });

  it("zooms in by as much as a shape shrank", () => {
    const corners = square({ x: 3, y: 2 }, 4);
    const { before, after } = changed(corners, scaleCorners(corners, 0.25));
    expect(keptInView(before, after, VIEW, SIZE, "proportional")!.unit).toBeCloseTo(160);
  });

  it("keeps the share when one side is typed longer: the longer way round sets it", () => {
    // 4 by 2, made 4 by 8: it was 4/12 of the width, and is 8 units tall now, so 8 units take 4/12 of… the height's share.
    const { before, after } = changed(
      [
        { x: 1, y: 1 },
        { x: 5, y: 1 },
        { x: 5, y: 3 },
        { x: 1, y: 3 },
      ],
      [
        { x: 1, y: 1 },
        { x: 5, y: 1 },
        { x: 5, y: 9 },
        { x: 1, y: 9 },
      ],
    );
    const view = keptInView(before, after, VIEW, SIZE, "proportional")!;
    // Before: max(4/480, 2/360) per unit = 4/480. After: max(4/480, 8/360) = 8/360.
    expect(view.unit).toBeCloseTo((40 * (4 / 480)) / (8 / 360));
  });

  it("stays put when nothing changed size or place", () => {
    const corners = square({ x: 3, y: 2 }, 3);
    const { before } = changed(corners, corners);
    expect(keptInView(before, before, VIEW, SIZE, "proportional")).toBeNull();
  });

  it("brings shapes that would leave the view back in, centered, if they fitted before", () => {
    // A thin shape in the corner, turned upright and much longer: it can't keep its place on screen.
    const { before, after } = changed(
      [
        { x: 0.5, y: 0.5 },
        { x: 3.5, y: 0.5 },
        { x: 3.5, y: 1 },
      ],
      [
        { x: 0.5, y: 0.5 },
        { x: 1, y: 0.5 },
        { x: 1, y: 30 },
      ],
    );
    const view = keptInView(before, after, VIEW, SIZE, "proportional")!;
    const extent = contentExtent(after)!;
    const top = onScreen({ x: extent.minX, y: extent.maxY }, view);
    const bottom = onScreen({ x: extent.maxX, y: extent.minY }, view);
    expect(top.y).toBeGreaterThanOrEqual(-1e-6);
    expect(bottom.y).toBeLessThanOrEqual(SIZE.height + 1e-6);
  });

  it("with contain, leaves the view alone while everything shows, and zooms out (never in) when it doesn't", () => {
    const corners = square({ x: 3, y: 2 }, 3);
    const small = changed(corners, scaleCorners(corners, 0.5));
    expect(keptInView(small.before, small.after, VIEW, SIZE, "contain")).toBeNull();
    const far = changed(
      corners,
      corners.map((p) => ({ x: p.x + 20, y: p.y })),
    );
    const view = keptInView(far.before, far.after, VIEW, SIZE, "contain")!;
    expect(view.unit).toBe(40);
    const extent = contentExtent(far.after)!;
    expect(onScreen({ x: extent.maxX, y: 0 }, view).x).toBeLessThanOrEqual(SIZE.width);
    expect(onScreen({ x: extent.minX, y: 0 }, view).x).toBeGreaterThanOrEqual(0);
  });

  it("never zooms past what the grid can show", () => {
    const corners = square({ x: 3, y: 2 }, 3);
    const huge = changed(corners, scaleCorners(corners, 1e6));
    expect(keptInView(huge.before, huge.after, VIEW, SIZE, "proportional")!.unit).toBe(VIEW_UNIT_MIN);
    expect(clampUnit(1e9)).toBe(VIEW_UNIT_MAX);
  });
});
