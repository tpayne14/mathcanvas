import type { CanvasTool } from "../../canvas";
import type { AppTool } from "../tools";

/** The five shapes the dock's Shapes button stands for, in the order the bar lists them. */
export const SHAPE_TOOLS = [
  "rectangle",
  "diamond",
  "ellipse",
  "line",
  "arrow",
] as const satisfies readonly CanvasTool[];
export type ShapeTool = (typeof SHAPE_TOOLS)[number];
export const isShapeTool = (tool: AppTool): tool is ShapeTool => (SHAPE_TOOLS as readonly string[]).includes(tool);
