import {
  ChartSpline,
  Circle,
  Diamond,
  Eraser,
  Hand,
  Highlighter,
  Minus,
  MousePointer2,
  MoveRight,
  Pencil,
  Radical,
  Square,
  StickyNote,
  Grid3x3,
  Table as TableIcon,
  Triangle,
  Type,
} from "lucide-react";
import type { ReactNode } from "react";
import type { CanvasTool } from "../canvas";
import type { StyleParts } from "../doc/style";

const ICON = 20;

/**
 * A toolbar tool: one of the canvas's own drawing tools, or one MathCanvas
 * handles itself by placing an equation, graph or geometry where the student clicks.
 */
export type AppTool = CanvasTool | PlacementTool;
export type PlacementTool = "note" | "formula" | "graph" | "numberLine" | "geometry";

/** What the style toolbar offers while a drawing tool is in hand (none for the others). */
export const TOOL_STYLE: Partial<Record<CanvasTool, StyleParts>> = {
  freehand: { stroke: true, fill: false, width: true },
  highlighter: { stroke: true, fill: false, width: true },
  rectangle: { stroke: true, fill: true, width: true },
  diamond: { stroke: true, fill: true, width: true },
  ellipse: { stroke: true, fill: true, width: true },
  arrow: { stroke: true, fill: false, width: true },
  line: { stroke: true, fill: false, width: true },
  text: { stroke: true, fill: false, width: false },
};

export function isPlacementTool(tool: AppTool): tool is PlacementTool {
  return tool === "note" || tool === "formula" || tool === "graph" || tool === "numberLine" || tool === "geometry";
}

export interface ToolInfo {
  label: string;
  /** What the tool does, for its tooltip. */
  hint: string;
  icon: ReactNode;
  /** The single-letter shortcut: the first letter of the tool's name. */
  key: string;
}

/** A number line with ticks, drawn as the other icons are (24 units, a 2-unit line in the text's color). */
const NUMBER_LINE_ICON = (
  <svg
    width={ICON}
    height={ICON}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    aria-hidden="true"
  >
    <path d="M2 12h20M6 9v6M12 9v6M18 9v6" />
  </svg>
);

/** Each drawing tool, in toolbar order. */
export const TOOL_INFO: Record<AppTool, ToolInfo> = {
  select: { label: "Select", hint: "Select and move objects", icon: <MousePointer2 size={ICON} />, key: "S" },
  hand: { label: "Move", hint: "Move around the board", icon: <Hand size={ICON} />, key: "M" },
  rectangle: { label: "Rectangle", hint: "Draw a rectangle", icon: <Square size={ICON} />, key: "R" },
  diamond: { label: "Diamond", hint: "Draw a diamond", icon: <Diamond size={ICON} />, key: "D" },
  ellipse: { label: "Oval", hint: "Draw an oval or circle", icon: <Circle size={ICON} />, key: "O" },
  arrow: { label: "Arrow", hint: "Draw an arrow", icon: <MoveRight size={ICON} />, key: "A" },
  line: { label: "Line", hint: "Draw a line", icon: <Minus size={ICON} />, key: "L" },
  freehand: { label: "Pen", hint: "Draw freehand", icon: <Pencil size={ICON} />, key: "P" },
  // The owner's request, 1 December 2026.
  highlighter: {
    label: "Highlighter",
    hint: "Highlight over anything; what's under it still shows",
    icon: <Highlighter size={ICON} />,
    key: "H",
  },
  text: { label: "Text", hint: "Type text on the board", icon: <Type size={ICON} />, key: "T" },
  // The owner's request, 16 December 2026 (item 19). N is Number line's, so Note takes the K of sticky.
  note: { label: "Note", hint: "Click to place a sticky note", icon: <StickyNote size={ICON} />, key: "K" },
  formula: { label: "Formula", hint: "Click and type math", icon: <Radical size={ICON} />, key: "F" },
  graph: { label: "Graph", hint: "Draw a box, then type a function", icon: <ChartSpline size={ICON} />, key: "G" },
  // Its own tool, beside Graph (the owner's request, 1 December 2026; the prototype's Number line).
  numberLine: {
    label: "Number line",
    hint: "Draw a line, then type an inequality like x > 3",
    icon: NUMBER_LINE_ICON,
    key: "N",
  },
  // G is Graph's, so Geometry takes the other letter it ends with.
  geometry: {
    label: "Geometry",
    hint: "Draw a box, then add shapes in Geometry mode",
    icon: <Triangle size={ICON} />,
    key: "Y",
  },
  // T is Text's, so Table takes the letter it's said with.
  table: { label: "Table", hint: "Click to place a table of values", icon: <TableIcon size={ICON} />, key: "B" },
  // The owner's wish from ModMath, 18 December 2026 (Track P). T, G, B, M, O and the rest are taken: X, as in boXes.
  gridMath: {
    label: "Grid math",
    hint: "Write math one term to a box of the grid",
    icon: <Grid3x3 size={ICON} />,
    key: "X",
  },
  eraser: { label: "Eraser", hint: "Erase pen drawings you touch", icon: <Eraser size={ICON} />, key: "E" },
};

export const TOOLS = Object.keys(TOOL_INFO) as AppTool[];

/** The tool for a pressed key, if it is one of the shortcuts. */
export function toolForKey(key: string): AppTool | undefined {
  const upper = key.toUpperCase();
  return TOOLS.find((t) => TOOL_INFO[t].key === upper);
}
