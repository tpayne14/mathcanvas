import JXG from "jsxgraph";
// jsxgraph's package "exports" don't list its stylesheet, so import it by path.
import "../../../node_modules/jsxgraph/distrib/jsxgraph.css";
import { useEffect, useRef } from "react";
import type { Graph } from "../../doc/types";
import { parseFunction } from "../../math/functions";
import { parameterValues } from "../../math/graph";

export type GraphContent = Pick<Graph, "functions" | "plotPoints" | "parameters" | "viewport">;

export interface GraphViewProps {
  graph: GraphContent;
  /** Called when the student finishes dragging a point (already snapped). */
  onMovePoint?(pointId: string, x: number, y: number): void;
}

/** A tidy step for snapping points: about 1/40 of the visible width (…, 0.25, 0.5, 1, 2, 5, …). */
function snapStep(range: number): number {
  const raw = range / 40;
  const power = 10 ** Math.floor(Math.log10(raw));
  const scaled = raw / power;
  const nice = scaled < 1.5 ? 1 : scaled < 3.5 ? 2.5 : scaled < 7.5 ? 5 : 10;
  return nice * power;
}

/**
 * Draws a graph with JSXGraph. Purely visual (hidden from screen readers):
 * the outline and details panel describe it in words and offer typed controls.
 */
export function GraphView({ graph, onMovePoint }: GraphViewProps) {
  const container = useRef<HTMLDivElement>(null);
  const moveRef = useRef(onMovePoint);
  useEffect(() => {
    moveRef.current = onMovePoint;
  });

  useEffect(() => {
    const el = container.current;
    if (!el) return;
    const { xMin, xMax, yMin, yMax } = graph.viewport;
    const board = JXG.JSXGraph.initBoard(el, {
      boundingbox: [xMin, yMax, xMax, yMin],
      axis: true,
      grid: true,
      keepAspectRatio: false,
      showCopyright: false,
      showNavigation: false,
      showInfobox: false,
      pan: { enabled: false },
      zoom: { wheel: false },
      // Not in the type definitions, but supported: keep points out of the tab order
      // (the details panel is the keyboard path).
      ...({ keyboard: { enabled: false } } as object),
      defaultAxes: {
        x: { ticks: { label: { fontSize: 14 } } },
        y: { ticks: { label: { fontSize: 14 } } },
      },
    });
    const values = parameterValues(graph.parameters);
    for (const fn of graph.functions) {
      const parsed = parseFunction(fn.latex);
      if (!parsed.ok) continue;
      board.create("functiongraph", [(x: number) => parsed.evaluate(x, values)], {
        strokeColor: fn.color,
        strokeWidth: 3,
        highlight: false,
        fixed: true,
      });
    }
    const snapX = snapStep(xMax - xMin);
    const snapY = snapStep(yMax - yMin);
    for (const point of graph.plotPoints) {
      const p = board.create("point", [point.x, point.y], {
        name: point.name,
        size: 5,
        strokeColor: "#1e1e1e",
        fillColor: "#ffffff",
        strokeWidth: 3,
        snapToGrid: true,
        snapSizeX: snapX,
        snapSizeY: snapY,
        label: { fontSize: 18, offset: [10, 10] },
        showInfobox: false,
      });
      p.on("up", () => {
        if (p.X() !== point.x || p.Y() !== point.y) moveRef.current?.(point.id, p.X(), p.Y());
      });
    }
    return () => JXG.JSXGraph.freeBoard(board);
  }, [graph]);

  // See-through, so pen strokes and shapes drawn over the graph show (see excalidraw-overrides.css).
  return <div ref={container} className="mc-graph h-full w-full" aria-hidden="true" />;
}
