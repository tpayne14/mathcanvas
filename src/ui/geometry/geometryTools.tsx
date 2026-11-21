import { Hand, MousePointer2 } from "lucide-react";
import type { ReactNode } from "react";
import { SHAPE_TOOLS, type ShapeTool } from "../../math/geoShapes";

/** What's in Geometry mode's sidebar: Select, Move and zoom, the shapes, and Polygon (corner by corner). */
export type GeometryTool = "select" | "pan" | ShapeTool | "polygon";

const SIZE = 26;

function icon(children: ReactNode) {
  return (
    <svg
      width={SIZE}
      height={SIZE}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.5}
      strokeLinejoin="round"
      strokeLinecap="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

const ICONS: Record<GeometryTool, ReactNode> = {
  select: <MousePointer2 size={SIZE} aria-hidden="true" />,
  pan: <Hand size={SIZE} aria-hidden="true" />,
  triangle: icon(<path d="M3 20 L21 20 L14 5 Z" />),
  quadrilateral: icon(<path d="M3 20 L19 20 L17 7 L5 5 Z" />),
  pentagon: icon(<path d="M7 21 L17 21 L20.5 11 L12 4 L3.5 11 Z" />),
  hexagon: icon(<path d="M7.5 20.5 L16.5 20.5 L21 12 L16.5 3.5 L7.5 3.5 L3 12 Z" />),
  polygon: icon(
    <>
      <path d="M3 19 L12 21 L20 14 L15 4" />
      <path d="M15 4 L6 8" strokeDasharray="2.5 2.5" />
      <circle cx={3} cy={19} r={1.8} fill="currentColor" />
      <circle cx={12} cy={21} r={1.8} fill="currentColor" />
      <circle cx={20} cy={14} r={1.8} fill="currentColor" />
      <circle cx={15} cy={4} r={1.8} fill="currentColor" />
    </>,
  ),
};

const INFO: Record<GeometryTool, { label: string; hint: string }> = {
  select: {
    label: "Select",
    hint: "Drag a corner to reshape a shape, its middle to move it, or the middle of a side to slide it; tap a shape for its options",
  },
  pan: { label: "Move and zoom", hint: "Drag to move the view; pinch or scroll to zoom" },
  triangle: { label: "Triangle", hint: "A triangle with whole-number sides" },
  quadrilateral: { label: "Quadrilateral", hint: "A four-sided shape with whole-number sides" },
  pentagon: { label: "Pentagon", hint: "A regular pentagon with whole-number sides" },
  hexagon: { label: "Hexagon", hint: "A regular hexagon with whole-number sides" },
  polygon: { label: "Polygon", hint: "Tap each corner; tap the first corner again, or press Enter, to close it" },
};

export interface GeometryToolInfo {
  readonly tool: GeometryTool;
  readonly label: string;
  readonly hint: string;
  readonly icon: ReactNode;
  /** Its key: S and M like the board's Select and Move, numbers for the shapes. */
  readonly key: string;
}

/** The sidebar's items, in order. */
export const GEOMETRY_TOOLS: readonly GeometryToolInfo[] = [
  { tool: "select", key: "S", icon: ICONS.select, ...INFO.select },
  { tool: "pan", key: "M", icon: ICONS.pan, ...INFO.pan },
  ...[...SHAPE_TOOLS, "polygon" as const].map((tool, i) => ({
    tool,
    key: String(i + 1),
    icon: ICONS[tool],
    ...INFO[tool],
  })),
];

export function isShapeTool(tool: GeometryTool): tool is ShapeTool {
  return (SHAPE_TOOLS as readonly string[]).includes(tool);
}
