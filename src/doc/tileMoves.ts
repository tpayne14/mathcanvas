/**
 * The equation mat's moves on the tiles themselves (roadmap 2.26, Track O): "add 2 to both sides", "take away x from
 * both sides", "remove zero pairs", "split into 2 equal groups". Each is worked out in counts and checked by the solver
 * (`applyMatMove`, as Track B did), then made on the pieces, keeping every tile that can stay where it is.
 */
import { applyMatMove, type MatMove } from "./tiles";
import { allZeroPairs, reconcile, takePairs, tileCountsOf, type TileChange } from "./tilePieces";
import type { TileCounts, Tiles } from "./types";

export type MatMoveResult =
  (TileChange & { readonly left: TileCounts; readonly right: TileCounts }) | { readonly error: string };

/** A move on an equation mat: the new tiles, the new counts on each side, and what to say; or a plain reason it can't be done. */
export function matMove(mat: Tiles, move: MatMove): MatMoveResult {
  const before = tileCountsOf(mat);
  if (mat.matLayout !== "equation" || !before.right) return { error: "Select an equation mat first." };
  const moved = applyMatMove({ left: before.left, right: before.right }, move);
  if ("error" in moved) return moved;
  if (move.kind === "zeroPairs") {
    const taken = takePairs(mat, allZeroPairs(mat));
    if ("error" in taken) return taken;
    return { ...taken, said: moved.said, left: moved.left, right: moved.right };
  }
  const rebuilt = reconcile(mat, { left: moved.left, right: moved.right });
  return {
    pieces: rebuilt.pieces,
    ...(rebuilt.size === mat.size ? {} : { size: rebuilt.size }),
    said: moved.said,
    left: moved.left,
    right: moved.right,
  };
}
