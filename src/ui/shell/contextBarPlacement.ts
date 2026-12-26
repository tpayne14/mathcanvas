export interface Box {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** The gap between the object and its bar, and the margin kept inside the board (pixels). */
/**
 * Above the object it clears the rotation handle (44 px target and 8 px gap above the top edge, and its 22 px
 * radius beyond that, with a margin: 44 + 8 + 22 + 8); below it clears the corner handles.
 */
export const GAP_ABOVE = 82;
export const GAP_BELOW = 34;
/** Beside the object: clear of its side handles. */
export const GAP_SIDE = 34;
export const BAR_MARGIN = 8;
/** How far past an object's bounds its outline is drawn (pixels). */
export const OBJECT_FUZZ = 6;
/** The least height (one 44 px button) a shrunk bar is worth showing at. */
export const MIN_SHRUNK = 44;

/** Where the bar goes (client pixels), and, when there is no free space tall enough, the height it must shrink to (it then scrolls). */
export interface BarPlace {
  readonly left: number;
  readonly top: number;
  readonly maxHeight?: number;
}

/** True when two boxes share any area (touching edges is not overlap). */
export function overlaps(a: Box, b: Box): boolean {
  return a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height;
}

/**
 * Where the contextual bar goes, in client pixels. It never overlaps the object's box (owner's item 61, seen on
 * a phone), unless the object fills the whole visible board. In order:
 * 1. centred under the object, clear of its corner handles (GAP_BELOW), kept 8 px inside the board;
 * 2. above it, clear of its rotation handle (GAP_ABOVE);
 * 3. beside it (right, then left), clear of its side handles, centred on it and kept on screen;
 * 4. the same three with only the 8 px margin, when the handle gaps don't fit;
 * 5. in the taller of the free strips above and below the object, shrunk to fit (`maxHeight`: the bar scrolls);
 * 6. only when the object leaves no free strip at all: at the bottom of the visible board, so a pointer can
 *    still reach it (the board's top edge is under the top corners, which take the pointer).
 * The board area ends where the dock begins (and above an on-screen keyboard), so the bar never covers either.
 * `pinned` (a portrait phone) tries the board's bottom edge first, just above the dock, and takes the order
 * above only when the object is in the way there.
 */
export function placeBar(object: Box, bar: { width: number; height: number }, area: Box, pinned: boolean): BarPlace {
  const minLeft = area.left + BAR_MARGIN;
  const maxLeft = Math.max(minLeft, area.left + area.width - BAR_MARGIN - bar.width);
  const clampLeft = (left: number) => Math.min(Math.max(left, minLeft), maxLeft);
  const minTop = area.top + BAR_MARGIN;
  const maxTop = area.top + area.height - BAR_MARGIN - bar.height;
  const centred = clampLeft(object.left + (object.width - bar.width) / 2);
  // The object's drawn box is a little bigger than its bounds (its outline, a selection ring): keep clear of that.
  const drawn = {
    left: object.left - OBJECT_FUZZ,
    top: object.top - OBJECT_FUZZ,
    width: object.width + 2 * OBJECT_FUZZ,
    height: object.height + 2 * OBJECT_FUZZ,
  };
  const clear = (at: { left: number; top: number }) =>
    !overlaps({ left: at.left, top: at.top, width: bar.width, height: bar.height }, drawn);
  const fits = (at: { left: number; top: number }) =>
    at.top >= minTop && at.top <= maxTop && at.left >= minLeft && at.left <= maxLeft && clear(at);

  if (pinned) {
    const at = { left: clampLeft(area.left + (area.width - bar.width) / 2), top: Math.max(minTop, maxTop) };
    if (clear(at)) return at;
  }
  const middle = Math.min(Math.max(object.top + (object.height - bar.height) / 2, minTop), Math.max(minTop, maxTop));
  const candidates = (gapAbove: number, gapBelow: number, gapSide: number) => [
    { left: centred, top: object.top + object.height + gapBelow },
    { left: centred, top: object.top - gapAbove - bar.height },
    { left: object.left + object.width + gapSide, top: middle },
    { left: object.left - gapSide - bar.width, top: middle },
  ];
  for (const at of [...candidates(GAP_ABOVE, GAP_BELOW, GAP_SIDE), ...candidates(BAR_MARGIN, BAR_MARGIN, BAR_MARGIN)]) {
    if (fits(at)) return at;
  }
  // No room for the whole bar: shrink it into the taller free strip above or below the object.
  const stripAbove = object.top - BAR_MARGIN - minTop;
  const stripBelow = area.top + area.height - BAR_MARGIN - (object.top + object.height + BAR_MARGIN);
  const best = Math.max(stripAbove, stripBelow);
  if (best >= MIN_SHRUNK) {
    return best === stripBelow
      ? { left: centred, top: object.top + object.height + BAR_MARGIN, maxHeight: Math.floor(stripBelow) }
      : { left: centred, top: minTop, maxHeight: Math.floor(stripAbove) };
  }
  // Taller than the whole board area (very large text): shrunk to it, so it never runs on over the dock.
  if (maxTop < minTop) return { left: centred, top: minTop, maxHeight: Math.max(0, area.height - 2 * BAR_MARGIN) };
  return { left: centred, top: maxTop };
}
