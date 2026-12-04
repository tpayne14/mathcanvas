import {
  DEFAULT_EQUATION_FONT_SIZE,
  DEFAULT_GEOMETRY_SIZE,
  DEFAULT_GRAPH_SIZE,
  DEFAULT_NUMBER_LINE_SIZE,
} from "../doc/factories";
import type { GraphDisplay, ObjectId, Point, Size } from "../doc/types";
import { rememberedTextSize } from "../settings/settings";
import type { PlacementTool } from "./tools";

/** Math being typed straight onto the board: a new or existing equation, or a new graph's first function. */
export type InlineEdit =
  | { kind: "formula"; position: Point; latex: string; fontSize: number; id?: ObjectId }
  /**
   * `latex`: the function the field opens with (from a voice command), to check before it's placed.
   * `display`: a graph on the plane (the Graph tool) or a number line (the Number line tool).
   */
  | { kind: "graph"; position: Point; size: Size; latex?: string; display?: GraphDisplay };

/**
 * What a placement tool puts on the board: math to type there, or a geometry's
 * box (placed empty, and opened in Geometry mode; nothing is typed).
 */
export type Placed = InlineEdit | { kind: "geometry"; position: Point; size: Size };

/** Where a new formula or graph goes when it's placed from the keyboard: the middle of the view. */
export function centredEdit(tool: Exclude<PlacementTool, "geometry">, center: Point): InlineEdit {
  if (tool === "formula") {
    return {
      kind: "formula",
      position: { x: center.x - 60, y: center.y - DEFAULT_EQUATION_FONT_SIZE },
      latex: "",
      fontSize: rememberedTextSize("equation", DEFAULT_EQUATION_FONT_SIZE),
    };
  }
  const line = tool === "numberLine";
  const size = line ? DEFAULT_NUMBER_LINE_SIZE : DEFAULT_GRAPH_SIZE;
  return {
    kind: "graph",
    position: { x: center.x - size.width / 2, y: center.y - size.height / 2 },
    size,
    display: line ? "numberLine" : "plane",
  };
}

/** What a placement tool puts in the middle of the view, from the keyboard. */
export function centredPlacement(tool: PlacementTool, center: Point): Placed {
  if (tool !== "geometry") return centredEdit(tool, center);
  const size = DEFAULT_GEOMETRY_SIZE;
  return { kind: "geometry", position: { x: center.x - size.width / 2, y: center.y - size.height / 2 }, size };
}
