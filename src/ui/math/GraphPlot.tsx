import { memo, useId, useMemo } from "react";
import type { GraphFunction, GraphParameter, Viewport } from "../../doc/types";
import { parseShape } from "../../math/functions";
import { parameterValues } from "../../math/graph";
import { traceImplicit } from "../../math/implicit";
import { plotX, plotY, runsFromLists, type Runs } from "../../math/plot";
import { arrowheads, type ScreenPoint } from "./arrowheads";
import { axisSteps, gridLines } from "./gridSteps";

/**
 * A graph's plane drawn as SVG (docs/canvas-plan.md, section 4, step 15), for MathCanvas's own board: the
 * gridlines (at gridSteps' steps, numbered ones darker), the axes with an arrow at both ends, each function's
 * curve (sampled once per pixel, split at jumps and gaps: src/math/plot.ts), dashed for a strict
 * inequality, and arrowheads where a curve runs off the edge. It draws what the JSXGraph plot draws, in
 * the same colors, so the same graph looks the same on both boards; shading, numbers, placed pieces and
 * the sound cursor are drawn over it by GraphView, as they are over JSXGraph's.
 */

/** Gridline and axis colors, as JSXGraph draws them for the Excalidraw board (graphGrid.ts). */
const GRID = "#c0c0c0";
const AXIS = "#666666";
/** Screen pixels per cell when tracing an equation that isn't solved for x or y (as GraphView). */
const TRACE_CELL = 4;

export interface GraphPlotProps {
  functions: readonly GraphFunction[];
  parameters: readonly GraphParameter[];
  view: Viewport;
  /** The plot's size in board pixels. */
  width: number;
  height: number;
  lineWidth: number;
  textSize: number;
}

const fmt = (n: number) => (Math.round(n * 100) / 100).toString();

/** A path through runs of screen points: "M x y L x y …" for each. */
function pathOf(runs: readonly (readonly ScreenPoint[])[]): string {
  return runs
    .filter((r) => r.length > 1)
    .map((r) => r.map((p, i) => `${i ? "L" : "M"} ${fmt(p.x)} ${fmt(p.y)}`).join(" "))
    .join(" ");
}

export const GraphPlot = memo(function GraphPlot({
  functions,
  parameters,
  view,
  width,
  height,
  lineWidth,
  textSize,
}: GraphPlotProps) {
  const sx = width / (view.xMax - view.xMin);
  const sy = height / (view.yMax - view.yMin);
  const toScreen = (p: { x: number; y: number }): ScreenPoint => ({
    x: (p.x - view.xMin) * sx,
    y: (view.yMax - p.y) * sy,
  });

  const grid = useMemo(() => {
    if (!(width > 0 && height > 0)) return { numbered: "", between: "" };
    const x = axisSteps(sx, textSize, width);
    const y = axisSteps(sy, textSize, height);
    const lines = (numbered: boolean) => {
      const parts: string[] = [];
      for (const at of numbered
        ? gridLines(view.xMin, view.xMax, x.label)
        : gridLines(view.xMin, view.xMax, x.line, x.label)) {
        const px = fmt((at - view.xMin) * sx);
        parts.push(`M ${px} 0 L ${px} ${fmt(height)}`);
      }
      for (const at of numbered
        ? gridLines(view.yMin, view.yMax, y.label)
        : gridLines(view.yMin, view.yMax, y.line, y.label)) {
        const py = fmt((view.yMax - at) * sy);
        parts.push(`M 0 ${py} L ${fmt(width)} ${py}`);
      }
      return parts.join(" ");
    };
    return { numbered: lines(true), between: lines(false) };
  }, [view, width, height, sx, sy, textSize]);

  const curves = useMemo(() => {
    if (!(width > 0 && height > 0)) return [];
    const values = parameterValues(parameters);
    return functions.flatMap((fn) => {
      const shape = parseShape(fn.latex);
      if (!shape.ok) return [];
      // Each part of a compound function has its own boundary: the first keeps the function's id.
      return shape.parts.flatMap((parsed, index) => {
        let runs: Runs;
        if (parsed.kind === "y") runs = plotY((x) => parsed.evaluate(x, values), view, width);
        else if (parsed.kind === "x") runs = plotX((y) => parsed.evaluate(y, values), view, height);
        else {
          const found = traceImplicit(parsed.level(values), view, width / TRACE_CELL, height / TRACE_CELL);
          runs = runsFromLists(found.xs, found.ys);
        }
        const screen = runs.map((r) => r.map(toScreen));
        const flat: ScreenPoint[] = [];
        screen.forEach((r, i) => {
          if (i) flat.push({ x: Number.NaN, y: Number.NaN });
          flat.push(...r);
        });
        // An equation's curve that carries on past the edge gets arrows there (not an inequality's boundary).
        const heads = parsed.inequality ? [] : arrowheads(flat, width, height, Math.max(1, lineWidth / 3));
        return [
          {
            id: index ? `${fn.id}-${index + 1}` : fn.id,
            color: fn.color,
            d: pathOf(screen),
            dashed: Boolean(fn.dash || parsed.inequality?.strict),
            arrows: heads.map((t) => `M ${t.map((p) => `${fmt(p.x)} ${fmt(p.y)}`).join(" L ")} Z`).join(" "),
          },
        ];
      });
    });
    // toScreen depends only on view, width and height.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [functions, parameters, view, width, height, lineWidth]);

  // Each graph's own marker, since a page may hold several graphs.
  const arrowId = `mc-axis-arrow-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const axisWidth = Math.max(1.5, lineWidth * 0.4);
  const xAxis = view.yMin <= 0 && view.yMax >= 0 ? (view.yMax - 0) * sy : null;
  const yAxis = view.xMin <= 0 && view.xMax >= 0 ? (0 - view.xMin) * sx : null;
  return (
    <svg
      width={width || undefined}
      height={height || undefined}
      className="absolute inset-0 overflow-hidden"
      aria-hidden="true"
      data-plot="svg"
    >
      <defs>
        <marker
          id={arrowId}
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="8"
          markerHeight="8"
          orient="auto-start-reverse"
        >
          <path d="M 0 0 L 10 5 L 0 10 Z" fill={AXIS} />
        </marker>
      </defs>
      <path data-gridlines="between" d={grid.between} stroke={GRID} strokeOpacity={0.5} strokeWidth={1} fill="none" />
      <path data-gridlines="numbered" d={grid.numbered} stroke={GRID} strokeWidth={1} fill="none" />
      {xAxis !== null ? (
        <line
          data-axis="x"
          x1={0}
          y1={xAxis}
          x2={width}
          y2={xAxis}
          stroke={AXIS}
          strokeWidth={axisWidth}
          markerStart={`url(#${arrowId})`}
          markerEnd={`url(#${arrowId})`}
        />
      ) : null}
      {yAxis !== null ? (
        <line
          data-axis="y"
          x1={yAxis}
          y1={height}
          x2={yAxis}
          y2={0}
          stroke={AXIS}
          strokeWidth={axisWidth}
          markerStart={`url(#${arrowId})`}
          markerEnd={`url(#${arrowId})`}
        />
      ) : null}
      {curves.map((c) => (
        <g key={c.id}>
          <path
            data-function={c.id}
            d={c.d}
            fill="none"
            stroke={c.color}
            strokeWidth={`${lineWidth}px`}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={c.dashed ? `${lineWidth * 2} ${lineWidth * 2}` : undefined}
          />
          {c.arrows ? <path d={c.arrows} fill={c.color} stroke={c.color} strokeWidth={1} /> : null}
        </g>
      ))}
    </svg>
  );
});
