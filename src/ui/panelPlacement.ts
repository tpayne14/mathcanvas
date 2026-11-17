/**
 * Where an editor panel goes beside the object it edits: on whichever side it
 * fits without covering the object, inside the area of the screen it may use.
 */

export interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export interface Size {
  readonly width: number;
  readonly height: number;
}

export type Side = "above" | "below" | "right" | "left";

/** The order sides are tried in: above first, as before, then below, then beside. */
export const SIDES: readonly Side[] = ["above", "below", "right", "left"];

/** The space between the panel and the object. */
export const GAP = 8;

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(value, high));

/** The panel on one side of the object, slid along that side to stay inside the area. */
export function panelBeside(side: Side, object: Box, panel: Size, area: Box): Box {
  if (side === "above" || side === "below") {
    const left = clamp(object.left, area.left, area.right - panel.width);
    const top = side === "above" ? object.top - GAP - panel.height : object.bottom + GAP;
    return { left, top, right: left + panel.width, bottom: top + panel.height };
  }
  const top = clamp(object.top, area.top, area.bottom - panel.height);
  const left = side === "left" ? object.left - GAP - panel.width : object.right + GAP;
  return { left, top, right: left + panel.width, bottom: top + panel.height };
}

function inside(box: Box, area: Box): boolean {
  return box.left >= area.left && box.top >= area.top && box.right <= area.right && box.bottom <= area.bottom;
}

function overlap(a: Box, b: Box): number {
  const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return width > 0 && height > 0 ? width * height : 0;
}

function moveInside(box: Box, area: Box): Box {
  const dx = clamp(box.left, area.left, area.right - (box.right - box.left)) - box.left;
  const dy = clamp(box.top, area.top, area.bottom - (box.bottom - box.top)) - box.top;
  return { left: box.left + dx, top: box.top + dy, right: box.right + dx, bottom: box.bottom + dy };
}

export interface Placement {
  readonly side: Side;
  readonly box: Box;
  /** False when no side has room: the panel then covers as little of the object as it can. */
  readonly clear: boolean;
}

/**
 * The side the panel goes on. The side it's already on is kept while it still
 * fits there, so the panel doesn't jump about as rows are added or removed.
 */
export function placePanel(object: Box, panel: Size, area: Box, current: Side | null): Placement {
  const order = current ? [current, ...SIDES.filter((s) => s !== current)] : SIDES;
  for (const side of order) {
    const box = panelBeside(side, object, panel, area);
    if (inside(box, area)) return { side, box, clear: true };
  }
  // No room anywhere: inside the area, covering as little of the object as possible.
  let best: Placement | null = null;
  let least = Number.POSITIVE_INFINITY;
  for (const side of order) {
    const box = moveInside(panelBeside(side, object, panel, area), area);
    const covered = overlap(box, object);
    if (covered < least) {
      least = covered;
      best = { side, box, clear: false };
    }
  }
  return best!;
}

/** A change of view that makes room: zoom by `scale` around `around`, then move everything by (dx, dy). */
export interface MakeRoom {
  readonly scale: number;
  readonly around: { x: number; y: number };
  readonly dx: number;
  readonly dy: number;
}

/**
 * How to move (and if need be, zoom out) the board so the object and the panel
 * both fit in the area, side by side, without overlapping. Null if the panel
 * alone is too big for the area.
 */
export function makeRoom(object: Box, panel: Size, area: Box): MakeRoom | null {
  const areaWidth = area.right - area.left;
  const areaHeight = area.bottom - area.top;
  if (panel.width > areaWidth || panel.height > areaHeight) return null;
  const width = Math.max(1, object.right - object.left);
  const height = Math.max(1, object.bottom - object.top);
  const stacked = Math.min(1, (areaHeight - panel.height - GAP) / height, areaWidth / width);
  const beside = Math.min(1, (areaWidth - panel.width - GAP) / width, areaHeight / height);
  const scale = Math.max(stacked, beside);
  if (!(scale > 0)) return null;
  const sides: Side[] = stacked >= beside ? ["above", "below"] : ["right", "left"];

  const around = { x: (object.left + object.right) / 2, y: (object.top + object.bottom) / 2 };
  const scaled: Box = {
    left: around.x - (width * scale) / 2,
    top: around.y - (height * scale) / 2,
    right: around.x + (width * scale) / 2,
    bottom: around.y + (height * scale) / 2,
  };
  // Of the two sides, the one that needs the shorter move.
  let best: MakeRoom | null = null;
  for (const side of sides) {
    const box = panelBeside(side, scaled, panel, { ...area, left: -Infinity, right: Infinity });
    const both: Box = {
      left: Math.min(box.left, scaled.left),
      top: Math.min(box.top, scaled.top),
      right: Math.max(box.right, scaled.right),
      bottom: Math.max(box.bottom, scaled.bottom),
    };
    const moved = moveInside(both, area);
    const dx = moved.left - both.left;
    const dy = moved.top - both.top;
    if (!best || Math.hypot(dx, dy) < Math.hypot(best.dx, best.dy)) best = { scale, around, dx, dy };
  }
  return best;
}
