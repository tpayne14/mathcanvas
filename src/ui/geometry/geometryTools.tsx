import { Hand, MousePointer2, Ruler } from "lucide-react";
import type { ReactNode } from "react";
import { CONSTRUCTIONS, type Construction } from "../../math/geoConstruct";
import { SHAPE_TOOLS, type ShapeTool } from "../../math/geoShapes";

/**
 * What's in Geometry mode's sidebar: Select, Move and zoom, the shapes, Polygon
 * (corner by corner), Measure, and the constructions (chosen from Construct).
 */
export type GeometryTool = "select" | "pan" | ShapeTool | "polygon" | "circle" | "line" | "measure" | Construction;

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

const ICONS: Record<Exclude<GeometryTool, Construction>, ReactNode> = {
  circle: icon(
    <>
      <circle cx={12} cy={12} r={9} />
      <circle cx={12} cy={12} r={1.6} fill="currentColor" />
    </>,
  ),
  line: icon(
    <>
      <path d="M2 20 L22 4" />
      <circle cx={7} cy={16} r={2.2} fill="currentColor" />
      <circle cx={17} cy={8} r={2.2} fill="currentColor" />
    </>,
  ),
  measure: icon(
    <>
      <path d="M4 18 L20 6" strokeDasharray="3 3" />
      <circle cx={4} cy={18} r={2.2} fill="currentColor" />
      <circle cx={20} cy={6} r={2.2} fill="currentColor" />
    </>,
  ),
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

const INFO: Record<Exclude<GeometryTool, Construction>, { label: string; hint: string }> = {
  circle: { label: "Circle", hint: "A circle with a whole-number radius, centered where you tap" },
  line: {
    label: "Line",
    hint: "Tap two points: a line through them, going on both ways. For parallel and perpendicular lines, see Construct",
  },
  measure: {
    label: "Measure",
    hint: "Tap two points for the distance between them, or three for the angle at the middle one",
  },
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

/** Circle, after Polygon: O, as the board's Oval. */
export const CIRCLE_TOOL: GeometryToolInfo = { tool: "circle", key: "O", icon: ICONS.circle, ...INFO.circle };

/** Line, after Circle: 9 (L writes the side lengths). */
export const LINE_TOOL: GeometryToolInfo = { tool: "line", key: "9", icon: ICONS.line, ...INFO.line };

/** Measure, after More shapes: 7. */
export const MEASURE_TOOL: GeometryToolInfo = { tool: "measure", key: "7", icon: ICONS.measure, ...INFO.measure };

/** Each construction's own icon: the figure it makes, dashed, on a side or corner. */
export const CONSTRUCT_ICONS: Record<Construction, ReactNode> = {
  // A side with a dot halfway along it.
  midpoint: icon(
    <>
      <path d="M3 17 L21 17" />
      <circle cx={12} cy={17} r={2.6} fill="currentColor" />
      <path d="M3 13 L3 21 M21 13 L21 21" />
    </>,
  ),
  // A side with a line square to it through its middle.
  perpendicularBisector: icon(
    <>
      <path d="M3 18 L21 18" />
      <path d="M12 21 L12 3" strokeDasharray="3 3" />
      <circle cx={12} cy={18} r={2.2} fill="currentColor" />
    </>,
  ),
  // A corner with the ray that halves it.
  angleBisector: icon(
    <>
      <path d="M4 20 L20 20 M4 20 L17 6" />
      <path d="M4 20 L21 13" strokeDasharray="3 3" />
    </>,
  ),
  // Two lines that never meet.
  parallel: icon(
    <>
      <path d="M3 17 L21 17" />
      <path d="M3 8 L21 8" strokeDasharray="3 3" />
    </>,
  ),
  // A line and one square to it.
  perpendicular: icon(
    <>
      <path d="M3 18 L21 18" />
      <path d="M8 21 L8 3" strokeDasharray="3 3" />
      <path d="M8 14 L12 14 L12 18" strokeWidth={1.8} />
    </>,
  ),
};

export function isConstruction(tool: GeometryTool): tool is Construction {
  return CONSTRUCTIONS.some((c) => c.id === tool);
}

/** A tool's name and what it does, for announcements and hints. */
export function toolInfo(tool: GeometryTool): { label: string; hint: string } {
  if (isConstruction(tool)) return CONSTRUCTIONS.find((c) => c.id === tool)!;
  return INFO[tool];
}

export const RULER_ICON = <Ruler size={SIZE} aria-hidden="true" />;

export function isShapeTool(tool: GeometryTool): tool is ShapeTool {
  return (SHAPE_TOOLS as readonly string[]).includes(tool);
}
