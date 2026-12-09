import type { Bounds } from "../../doc/geometry";

export type Align = "left" | "center" | "right" | "top" | "middle" | "bottom";

export const ALIGNMENTS: readonly { how: Align; label: string }[] = [
  { how: "left", label: "Left edges" },
  { how: "center", label: "Centers across" },
  { how: "right", label: "Right edges" },
  { how: "top", label: "Top edges" },
  { how: "middle", label: "Centers down" },
  { how: "bottom", label: "Bottom edges" },
];

/**
 * How far each object moves to line up with the others: edges with the outermost one, centers with the
 * middle of them all. Objects already there get no move.
 */
export function alignMoves(
  boxes: readonly { id: string; box: Bounds }[],
  how: Align,
): { id: string; dx: number; dy: number }[] {
  if (boxes.length < 2) return [];
  const minX = Math.min(...boxes.map((b) => b.box.minX));
  const maxX = Math.max(...boxes.map((b) => b.box.maxX));
  const minY = Math.min(...boxes.map((b) => b.box.minY));
  const maxY = Math.max(...boxes.map((b) => b.box.maxY));
  const moves = boxes.map(({ id, box }) => {
    let dx = 0;
    let dy = 0;
    if (how === "left") dx = minX - box.minX;
    else if (how === "right") dx = maxX - box.maxX;
    else if (how === "center") dx = (minX + maxX) / 2 - (box.minX + box.maxX) / 2;
    else if (how === "top") dy = minY - box.minY;
    else if (how === "bottom") dy = maxY - box.maxY;
    else dy = (minY + maxY) / 2 - (box.minY + box.maxY) / 2;
    return { id, dx, dy };
  });
  return moves.filter((m) => m.dx !== 0 || m.dy !== 0);
}
