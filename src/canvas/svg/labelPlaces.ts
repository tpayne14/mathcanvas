import type { GraphLabelPlace, GraphLabelSide, Point } from "../../doc/types";

/**
 * Where the function labels of a graph sit ("Show equations"): the snapping and stacking maths, pure. A label sits
 * on one of the four sides of the graph, `offset` outside its edge, at a distance along that side. Positions are in
 * the graph's own frame (board units, not rotated) with the graph's top-left at (minX, minY).
 */
export interface Box {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
}

export const SIDES: readonly GraphLabelSide[] = ["top", "right", "bottom", "left"];

/** How far a label sits outside the graph's edge (against it, 8 units), and the space between labels on one side. */
export const LABEL_GAP = 8;
export const LABEL_PITCH_VERTICAL = 56;
/** Labels along a top or bottom edge are wide, so they need more room along it. */
export const LABEL_PITCH_HORIZONTAL = 200;

const vertical = (side: GraphLabelSide) => side === "left" || side === "right";
const lengthOf = (box: Box, side: GraphLabelSide) => (vertical(side) ? box.maxY - box.minY : box.maxX - box.minX);
const pitchOf = (side: GraphLabelSide) => (vertical(side) ? LABEL_PITCH_VERTICAL : LABEL_PITCH_HORIZONTAL);

/** The next side, going round clockwise from the top. */
export function nextSide(side: GraphLabelSide): GraphLabelSide {
  return SIDES[(SIDES.indexOf(side) + 1) % SIDES.length]!;
}

/** The side nearest a point, and how far along it the point's shadow falls (0 to 1). */
export function snapLabel(point: Point, box: Box): GraphLabelPlace {
  const distances: [GraphLabelSide, number][] = [
    ["top", Math.abs(point.y - box.minY)],
    ["right", Math.abs(point.x - box.maxX)],
    ["bottom", Math.abs(point.y - box.maxY)],
    ["left", Math.abs(point.x - box.minX)],
  ];
  let best = distances[0]!;
  for (const d of distances) if (d[1] < best[1]) best = d;
  const side = best[0];
  const length = lengthOf(box, side) || 1;
  const along = vertical(side) ? point.y - box.minY : point.x - box.minX;
  return { side, t: Math.min(1, Math.max(0, Math.round((along / length) * 1000) / 1000)) };
}

export interface LabelWanted {
  readonly id: string;
  /** Its stored place, or null for the default column on the right (`index` says which row). */
  readonly place: GraphLabelPlace | null;
  readonly index: number;
}

export interface LabelPlaced {
  readonly id: string;
  readonly side: GraphLabelSide;
  /** Where its point sits, in the graph's own frame. */
  readonly at: Point;
  /** The distance of the label along its side, after stacking. */
  readonly along: number;
  /** 0 on the first row outside the graph, more when a crowded side needs further rows. */
  readonly lane: number;
}

/**
 * Where each label goes. A default label sits in the column on the right, one row each from the top. Labels on one
 * side never land closer than the side's pitch: a later one is pushed along, and one that runs off the end of the
 * side starts a further row outside the first.
 */
export function placeLabels(box: Box, wanted: readonly LabelWanted[]): LabelPlaced[] {
  const bySide = new Map<GraphLabelSide, { id: string; along: number; order: number }[]>();
  wanted.forEach((w, order) => {
    const side = w.place?.side ?? "right";
    const length = lengthOf(box, side);
    const along = w.place ? w.place.t * length : LABEL_PITCH_VERTICAL / 2 + w.index * LABEL_PITCH_VERTICAL;
    const list = bySide.get(side) ?? [];
    list.push({ id: w.id, along, order });
    bySide.set(side, list);
  });
  const result = new Map<string, LabelPlaced>();
  for (const [side, list] of bySide) {
    const length = lengthOf(box, side);
    const pitch = pitchOf(side);
    // A stable sort: labels wanted at the same spot keep their order.
    list.sort((a, b) => a.along - b.along || a.order - b.order);
    let lane = 0;
    let cursor = -Infinity;
    for (const item of list) {
      let along = Math.max(item.along, cursor + pitch);
      // The default column may run past the graph's end; a stored place stays on the side.
      if (along > length && along > item.along + 0.5 && item.along <= length) {
        lane++;
        along = item.along;
      }
      cursor = along;
      const outside = LABEL_GAP + lane * (vertical(side) ? 220 : LABEL_PITCH_VERTICAL);
      const at =
        side === "top"
          ? { x: box.minX + along, y: box.minY - outside }
          : side === "bottom"
            ? { x: box.minX + along, y: box.maxY + outside }
            : side === "left"
              ? { x: box.minX - outside, y: box.minY + along }
              : { x: box.maxX + outside, y: box.minY + along };
      result.set(item.id, { id: item.id, side, at, along, lane });
    }
  }
  return wanted.map((w) => result.get(w.id)!);
}

/** The place a label is at now, as one a command can store (its place along the side, from 0 to 1). */
export function placeOf(box: Box, placed: Pick<LabelPlaced, "side" | "along">): GraphLabelPlace {
  const length = lengthOf(box, placed.side) || 1;
  return { side: placed.side, t: Math.min(1, Math.max(0, Math.round((placed.along / length) * 1000) / 1000)) };
}

/** A step along the side, as a share of its length. */
export function nudgeAlong(place: GraphLabelPlace, steps: number, step = 0.05): GraphLabelPlace {
  return { side: place.side, t: Math.min(1, Math.max(0, Math.round((place.t + steps * step) * 1000) / 1000)) };
}
