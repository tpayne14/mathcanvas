export interface Box {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** The gap between the object and its bar, and the margin kept inside the board (pixels). */
export const BAR_GAP = 10;
export const BAR_MARGIN = 8;

/**
 * Where the contextual bar goes, in client pixels: centred above the object, 10 px clear of it, kept 8 px
 * inside the board; below the object when there's no room above, and at the top edge when there's none
 * below either (a tall object). `pinned` (a portrait phone) puts it at the board's bottom edge instead,
 * just above the dock.
 */
export function placeBar(object: Box, bar: { width: number; height: number }, area: Box, pinned: boolean) {
  const minLeft = area.left + BAR_MARGIN;
  const maxLeft = Math.max(minLeft, area.left + area.width - BAR_MARGIN - bar.width);
  const clampLeft = (left: number) => Math.min(Math.max(left, minLeft), maxLeft);
  if (pinned) {
    return {
      left: clampLeft(area.left + (area.width - bar.width) / 2),
      top: Math.max(area.top + BAR_MARGIN, area.top + area.height - BAR_MARGIN - bar.height),
    };
  }
  const left = clampLeft(object.left + (object.width - bar.width) / 2);
  const above = object.top - BAR_GAP - bar.height;
  const below = object.top + object.height + BAR_GAP;
  const minTop = area.top + BAR_MARGIN;
  const maxTop = area.top + area.height - BAR_MARGIN - bar.height;
  const top = above >= minTop ? above : below <= maxTop ? below : minTop;
  return { left, top };
}
