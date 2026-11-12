import { Circle, Diamond, Eraser, Hand, Minus, MousePointer2, MoveRight, Pencil, Square, Type } from "lucide-react";
import type { ReactNode } from "react";
import type { CanvasTool } from "../canvas";

const ICON = 20;

export interface ToolInfo {
  label: string;
  /** What the tool does, for its tooltip. */
  hint: string;
  icon: ReactNode;
  /** The single-letter shortcut: the first letter of the tool's name. */
  key: string;
}

/** Each drawing tool, in toolbar order. */
export const TOOL_INFO: Record<CanvasTool, ToolInfo> = {
  select: { label: "Select", hint: "Select and move objects", icon: <MousePointer2 size={ICON} />, key: "S" },
  hand: { label: "Move", hint: "Move around the board", icon: <Hand size={ICON} />, key: "M" },
  rectangle: { label: "Rectangle", hint: "Draw a rectangle", icon: <Square size={ICON} />, key: "R" },
  diamond: { label: "Diamond", hint: "Draw a diamond", icon: <Diamond size={ICON} />, key: "D" },
  ellipse: { label: "Circle", hint: "Draw a circle or oval", icon: <Circle size={ICON} />, key: "C" },
  arrow: { label: "Arrow", hint: "Draw an arrow", icon: <MoveRight size={ICON} />, key: "A" },
  line: { label: "Line", hint: "Draw a line", icon: <Minus size={ICON} />, key: "L" },
  freehand: { label: "Pen", hint: "Draw freehand", icon: <Pencil size={ICON} />, key: "P" },
  text: { label: "Text", hint: "Type text on the board", icon: <Type size={ICON} />, key: "T" },
  eraser: { label: "Eraser", hint: "Erase what you touch", icon: <Eraser size={ICON} />, key: "E" },
};

export const TOOLS = Object.keys(TOOL_INFO) as CanvasTool[];

/** The tool for a pressed key, if it is one of the shortcuts. */
export function toolForKey(key: string): CanvasTool | undefined {
  const upper = key.toUpperCase();
  return TOOLS.find((t) => TOOL_INFO[t].key === upper);
}
