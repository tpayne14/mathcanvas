/**
 * How far two fingers' spacing has to change before a two-finger drag starts
 * zooming: the larger of these. Fingers moved together to pan never stay
 * exactly the same distance apart, and zooming with every wobble made the view
 * shimmer in and out. A real pinch passes this within the first few moves.
 */
export const PINCH_START_PX = 32;
export const PINCH_START_FRACTION = 0.15;

/**
 * Turns two fingers' spacing into a zoom factor for one two-finger gesture.
 * Until the spacing has changed by the threshold the factor stays 1, so the
 * gesture only pans. Past it, zooming starts from that spacing, so the view
 * doesn't jump, and follows the fingers for the rest of the gesture.
 */
export class Pinch {
  private readonly start: number;
  private from: number | null = null;

  constructor(distance: number) {
    this.start = Math.max(1, distance);
  }

  /** Whether the fingers have pinched far enough to zoom. */
  get zooming(): boolean {
    return this.from !== null;
  }

  /** The zoom factor since the gesture began, for fingers this far apart. */
  scale(distance: number): number {
    if (this.from === null) {
      const threshold = Math.max(PINCH_START_PX, this.start * PINCH_START_FRACTION);
      if (Math.abs(distance - this.start) < threshold) return 1;
      this.from = distance;
    }
    return Math.max(1, distance) / Math.max(1, this.from);
  }
}

export function fingerDistance(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}
