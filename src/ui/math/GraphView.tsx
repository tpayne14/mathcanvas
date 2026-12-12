import JXG from "jsxgraph";
// jsxgraph's package "exports" don't list its stylesheet, so import it by path.
import "../../../node_modules/jsxgraph/distrib/jsxgraph.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { useGraphSound } from "../../audio/graphSound";
import { graphLineWidth, graphTextSize } from "../../doc/factories";
import type { Graph, Viewport } from "../../doc/types";
import { PiecewiseMarks } from "./PiecewiseMarks";
import { HATCH_ALPHA, onPattern, type Pattern } from "./hatch";
import { parseShape, shapeHolds, type ParameterValues, type Shape } from "../../math/functions";
import { parameterValues } from "../../math/graph";
import { traceImplicit } from "../../math/implicit";
import type { PlanePieces as Pieces } from "../../math/pieces";
import { arrowheads } from "./arrowheads";
import { axisNumbers } from "./axisNumbers";
import { sameView } from "./graphGestures";
import { addGrid } from "./graphGrid";
import { GraphPlot } from "./GraphPlot";
import { PlanePieces } from "./PlanePieces";
import { useViewGestures } from "./useViewGestures";

// A function graph's x coordinate is the JessieCode string "x" inside JSXGraph, which it compiles with `eval` unless
// this is off. The page's Content-Security-Policy has no 'unsafe-eval', so JessieCode interprets it instead.
(JXG.Options as { jc: { compile: boolean } }).jc.compile = false;

export type GraphContent = Pick<Graph, "functions" | "plotPoints" | "parameters" | "viewport"> &
  Partial<Pick<Graph, "display" | "lineWidth" | "textSize" | "plotLines" | "shadedRegions" | "numberLinePieces">>;

export interface GraphViewProps {
  graph: GraphContent;
  /** The graph's id, to show where its sound is (the playhead, or the point being explored). */
  id?: string;
  /** Called when the student finishes dragging a point (already snapped). */
  onMovePoint?(pointId: string, x: number, y: number): void;
  /** The points drag even when the graph is not `interactive` (on the board, with the Select tool). */
  draggablePoints?: boolean;
  /**
   * The graph is being edited: dragging it (with a mouse or one finger) moves its
   * view, and a pinch or the mouse wheel zooms. Its points still drag as before.
   */
  interactive?: boolean;
  /** The view after a drag, pinch or scroll has finished, rounded to tidy numbers. */
  onViewChange?(viewport: Viewport): void;
  /** The view on screen while a drag, pinch or scroll is under way (null once it's saved). */
  onLiveView?(viewport: Viewport | null): void;
  /**
   * What to draw for the placed points, lines and shading, instead of the
   * graph's own (Interactive graphing shows them as they're dragged), and how.
   */
  pieces?: Pieces;
  piecesHitWidth?: number;
  /** Pieces to show as picked out (being dragged, or selected). */
  highlight?: readonly string[];
  /**
   * Draw the plane as our own SVG (GraphPlot, docs/canvas-plan.md step 15) instead of with JSXGraph: on
   * MathCanvas's own board. The Excalidraw board and Interactive graphing keep JSXGraph until 1.8.
   */
  svg?: boolean;
}

/** Screen pixels per cell when tracing an equation that isn't solved for x or y. */
const TRACE_CELL = 4;

/** Pixels per cell when shading an inequality's region (smoothed when stretched to fit). */
const SHADE_CELL = 2;
/** How strongly a region is shaded: see-through, so overlapping regions show. */
const SHADE_ALPHA = 0.22;

interface Region {
  holds(x: number, y: number): boolean;
  color: readonly [number, number, number];
  /** Shaded in this pattern instead of a plain fill. */
  pattern?: Pattern;
}

function rgbOf(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.replace("#", "").slice(0, 6), 16);
  return Number.isFinite(n) ? [(n >> 16) & 255, (n >> 8) & 255, n & 255] : [25, 113, 194];
}

/**
 * Shades where each inequality holds, one see-through layer per inequality in
 * its color, laid over each other where they overlap.
 */
function paintRegions(canvas: HTMLCanvasElement | null, board: JXG.Board, regions: readonly Region[]) {
  const [left, top, right, bottom] = board.getBoundingBox() as [number, number, number, number];
  paintRegionsIn(
    canvas,
    { xMin: left, xMax: right, yMin: bottom, yMax: top },
    board.canvasWidth,
    board.canvasHeight,
    regions,
  );
}

/** Shades the regions for a view shown `pixelsWide` by `pixelsHigh` (JSXGraph's board, or the SVG plot's box). */
function paintRegionsIn(
  canvas: HTMLCanvasElement | null,
  view: Viewport,
  pixelsWide: number,
  pixelsHigh: number,
  regions: readonly Region[],
) {
  const context = canvas?.getContext("2d");
  if (!canvas || !context) return;
  const width = Math.max(1, Math.round(pixelsWide / SHADE_CELL));
  const height = Math.max(1, Math.round(pixelsHigh / SHADE_CELL));
  canvas.width = width;
  canvas.height = height;
  if (!regions.length) return;
  const [left, top, right, bottom] = [view.xMin, view.yMax, view.xMax, view.yMin];
  const image = context.createImageData(width, height);
  const data = image.data;
  for (let j = 0; j < height; j++) {
    const y = top - ((j + 0.5) / height) * (top - bottom);
    for (let i = 0; i < width; i++) {
      const x = left + ((i + 0.5) / width) * (right - left);
      let [r, g, b, a] = [0, 0, 0, 0];
      for (const region of regions) {
        if (region.pattern && !onPattern(region.pattern, i, j)) continue;
        if (!region.holds(x, y)) continue;
        // This layer over what's there so far.
        const alpha = region.pattern ? HATCH_ALPHA : SHADE_ALPHA;
        const out = alpha + a * (1 - alpha);
        const keep = (a * (1 - alpha)) / out;
        r = region.color[0] * (alpha / out) + r * keep;
        g = region.color[1] * (alpha / out) + g * keep;
        b = region.color[2] * (alpha / out) + b * keep;
        a = out;
      }
      const k = (j * width + i) * 4;
      data[k] = r;
      data[k + 1] = g;
      data[k + 2] = b;
      data[k + 3] = Math.round(a * 255);
    }
  }
  context.putImageData(image, 0, 0);
}

/**
 * Where a function's inequality (or inequalities, joined by and or or) holds, in its color: a plain fill for one,
 * diagonal hatching for ≠, cross-hatching for "and" and horizontal lines for "or", so none needs its color to be told.
 */
function regionOf(shape: Extract<Shape, { ok: true }>, values: ParameterValues, color: string): Region | null {
  if (!shape.parts.some((part) => part.inequality)) return null;
  const pattern: Pattern | undefined =
    shape.mode === "and"
      ? "cross"
      : shape.mode === "or"
        ? "horizontal"
        : shape.parts[0]!.inequality?.sign === 0
          ? "diagonal"
          : undefined;
  return { holds: shapeHolds(shape, values), color: rgbOf(color), ...(pattern ? { pattern } : {}) };
}

/** Each inequality's region, in its color: where it holds. */
function regionsOf(graph: Pick<GraphContent, "functions" | "parameters">): Region[] {
  const values = parameterValues(graph.parameters);
  return graph.functions.flatMap((fn) => {
    const shape = parseShape(fn.latex);
    const region = shape.ok ? regionOf(shape, values, fn.color) : null;
    return region ? [region] : [];
  });
}

/**
 * Arrowheads, in the curve's color, wherever it runs off the graph. They're a
 * filled curve of their own, worked out from the points the curve was just
 * drawn through each time the board redraws.
 */
function addArrowheads(board: JXG.Board, curve: JXG.Curve, color: string, size: number) {
  const arrows = board.create("curve", [[], []], {
    strokeColor: color,
    fillColor: color,
    fillOpacity: 1,
    strokeWidth: 1,
    highlight: false,
    fixed: true,
  }) as JXG.Curve & { updateDataArray(): void };
  const drawn = curve as unknown as { points: { scrCoords: number[] }[]; numberPoints: number };
  arrows.updateDataArray = function (this: JXG.Curve) {
    const points = drawn.points
      .slice(0, drawn.numberPoints)
      .map((p) => ({ x: p.scrCoords[1] ?? Number.NaN, y: p.scrCoords[2] ?? Number.NaN }));
    const xs: number[] = [];
    const ys: number[] = [];
    for (const triangle of arrowheads(points, board.canvasWidth, board.canvasHeight, size)) {
      if (xs.length) {
        xs.push(Number.NaN);
        ys.push(Number.NaN);
      }
      for (const corner of [...triangle, triangle[0]!]) {
        const at = new JXG.Coords(JXG.COORDS_BY_SCREEN, [corner.x, corner.y], board).usrCoords;
        xs.push(at[1]!);
        ys.push(at[2]!);
      }
    }
    this.dataX = xs;
    this.dataY = ys;
  };
}

/**
 * Draws a graph with JSXGraph. Purely visual (hidden from screen readers):
 * the outline and details panel describe it in words and offer typed controls,
 * the View section among them.
 */
export function GraphView({
  graph,
  id,
  onMovePoint,
  draggablePoints = false,
  interactive = false,
  onViewChange,
  onLiveView,
  pieces,
  piecesHitWidth,
  highlight,
  svg = false,
}: GraphViewProps) {
  const outer = useRef<HTMLDivElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const shade = useRef<HTMLCanvasElement>(null);
  const board = useRef<JXG.Board | null>(null);
  // Shades the inequalities' regions for the view on screen.
  const paint = useRef<() => void>(() => {});
  // What's on screen: the saved view, or where a drag or pinch has it now.
  const shown = useRef<Viewport>(graph.viewport);
  const saved = useRef<Viewport>(graph.viewport);
  // The same, for what's drawn over the plot (placed pieces), while a gesture is under way.
  const [live, setLive] = useState<{ view: Viewport; over: Viewport } | null>(null);
  const callbacks = useRef({ onMovePoint, onViewChange, onLiveView });
  useEffect(() => {
    callbacks.current = { onMovePoint, onViewChange, onLiveView };
  });
  const lineWidth = graphLineWidth(graph);
  const textSize = graphTextSize(graph);
  // The plot is drawn afresh only when what it plots changes, not when pieces move.
  const plot = useMemo(
    () => ({ functions: graph.functions, parameters: graph.parameters, viewport: graph.viewport, lineWidth, textSize }),
    [graph.functions, graph.parameters, graph.viewport, lineWidth, textSize],
  );

  // The SVG plot's size in board pixels (the board's zoom doesn't change it, nor its gridlines).
  const [box, setBox] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const el = container.current;
    if (!svg || !el) return;
    const measure = () => {
      const width = el.offsetWidth;
      const height = el.offsetHeight;
      setBox((b) => (b.width === width && b.height === height ? b : { width, height }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [svg]);

  useEffect(() => {
    const el = container.current;
    if (!el || svg) return;
    const { xMin, xMax, yMin, yMax } = plot.viewport;
    shown.current = plot.viewport;
    saved.current = plot.viewport;
    const { lineWidth, textSize } = plot;
    // Ticks on the axes at a tidy step (1, 2 or 5 × 10ⁿ) that addGrid works out,
    // with gridlines between them. Their numbers are written by AxisNumbers.
    // Each axis has an arrow at both ends: it carries on both ways.
    const arrow = { type: 1, size: 8, highlightSize: 8 };
    const axis = {
      strokeWidth: Math.max(1.5, lineWidth * 0.4),
      firstArrow: arrow,
      lastArrow: arrow,
      ticks: { drawLabels: false, insertTicks: false, minorTicks: 0 },
    };
    const b = JXG.JSXGraph.initBoard(el, {
      boundingbox: [xMin, yMax, xMax, yMin],
      axis: true,
      grid: false,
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
      defaultAxes: { x: axis, y: axis },
    });
    board.current = b;
    addGrid(b, textSize);
    const values = parameterValues(plot.parameters);
    const regions: Region[] = [];
    for (const fn of plot.functions) {
      const shape = parseShape(fn.latex);
      if (!shape.ok) continue;
      const region = regionOf(shape, values, fn.color);
      if (region) regions.push(region);
      for (const parsed of shape.parts) {
        // An inequality's boundary is dashed when it isn't included (< and >).
        const style = {
          strokeColor: fn.color,
          strokeWidth: lineWidth,
          highlight: false,
          fixed: true,
          dash: parsed.inequality?.strict ? 2 : 0,
          // Dashes grow with the line, so a thick dashed boundary still reads as dashed.
          dashScale: true,
        };
        let curve: JXG.Curve;
        if (parsed.kind === "y") {
          curve = b.create("functiongraph", [(x: number) => parsed.evaluate(x, values)], style);
        } else if (parsed.kind === "x") {
          // x = g(y): a curve through (g(t), t) for every t up the view.
          curve = b.create(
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
          const traced = b.create("curve", [[], []], style) as JXG.Curve & { updateDataArray(): void };
          traced.updateDataArray = function (this: JXG.Curve) {
            const [left, top, right, bottom] = b.getBoundingBox() as [number, number, number, number];
            const found = traceImplicit(
              level,
              { xMin: left, xMax: right, yMin: bottom, yMax: top },
              b.canvasWidth / TRACE_CELL,
              b.canvasHeight / TRACE_CELL,
            );
            this.dataX = found.xs;
            this.dataY = found.ys;
          };
          curve = traced;
        }
        // An equation's curve that carries on past the edge gets arrows there.
        // (Made after its curve, so it's redrawn after it, from where it was drawn.)
        if (!parsed.inequality) addArrowheads(b, curve, fn.color, Math.max(1, lineWidth / 3));
      }
    }
    // Inequalities' regions, shaded on a canvas behind the plot, again whenever the view moves.
    paint.current = () => paintRegions(shade.current, b, regions);
    paint.current();
    // Points, lines and shading placed on the graph are drawn over it (PlanePieces).
    b.fullUpdate();
    return () => {
      board.current = null;
      paint.current = () => {};
      JXG.JSXGraph.freeBoard(b);
    };
  }, [plot, svg]);

  // While editing: drag to move the view, pinch or scroll to zoom. JSXGraph sees
  // each press first and keeps the ones that grab a point, so points still drag.
  useViewGestures(outer, interactive, {
    area: () => container.current?.getBoundingClientRect() ?? null,
    shown: () => shown.current,
    show: (view) => {
      shown.current = view;
      board.current?.setBoundingBox([view.xMin, view.yMax, view.xMax, view.yMin], false);
      paint.current();
      setLive({ view, over: saved.current });
      callbacks.current.onLiveView?.(view);
    },
    done: (view) => {
      callbacks.current.onLiveView?.(null);
      if (sameView(view, saved.current)) {
        setLive(null);
        return;
      }
      saved.current = view;
      callbacks.current.onViewChange?.(view);
    },
  });
  // Until the view a gesture ended on is saved (and drawn afresh), pieces stay where it left them.
  const view = live && live.over === graph.viewport ? live.view : graph.viewport;
  // The SVG plot follows a gesture as it goes, and the saved view after (as the pieces do).
  const liveView = view;
  const regions = useMemo(() => (svg ? regionsOf(plot) : []), [svg, plot]);
  useEffect(() => {
    if (!svg) return;
    paintRegionsIn(shade.current, liveView, box.width, box.height, regions);
  }, [svg, liveView, box.width, box.height, regions]);

  // See-through, so pen strokes and shapes drawn over the graph show (see excalidraw-overrides.css).
  return (
    <div ref={outer} className={`relative h-full w-full ${interactive ? "mc-graph-live" : ""}`}>
      <canvas
        ref={shade}
        aria-hidden="true"
        data-testid="graph-shading"
        className="pointer-events-none absolute inset-0 h-full w-full"
      />
      <div ref={container} className="mc-graph relative h-full w-full" aria-hidden="true">
        {svg ? (
          <GraphPlot
            functions={plot.functions}
            parameters={plot.parameters}
            view={liveView}
            width={box.width}
            height={box.height}
            lineWidth={lineWidth}
            textSize={textSize}
          />
        ) : null}
      </div>
      <PiecewiseMarks
        functions={plot.functions}
        parameters={plot.parameters}
        view={liveView}
        width={box.width}
        height={box.height}
        lineWidth={lineWidth}
      />
      <AxisNumbers view={view} textSize={textSize} />
      <PlanePieces
        pieces={pieces ?? graph}
        view={view}
        lineWidth={lineWidth}
        textSize={textSize}
        onMovePoint={interactive || draggablePoints ? onMovePoint : undefined}
        hitWidth={piecesHitWidth}
        highlight={highlight}
        functions={graph.functions}
        parameters={graph.parameters}
      />
      {id ? <SoundCursor graphId={id} viewport={view} size={lineWidth} /> : null}
    </div>
  );
}

/** Lighter, for the numbers of an axis that's out of view (still over 4.5:1 on white). */
export const PINNED_NUMBER = "#6c757d";
/** The numbers' color, like the number line's. */
const NUMBER = "#1e1e1e";

/**
 * The numbers along a graph's axes (see axisNumbers), drawn over the plot in
 * board units, each with a white edge so a curve or gridline under it doesn't
 * blur it. An axis panned out of view keeps its numbers at the graph's edge,
 * lighter. Purely visual: the outline and details panel give the view in words.
 */
function AxisNumbers({ view, textSize }: { view: Viewport; textSize: number }) {
  const svg = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const el = svg.current?.parentElement;
    if (!el) return;
    const measure = () => setSize({ width: el.offsetWidth, height: el.offsetHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const { numbers, text } = useMemo(() => axisNumbers(view, size, textSize), [view, size, textSize]);
  return (
    <svg
      ref={svg}
      aria-hidden="true"
      data-testid="axis-numbers"
      className="pointer-events-none absolute inset-0 overflow-hidden"
      width={size.width || undefined}
      height={size.height || undefined}
      fontSize={text}
      strokeWidth={Math.max(2, text * 0.2)}
      stroke="#ffffff"
      strokeLinejoin="round"
      style={{ userSelect: "none", paintOrder: "stroke" }}
    >
      {numbers.map((n) => (
        <text
          key={`${n.axis}${n.value}`}
          data-axis-number={n.axis}
          data-pinned={n.pinned ? "" : undefined}
          x={n.x}
          y={n.y}
          textAnchor={n.anchor}
          fill={n.pinned ? PINNED_NUMBER : NUMBER}
        >
          {n.text}
        </text>
      ))}
    </svg>
  );
}

/**
 * Where the graph's sound is: a guide line across the graph and a ring on the
 * curve, in the curve's color, moving as it plays or as it's explored step by
 * step. Its own component, so the playhead moving doesn't redraw the graph.
 */
function SoundCursor({ graphId, viewport: v, size }: { graphId: string; viewport: Viewport; size: number }) {
  const cursor = useGraphSound((s) => (s.cursor?.graphId === graphId ? s.cursor : null));
  if (!cursor) return null;
  const left = (x: number) => `${((x - v.xMin) / (v.xMax - v.xMin)) * 100}%`;
  const top = (y: number) => `${((v.yMax - y) / (v.yMax - v.yMin)) * 100}%`;
  const ring = size * 2 + 10;
  return (
    <div aria-hidden="true" data-testid="graph-cursor" className="pointer-events-none absolute inset-0 overflow-hidden">
      {cursor.along === "x" ? (
        <div
          className="absolute top-0 bottom-0 -translate-x-1/2 border-l-2 border-dashed border-[#1e1e1e]/50"
          style={{ left: left(cursor.at) }}
        />
      ) : (
        <div
          className="absolute right-0 left-0 -translate-y-1/2 border-t-2 border-dashed border-[#1e1e1e]/50"
          style={{ top: top(cursor.at) }}
        />
      )}
      {cursor.points.map((p, i) => (
        <div
          key={i}
          data-testid="graph-cursor-point"
          className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_0_2px_#1e1e1e]"
          style={{
            left: left(p.x),
            top: top(p.y),
            width: ring,
            height: ring,
            border: `${Math.max(3, size * 0.8)}px solid ${cursor.color}`,
          }}
        />
      ))}
    </div>
  );
}
