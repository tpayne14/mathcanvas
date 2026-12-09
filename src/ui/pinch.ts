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

type Point = { x: number; y: number };
/** How far a finger has to go to count as moving, and how far one alone has to go to decide for the pair. */
const FINGER_MOVED_PX = 6;
const ONE_FINGER_MOVED_PX = 48;
/** How alike (or opposite) the fingers' directions have to be to say pan (or pinch): the cosine of the angle between. */
const SAME_WAY = 0.35;

/** How far the spacing has to keep changing the same way, over several frames, for a pan to turn into a pinch too. */
const OPPOSITE_TRAVEL_PX = 24;

/**
 * One two-finger gesture on the board. Until the fingers have moved enough to tell, nothing moves; then
 * their directions decide: both the same way pans (the zoom stays as it was), opposite ways zooms. A zooming
 * gesture also follows the fingers' middle, as maps do, so pinching while moving pans and zooms together.
 * A panning gesture turns into a pinch too if the fingers then really go opposite ways (a sustained spread,
 * not the spacing wobbling or one finger a frame behind, which made the view shimmer: the owner's report).
 */
export class TwoFingerGesture {
  private decided: "pan" | "zoom" | null = null;
  private from = 1;
  private lastDistance: number;
  private run = 0;
  private runFrames = 0;

  constructor(
    private readonly startMiddle: { x: number; y: number },
    private readonly startDistance: number,
    /** Where each finger started. With them, the gesture is told apart by which way the fingers move (below). */
    private readonly startFingers?: readonly [Point, Point],
  ) {
    this.lastDistance = startDistance;
  }

  /** What the gesture has turned out to be so far. */
  get mode(): "pan" | "zoom" | null {
    return this.decided;
  }

  /**
   * For the fingers' middle and spacing now: the zoom factor since the gesture began, and where on screen the
   * point that was under the fingers' middle at the start should be.
   */
  update(
    middle: { x: number; y: number },
    distance: number,
    fingers?: readonly [Point, Point],
  ): { scale: number; middle: { x: number; y: number } } {
    if (this.decided === null && this.startFingers && fingers) {
      // Told apart by the fingers' own directions, as maps do: both going the same way is a pan, going
      // opposite ways is a pinch. The middle and the spacing alone can't tell a pan whose fingers set off one
      // after the other (the spacing changes first, which zoomed it: the owner's report from an iPhone).
      const da = { x: fingers[0].x - this.startFingers[0].x, y: fingers[0].y - this.startFingers[0].y };
      const db = { x: fingers[1].x - this.startFingers[1].x, y: fingers[1].y - this.startFingers[1].y };
      const ma = Math.hypot(da.x, da.y);
      const mb = Math.hypot(db.x, db.y);
      if (Math.min(ma, mb) >= FINGER_MOVED_PX) {
        const cos = (da.x * db.x + da.y * db.y) / (ma * mb);
        if (cos > SAME_WAY) this.decided = "pan";
        else if (cos < -SAME_WAY) {
          this.decided = "zoom";
          this.from = Math.max(1, distance);
        }
      } else if (Math.max(ma, mb) >= ONE_FINGER_MOVED_PX) {
        // Only one finger has gone anywhere: a pinch with one finger, if the spacing changed more than the middle.
        const spread = Math.abs(distance - this.startDistance);
        const travel = Math.hypot(middle.x - this.startMiddle.x, middle.y - this.startMiddle.y);
        if (spread > travel) {
          this.decided = "zoom";
          this.from = Math.max(1, distance);
        } else this.decided = "pan";
      }
      if (this.decided === null) return { scale: 1, middle: this.startMiddle };
    } else if (this.decided === null) {
      const spread = Math.abs(distance - this.startDistance);
      const travel = Math.hypot(middle.x - this.startMiddle.x, middle.y - this.startMiddle.y);
      const pinchAt = Math.max(PINCH_START_PX, this.startDistance * PINCH_START_FRACTION);
      if (spread >= pinchAt && spread > travel) {
        this.decided = "zoom";
        this.from = Math.max(1, distance);
      } else if (travel >= PAN_START_PX && travel >= spread) this.decided = "pan";
      else return { scale: 1, middle: this.startMiddle };
    }
    if (this.decided === "pan") {
      // A pan turns into a pinch too when the spacing keeps growing (or shrinking) over several frames: a
      // wobble reverses, and a finger a frame behind catches up, so neither adds up.
      const change = distance - this.lastDistance;
      if (Math.abs(change) >= 1) {
        if (Math.sign(change) === Math.sign(this.run)) {
          this.run += change;
          this.runFrames += 1;
        } else {
          this.run = change;
          this.runFrames = 1;
        }
      }
      if (
        Math.abs(this.run) >= OPPOSITE_TRAVEL_PX &&
        this.runFrames >= 3 &&
        Math.abs(distance - this.startDistance) >= PINCH_START_PX
      ) {
        this.decided = "zoom";
        this.from = Math.max(1, distance);
      }
    }
    this.lastDistance = distance;
    if (this.decided === "pan") return { scale: 1, middle };
    return { scale: Math.max(1, distance) / this.from, middle };
  }
}
