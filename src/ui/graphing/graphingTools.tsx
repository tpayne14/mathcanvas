import { Hand, MousePointer2, PaintBucket } from "lucide-react";
import type { ReactNode } from "react";
import { LINE_TOOLS, PLANE_TOOLS, type GraphingTool, type PieceTool } from "./pieceEdits";

const SIZE = 26;

/** A small drawing for a sidebar item, in the button's own color. */
function icon(children: ReactNode) {
  return (
    <svg
      width={SIZE}
      height={SIZE}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.5}
      strokeLinecap="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

const arrow = (x: number, y: number, angle: number) => {
  const r = (a: number) => [x + 4.5 * Math.cos(a), y + 4.5 * Math.sin(a)];
  const [p, q] = [r(angle + Math.PI * 0.8), r(angle - Math.PI * 0.8)];
  return <polygon points={`${x},${y} ${p![0]},${p![1]} ${q![0]},${q![1]}`} fill="currentColor" stroke="none" />;
};

const ICONS: Record<GraphingTool, ReactNode> = {
  select: <MousePointer2 size={SIZE} aria-hidden="true" />,
  pan: <Hand size={SIZE} aria-hidden="true" />,
  closedPoint: icon(
    <>
      <circle cx={12} cy={12} r={6} fill="currentColor" />
    </>,
  ),
  openPoint: icon(
    <>
      <circle cx={12} cy={12} r={6} />
    </>,
  ),
  line: icon(
    <>
      <line x1={4} y1={20} x2={20} y2={4} />
      {arrow(22, 2, -Math.PI / 4)}
      {arrow(2, 22, (Math.PI * 3) / 4)}
      <circle cx={9} cy={15} r={2} fill="currentColor" />
      <circle cx={15} cy={9} r={2} fill="currentColor" />
    </>,
  ),
  dashedLine: icon(
    <>
      <line x1={4} y1={20} x2={20} y2={4} strokeDasharray="3.5 3" strokeLinecap="butt" />
      {arrow(22, 2, -Math.PI / 4)}
      {arrow(2, 22, (Math.PI * 3) / 4)}
      <circle cx={9} cy={15} r={2} fill="currentColor" />
      <circle cx={15} cy={9} r={2} fill="currentColor" />
    </>,
  ),
  segment: icon(
    <>
      <line x1={5} y1={19} x2={19} y2={5} />
      <circle cx={5} cy={19} r={2.5} fill="currentColor" />
      <circle cx={19} cy={5} r={2.5} fill="currentColor" />
    </>,
  ),
  dashedSegment: icon(
    <>
      <line x1={5} y1={19} x2={19} y2={5} strokeDasharray="3.5 3" strokeLinecap="butt" />
      <circle cx={5} cy={19} r={2.5} fill="currentColor" />
      <circle cx={19} cy={5} r={2.5} fill="currentColor" />
    </>,
  ),
  shade: <PaintBucket size={SIZE} aria-hidden="true" />,
  lineSegment: icon(
    <>
      <line x1={5} y1={12} x2={19} y2={12} strokeWidth={3.5} />
      <circle cx={5} cy={12} r={3} fill="currentColor" />
      <circle cx={19} cy={12} r={3} fill="currentColor" />
    </>,
  ),
  ray: icon(
    <>
      <line x1={5} y1={12} x2={19} y2={12} strokeWidth={3.5} />
      <circle cx={5} cy={12} r={3} fill="currentColor" />
      {arrow(23, 12, 0)}
    </>,
  ),
};

export interface GraphingToolInfo {
  readonly tool: GraphingTool;
  readonly label: string;
  /** What it does, for its tooltip and for screen readers. */
  readonly hint: string;
  readonly icon: ReactNode;
  /** Its key: S and M like the board's Select and Move, numbers for what can be placed. */
  readonly key: string;
}

const INFO: Record<GraphingTool, { label: string; hint: string }> = {
  select: {
    label: "Select",
    hint: "Drag what's placed to move it; tap it for its options; drag a box to select several",
  },
  pan: { label: "Move and zoom", hint: "Drag to move the graph's view; pinch or scroll to zoom" },
  closedPoint: { label: "Closed point", hint: "A filled dot" },
  openPoint: { label: "Open point", hint: "An open circle" },
  line: { label: "Line", hint: "A solid line through two points, across the whole graph" },
  dashedLine: { label: "Dashed line", hint: "A dashed line through two points, across the whole graph" },
  segment: { label: "Segment", hint: "A solid line segment between two points" },
  dashedSegment: { label: "Dashed segment", hint: "A dashed line segment between two points" },
  shade: { label: "Shade", hint: "Shades the area between lines where you tap" },
  lineSegment: { label: "Segment", hint: "A thick stretch between two numbers" },
  ray: { label: "Ray", hint: "A thick stretch from a number off to one side" },
};

/** The sidebar's items, in order, for a coordinate plane or a number line. */
export function graphingTools(numberLine: boolean): GraphingToolInfo[] {
  const pieces: readonly PieceTool[] = numberLine ? LINE_TOOLS : PLANE_TOOLS;
  return [
    { tool: "select", key: "S", icon: ICONS.select, ...INFO.select },
    { tool: "pan", key: "M", icon: ICONS.pan, ...INFO.pan },
    ...pieces.map((tool, i) => ({ tool, key: String(i + 1), icon: ICONS[tool], ...INFO[tool] })),
  ];
}

export function isPieceTool(tool: GraphingTool): tool is PieceTool {
  return tool !== "select" && tool !== "pan";
}
