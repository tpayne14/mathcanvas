import { Circle, Diamond, Eraser, Hand, Minus, MousePointer2, MoveRight, Pencil, Square, Type } from "lucide-react";
import type { ReactNode } from "react";
import type { CanvasTool } from "../canvas";

const ICON = 20;

/** Label, icon and Excalidraw's single-key shortcut (active while the canvas has focus) for each tool. */
export const TOOL_INFO: Record<CanvasTool, { label: string; icon: ReactNode; key: string }> = {
  select: { label: "Select", icon: <MousePointer2 size={ICON} />, key: "V" },
  hand: { label: "Pan", icon: <Hand size={ICON} />, key: "H" },
  rectangle: { label: "Rectangle", icon: <Square size={ICON} />, key: "R" },
  ellipse: { label: "Ellipse", icon: <Circle size={ICON} />, key: "O" },
  diamond: { label: "Diamond", icon: <Diamond size={ICON} />, key: "D" },
  arrow: { label: "Arrow", icon: <MoveRight size={ICON} />, key: "A" },
  line: { label: "Line", icon: <Minus size={ICON} />, key: "L" },
  freehand: { label: "Draw", icon: <Pencil size={ICON} />, key: "P" },
  text: { label: "Text", icon: <Type size={ICON} />, key: "T" },
  eraser: { label: "Eraser", icon: <Eraser size={ICON} />, key: "E" },
};
