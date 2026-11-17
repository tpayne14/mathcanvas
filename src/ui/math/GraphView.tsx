import JXG from "jsxgraph";
// jsxgraph's package "exports" don't list its stylesheet, so import it by path.
import "../../../node_modules/jsxgraph/distrib/jsxgraph.css";
import { useEffect, useRef } from "react";
import type { Graph, Viewport } from "../../doc/types";
import { parseFunction } from "../../math/functions";
import { parameterValues } from "../../math/graph";
import { traceImplicit } from "../../math/implicit";
import { fingerDistance, Pinch } from "../pinch";
import { moveView, tidyView, wheelScale, type ScreenPoint } from "./graphGestures";

export type GraphContent = Pick<Graph, "functions" | "plotPoints" | "parameters" | "viewport">;

export interface GraphViewProps {
  graph: GraphContent;
  /** Called when the student finishes dragging a point (already snapped). */
  onMovePoint?(pointId: string, x: number, y: number): void;
  /**
   * The graph is being edited: dragging it (with a mouse or one finger) moves its
   * view, and a pinch or the mouse wheel zooms. Its points still drag as before.
   */
  interactive?: boolean;
  /** The view after a drag, pinch or scroll has finished, rounded to tidy numbers. */
  onViewChange?(viewport: Viewport): void;
}

/** A tidy step for snapping points: about 1/40 of the visible width (…, 0.25, 0.5, 1, 2, 5, …). */
function snapStep(range: number): number {
  const raw = range / 40;
  const power = 10 ** Math.floor(Math.log10(raw));
  const scaled = raw / power;
  const nice = scaled < 1.5 ? 1 : scaled < 3.5 ? 2.5 : scaled < 7.5 ? 5 : 10;
  return nice * power;
}

/** Screen pixels per cell when tracing an equation that isn't solved for x or y. */
const TRACE_CELL = 4;

/** How long the wheel has to rest before a zoom by wheel is saved. */
const WHEEL_REST_MS = 300;

const sameView = (a: Viewport, b: Viewport) =>
  a.xMin === b.xMin && a.xMax === b.xMax && a.yMin === b.yMin && a.yMax === b.yMax;

/**
 * Draws a graph with JSXGraph. Purely visual (hidden from screen readers):
 * the outline and details panel describe it in words and offer typed controls,
 * the View section among them.
 */
export function GraphView({ graph, onMovePoint, interactive = false, onViewChange }: GraphViewProps) {
  const outer = useRef<HTMLDivElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const board = useRef<JXG.Board | null>(null);
  // What's on screen: the saved view, or where a drag or pinch has it now.
  const shown = useRef<Viewport>(graph.viewport);
  const saved = useRef<Viewport>(graph.viewport);
  const callbacks = useRef({ onMovePoint, onViewChange });
  useEffect(() => {
    callbacks.current = { onMovePoint, onViewChange };
  });

  useEffect(() => {
    const el = container.current;
    if (!el) return;
    const { xMin, xMax, yMin, yMax } = graph.viewport;
    shown.current = graph.viewport;
    saved.current = graph.viewport;
    const b = JXG.JSXGraph.initBoard(el, {
      boundingbox: [xMin, yMax, xMax, yMin],
      axis: true,
      grid: true,
      keepAspectRatio: false,
      showCopyright: false,
      showNavigation: false,
      showInfobox: false,
      // Moving and zooming the view is handled below (with a pinch threshold), not by JSXGraph.
      pan: { enabled: false },
      zoom: { wheel: false, ...({ enabled: false, pinch: false } as object) },
      // Not in the type definitions, but supported: keep points out of the tab order
      // (the details panel is the keyboard path).
      ...({ keyboard: { enabled: false } } as object),
      defaultAxes: {
        x: { ticks: { label: { fontSize: 14 } } },
        y: { ticks: { label: { fontSize: 14 } } },
      },
    });
    board.current = b;
    const values = parameterValues(graph.parameters);
    for (const fn of graph.functions) {
      const parsed = parseFunction(fn.latex);
      if (!parsed.ok) continue;
      const style = { strokeColor: fn.color, strokeWidth: 3, highlight: false, fixed: true };
      if (parsed.kind === "y") {
        b.create("functiongraph", [(x: number) => parsed.evaluate(x, values)], style);
      } else if (parsed.kind === "x") {
        // x = g(y): a curve through (g(t), t) for every t up the view.
        b.create(
          "curve",
          [
            (t: number) => parsed.evaluate(t, values),
            (t: number) => t,
            () => b.getBoundingBox()[3],
            () => b.getBoundingBox()[1],
          ],
          style,
        );
      } else {
        // Anything else: traced afresh across whatever the view shows.
        const level = parsed.level(values);
        const curve = b.create("curve", [[], []], style) as JXG.Curve & { updateDataArray(): void };
        curve.updateDataArray = function (this: JXG.Curve) {
          const [left, top, right, bottom] = b.getBoundingBox() as [number, number, number, number];
          const traced = traceImplicit(
            level,
            { xMin: left, xMax: right, yMin: bottom, yMax: top },
            b.canvasWidth / TRACE_CELL,
            b.canvasHeight / TRACE_CELL,
          );
          this.dataX = traced.xs;
          this.dataY = traced.ys;
        };
      }
    }
    const snapX = snapStep(xMax - xMin);
    const snapY = snapStep(yMax - yMin);
    for (const point of graph.plotPoints) {
      const p = b.create("point", [point.x, point.y], {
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
        if (p.X() !== point.x || p.Y() !== point.y) callbacks.current.onMovePoint?.(point.id, p.X(), p.Y());
      });
    }
    b.update();
    return () => {
      board.current = null;
      JXG.JSXGraph.freeBoard(b);
    };
  }, [graph]);

  // While editing: drag to move the view, pinch or scroll to zoom. JSXGraph sees
  // each press first and keeps the ones that grab a point, so points still drag.
  // A pinch only zooms once the fingers clearly move apart or together (see
  // Pinch), so moving the view with two fingers doesn't flicker in and out.
  useEffect(() => {
    const el = outer.current;
    if (!interactive || !el) return;
    const pointers = new Map<number, ScreenPoint>();
    let gesture: { start: Viewport; from: ScreenPoint; pinch: Pinch | null } | null = null;
    let frame = 0;
    let wheelTimer = 0;

    const show = (view: Viewport) => {
      shown.current = view;
      board.current?.setBoundingBox([view.xMin, view.yMax, view.xMax, view.yMin], false);
    };
    const save = () => {
      window.clearTimeout(wheelTimer);
      wheelTimer = 0;
      const view = tidyView(shown.current);
      if (sameView(view, saved.current)) return;
      saved.current = view;
      callbacks.current.onViewChange?.(view);
    };
    const between = (points: ScreenPoint[]): ScreenPoint =>
      points.length >= 2 ? { x: (points[0]!.x + points[1]!.x) / 2, y: (points[0]!.y + points[1]!.y) / 2 } : points[0]!;
    // Starts again from what's shown whenever a finger lands or lifts.
    const begin = () => {
      const points = [...pointers.values()];
      gesture = points.length
        ? {
            start: shown.current,
            from: between(points),
            pinch: points.length >= 2 ? new Pinch(fingerDistance(points[0]!, points[1]!)) : null,
          }
        : null;
    };
    const apply = () => {
      frame = 0;
      const box = container.current?.getBoundingClientRect();
      if (!gesture || !box) return;
      const points = [...pointers.values()];
      const scale =
        gesture.pinch && points.length >= 2 ? gesture.pinch.scale(fingerDistance(points[0]!, points[1]!)) : 1;
      show(moveView(gesture.start, box, gesture.from, between(points), scale));
    };

    const down = (e: PointerEvent) => {
      // A press on a point never gets here: JSXGraph stops it.
      if (e.pointerType === "mouse" && e.button !== 0) return;
      e.preventDefault();
      if (wheelTimer) save();
      if (frame) {
        cancelAnimationFrame(frame);
        apply();
      }
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      begin();
    };
    const move = (e: PointerEvent) => {
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      // Every move counts toward the pinch threshold, even ones that land in the same frame.
      const points = [...pointers.values()];
      if (gesture?.pinch && points.length >= 2) gesture.pinch.scale(fingerDistance(points[0]!, points[1]!));
      if (!frame) frame = requestAnimationFrame(apply);
    };
    const up = (e: PointerEvent) => {
      if (!pointers.has(e.pointerId)) return;
      if (frame) {
        cancelAnimationFrame(frame);
        apply();
      }
      pointers.delete(e.pointerId);
      begin();
      if (!pointers.size) save();
    };
    const wheel = (e: WheelEvent) => {
      const box = container.current?.getBoundingClientRect();
      if (!box) return;
      e.preventDefault();
      e.stopPropagation();
      if (pointers.size) return;
      const at = { x: e.clientX, y: e.clientY };
      show(moveView(shown.current, box, at, at, wheelScale(e.deltaY, e.deltaMode, e.ctrlKey, box.height)));
      window.clearTimeout(wheelTimer);
      wheelTimer = window.setTimeout(save, WHEEL_REST_MS);
    };

    el.addEventListener("pointerdown", down);
    // Captured on the way down: JSXGraph stops touch moves from bubbling up from the plot.
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
      el.removeEventListener("wheel", wheel);
      // Editing ended mid-gesture or while the wheel was settling: keep where it got to.
      if (pointers.size || wheelTimer) save();
    };
  }, [interactive]);

  // See-through, so pen strokes and shapes drawn over the graph show (see excalidraw-overrides.css).
  return (
    <div ref={outer} className={`h-full w-full ${interactive ? "mc-graph-live" : ""}`}>
      <div ref={container} className="mc-graph h-full w-full" aria-hidden="true" />
    </div>
  );
}
