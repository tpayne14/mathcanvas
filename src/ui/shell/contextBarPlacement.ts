export interface Box {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** The gap between the object and its bar, and the margin kept inside the board (pixels). */
/**
 * Above the object it clears the rotation handle (44 px target, 8 px gap and its 22 px radius beyond the top
 * edge, with a margin); below it clears the corner handles.
 */
export const GAP_ABOVE = 104;
export const GAP_BELOW = 34;
/** Beside the object: clear of its side handles. */
export const GAP_SIDE = 34;
export const BAR_MARGIN = 8;

/**
 * Where the contextual bar goes, in client pixels: centred under the object, clear of its corner handles,
 * kept 8 px inside the board; above the object (clear of its rotation handle) only when there's no room
 * below. With no room above either (a tall object, at the Largest button size) it goes beside the object, clear
 * of its side handles, centred on it and kept on screen, and when there's no room beside it either it overlaps
 * the object, at the bottom of the visible board, so a pointer can always reach it (the board's top edge is
 * under the top corners, which take the pointer). The board area ends where the
 * dock begins, so the bar never covers the dock. `pinned` (a portrait phone) puts it at the board's bottom
 * edge instead, just above the dock.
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
  const above = object.top - GAP_ABOVE - bar.height;
  const below = object.top + object.height + GAP_BELOW;
  const minTop = area.top + BAR_MARGIN;
  const maxTop = area.top + area.height - BAR_MARGIN - bar.height;
  if (below <= maxTop) return { left, top: below };
  if (above >= minTop) return { left, top: above };
  const middle = Math.min(Math.max(object.top + (object.height - bar.height) / 2, minTop), Math.max(minTop, maxTop));
  const right = object.left + object.width + GAP_SIDE;
  if (right <= maxLeft) return { left: right, top: middle };
  const leftOf = object.left - GAP_SIDE - bar.width;
  if (leftOf >= minLeft) return { left: leftOf, top: middle };
  return { left, top: Math.max(minTop, maxTop) };
}
