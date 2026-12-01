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

/** How far two fingers' middle has to move, in screen pixels, before a two-finger drag starts panning. */
export const PAN_START_PX = 10;

/**
 * One two-finger gesture on the board, which either pans or zooms, never both (the owner's report: a fast
 * two-finger pan zoomed too, and jumped about). Until the fingers have moved enough to tell, nothing moves;
 * then whichever they did more decides it for the rest of the gesture: their middle moving pans (the zoom
 * stays as it was), their spacing changing zooms (about where the pinch began, without panning).
 */
export class TwoFingerGesture {
  private decided: "pan" | "zoom" | null = null;
  private from = 1;

  constructor(
    private readonly startMiddle: { x: number; y: number },
    private readonly startDistance: number,
  ) {}

  /** What the gesture has turned out to be so far. */
  get mode(): "pan" | "zoom" | null {
    return this.decided;
  }

  /**
   * For the fingers' middle and spacing now: the zoom factor since the gesture began, and where on screen the
   * point that was under the fingers' middle at the start should be.
   */
  update(middle: { x: number; y: number }, distance: number): { scale: number; middle: { x: number; y: number } } {
    if (this.decided === null) {
      const spread = Math.abs(distance - this.startDistance);
      const travel = Math.hypot(middle.x - this.startMiddle.x, middle.y - this.startMiddle.y);
      const pinchAt = Math.max(PINCH_START_PX, this.startDistance * PINCH_START_FRACTION);
      if (spread >= pinchAt && spread > travel) {
        this.decided = "zoom";
        this.from = Math.max(1, distance);
      } else if (travel >= PAN_START_PX && travel >= spread) this.decided = "pan";
      else return { scale: 1, middle: this.startMiddle };
    }
    if (this.decided === "pan") return { scale: 1, middle };
    return { scale: Math.max(1, distance) / this.from, middle: this.startMiddle };
  }
}
