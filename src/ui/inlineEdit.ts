import { DEFAULT_EQUATION_FONT_SIZE, DEFAULT_GRAPH_SIZE } from "../doc/factories";
import type { ObjectId, Point, Size } from "../doc/types";
import type { PlacementTool } from "./tools";

/** Math being typed straight onto the board: a new or existing equation, or a new graph's first function. */
export type InlineEdit =
  | { kind: "formula"; position: Point; latex: string; fontSize: number; id?: ObjectId }
  /** `latex`: the function the field opens with (from a voice command), to check before it's placed. */
  | { kind: "graph"; position: Point; size: Size; latex?: string };

/** Where a new formula or graph goes when it's placed from the keyboard: the middle of the view. */
export function centredEdit(tool: PlacementTool, center: Point): InlineEdit {
  if (tool === "formula") {
    return {
      kind: "formula",
      position: { x: center.x - 60, y: center.y - DEFAULT_EQUATION_FONT_SIZE },
      latex: "",
      fontSize: DEFAULT_EQUATION_FONT_SIZE,
    };
  }
  const size = DEFAULT_GRAPH_SIZE;
  return { kind: "graph", position: { x: center.x - size.width / 2, y: center.y - size.height / 2 }, size };
}
