import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import type { GraphFunction, GraphLine, GraphParameter, GraphPoint, Viewport } from "../../doc/types";
import { parameterValues } from "../../math/graph";
import { curveSides, onKeptSides } from "../../math/regionSides";
import {
  clipLine,
  endOpen,
  freePoint,
  linesOf,
  regionPolygon,
  regionsOf,
  snapPoint,
  type PlanePieces as Pieces,
} from "../../math/pieces";
import { isCrossingId } from "../../doc/linkedFunctions";
import { isTablePointId } from "../../doc/tablePoints";
import { arrowheads } from "./arrowheads";
import { gridSpacing } from "./gridSteps";

/** Dark ink: the color of points from before points had colors, and of names. */
export const INK = "#1e1e1e";
/** How strongly a region is shaded: see-through, like an inequality's shading, so overlaps show. */
export const PIECE_SHADE = 0.22;

/** How big a point and a line's own points (the same) are drawn, in board units, for a graph's line width. */
function pieceSizes(lineWidth: number) {
  return {
    point: Math.max(6, lineWidth * 1.3),
    pointStroke: Math.max(2.5, lineWidth * 0.55),
  };
}

/** Where a value is drawn across and down the plot, in board units, for a view drawn `width` × `height`. */
function plotMapping(view: Viewport, width: number, height: number) {
  return {
    x: (x: number) => ((x - view.xMin) / (view.xMax - view.xMin)) * width,
    y: (y: number) => ((view.yMax - y) / (view.yMax - view.yMin)) * height,
  };
}

export interface PlanePiecesProps {
  pieces: Pieces;
  view: Viewport;
  lineWidth: number;
  textSize: number;
  /**
   * While the graph is being edited, its points (not its lines) can be dragged,
   * snapped to the gridlines it shows; this is called once one is let go somewhere new.
   */
  onMovePoint?(pointId: string, x: number, y: number): void;
  /**
   * Interactive graphing: lines and shaded regions catch the pointer (a line by
   * a band this wide around it, in board units), marked with `data-piece`.
   */
  hitWidth?: number;
  /** Pieces to show as picked out (being dragged, or selected). */
  highlight?: readonly string[];
  /**
   * The graph's own functions and their sliders' values: a shaded region also keeps to the side of each
   * function's curve that it was placed on (the owner's request, 30 November 2026).
   */
  functions?: readonly GraphFunction[];
  parameters?: readonly GraphParameter[];
}

/** Board units per cell of a region's curve mask: fine enough that its edge follows the curve. */
const MASK_CELL = 2;

/**
 * Where a region keeps to the sides of the graph's curves, as a mask image (white where it's shaded) for a
 * plot `width` × `height` board units showing `view`; null when no curve cuts it.
 */
function curveMask(
  at: { x: number; y: number },
  functions: readonly GraphFunction[],
  parameters: readonly GraphParameter[],
  view: Viewport,
  width: number,
  height: number,
): string | null {
  const sides = curveSides(at, functions, parameterValues(parameters));
  if (!sides.length || typeof document === "undefined") return null;
  const w = Math.max(1, Math.round(width / MASK_CELL));
  const h = Math.max(1, Math.round(height / MASK_CELL));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const context = canvas.getContext("2d");
  if (!context) return null;
  const image = context.createImageData(w, h);
  for (let j = 0; j < h; j++) {
    const y = view.yMax - ((j + 0.5) / h) * (view.yMax - view.yMin);
    for (let i = 0; i < w; i++) {
      const x = view.xMin + ((i + 0.5) / w) * (view.xMax - view.xMin);
      if (!onKeptSides(sides, x, y)) continue;
      const k = (j * w + i) * 4;
      image.data[k] = image.data[k + 1] = image.data[k + 2] = image.data[k + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  return canvas.toDataURL("image/png");
}

/**
 * The points, lines, segments and shading placed on a graph, drawn over its
 * plot in board units (the board's zoom scales them like the rest of the graph).
 * Purely visual: the outline and details panel describe them.
 */
export function PlanePieces({
  pieces,
  view,
  lineWidth,
  textSize,
  onMovePoint,
  hitWidth,
  highlight,
  functions = [],
  parameters = [],
}: PlanePiecesProps) {
  const maskId = `mc-region-mask-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const svg = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  // A point being dragged in the graph editor: where it is now (snapped).
  const [drag, setDrag] = useState<{ id: string; x: number; y: number } | null>(null);
  const latest = useRef({ view, onMovePoint, points: pieces.plotPoints, textSize });
  useEffect(() => {
    latest.current = { view, onMovePoint, points: pieces.plotPoints, textSize };
  });

  useEffect(() => {
    const el = svg.current?.parentElement;
    if (!el) return;
    const measure = () => setSize({ width: el.offsetWidth, height: el.offsetHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Dragging a point while the graph is edited. Listened for natively on the
  // drawing, so the press stops here and never reaches the view's own dragging.
  const draggable = Boolean(onMovePoint);
  useEffect(() => {
    const el = svg.current;
    if (!el || !draggable) return;
    const down = (e: PointerEvent) => {
      const target = e.target instanceof Element ? e.target.closest<SVGElement>("[data-drag-point]") : null;
      const id = target?.dataset.dragPoint;
      const point = latest.current.points.find((p) => p.id === id);
      if (!point || (e.pointerType === "mouse" && e.button !== 0)) return;
      e.preventDefault();
      e.stopPropagation();
      // Snapped to the gridlines on screen; holding Ctrl (or ⌘) turns snapping off, for as long as it's held.
      const at = (client: { x: number; y: number }, free: boolean) => {
        const box = el.getBoundingClientRect();
        const v = latest.current.view;
        const x = v.xMin + ((client.x - box.left) / box.width) * (v.xMax - v.xMin);
        const y = v.yMax - ((client.y - box.top) / box.height) * (v.yMax - v.yMin);
        if (free) return freePoint({ x, y }, v);
        const size = { width: el.clientWidth, height: el.clientHeight };
        const grid = gridSpacing(v, size, latest.current.textSize);
        return snapPoint({ x, y }, v, grid);
      };
      let now = { x: point.x, y: point.y };
      let client: { x: number; y: number } | null = null;
      const move = (ev: PointerEvent) => {
        if (ev.pointerId !== e.pointerId) return;
        ev.stopPropagation();
        client = { x: ev.clientX, y: ev.clientY };
        now = at(client, ev.ctrlKey || ev.metaKey);
        setDrag({ id: point.id, ...now });
      };
      const key = (ev: KeyboardEvent) => {
        if (!client || (ev.key !== "Control" && ev.key !== "Meta")) return;
        now = at(client, ev.ctrlKey || ev.metaKey);
        setDrag({ id: point.id, ...now });
      };
      const up = (ev: PointerEvent) => {
        if (ev.pointerId !== e.pointerId) return;
        window.removeEventListener("pointermove", move, true);
        window.removeEventListener("pointerup", up, true);
        window.removeEventListener("pointercancel", up, true);
        window.removeEventListener("keydown", key, true);
        window.removeEventListener("keyup", key, true);
        setDrag(null);
        if (ev.type === "pointerup" && (now.x !== point.x || now.y !== point.y))
          latest.current.onMovePoint?.(point.id, now.x, now.y);
      };
      window.addEventListener("pointermove", move, true);
      window.addEventListener("pointerup", up, true);
      window.addEventListener("pointercancel", up, true);
      window.addEventListener("keydown", key, true);
      window.addEventListener("keyup", key, true);
    };
    // Ctrl + click is a right-click on a Mac: no menu over a point, where Ctrl turns snapping off.
    const menu = (e: MouseEvent) => {
      if (e.ctrlKey && e.target instanceof Element && e.target.closest("[data-drag-point]")) e.preventDefault();
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("contextmenu", menu);
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("contextmenu", menu);
    };
  }, [draggable]);

  const { width, height } = size;
  const regionList = regionsOf(pieces);
  // Each region's mask from the graph's curves, worked out again only when something it depends on changes.
  const masks = useMemo(
    () =>
      width > 0 && height > 0 && view.xMax > view.xMin && view.yMax > view.yMin
        ? new Map(regionList.map((r) => [r.id, curveMask(r.at, functions, parameters, view, width, height)]))
        : new Map<string, string | null>(),
    // regionList is a fresh array each render; its regions are the same objects while unchanged.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pieces.shadedRegions, functions, parameters, view, width, height],
  );
  if (!width || !height || !(view.xMax > view.xMin) || !(view.yMax > view.yMin)) {
    return <svg ref={svg} aria-hidden="true" className="pointer-events-none absolute inset-0" />;
  }
  const at = plotMapping(view, width, height);
  const lit = (id: string) => Boolean(highlight?.includes(id));
  const sizes = pieceSizes(lineWidth);
  const lines = linesOf(pieces);
  const dash = `${lineWidth * 2.4} ${lineWidth * 1.8}`;
  const parts: ReactNode[] = [];

  // Shading first, under everything else.
  regionList.forEach((region, index) => {
    const polygon = regionPolygon(region.at, lines, view);
    if (polygon.length < 3) return;
    const mask = masks.get(region.id);
    if (mask) {
      parts.push(
        <mask key={`mask-${region.id}`} id={`${maskId}-${index}`} maskUnits="userSpaceOnUse">
          <image href={mask} x={0} y={0} width={width} height={height} preserveAspectRatio="none" />
        </mask>,
      );
    }
    parts.push(
      <polygon
        mask={mask ? `url(#${maskId}-${index})` : undefined}
        key={`region-${region.id}`}
        data-region={region.id}
        data-piece={hitWidth ? region.id : undefined}
        data-part={hitWidth ? "body" : undefined}
        points={polygon.map((p) => `${at.x(p.x)},${at.y(p.y)}`).join(" ")}
        fill={region.color}
        fillOpacity={lit(region.id) ? PIECE_SHADE * 1.6 : PIECE_SHADE}
        style={hitWidth ? { pointerEvents: "fill" } : undefined}
      />,
    );
  });

  const lineEnds = (line: GraphLine): [{ x: number; y: number }, { x: number; y: number }] | null => {
    if (line.kind === "segment") return [line.a, line.b];
    return clipLine(line.a, line.b, view);
  };
  for (const line of lines) {
    const ends = lineEnds(line);
    if (!ends) continue;
    const [p, q] = ends.map((e) => ({ x: at.x(e.x), y: at.y(e.y) })) as [
      { x: number; y: number },
      { x: number; y: number },
    ];
    if (lit(line.id)) {
      parts.push(
        <line
          key={`halo-${line.id}`}
          x1={p.x}
          y1={p.y}
          x2={q.x}
          y2={q.y}
          stroke={line.color}
          strokeOpacity={0.25}
          strokeWidth={lineWidth * 3.2}
          strokeLinecap="round"
        />,
      );
    }
    parts.push(
      <line
        key={`line-${line.id}`}
        data-line={line.id}
        data-kind={line.kind}
        data-dashed={line.dashed ? "" : undefined}
        x1={p.x}
        y1={p.y}
        x2={q.x}
        y2={q.y}
        stroke={line.color}
        strokeWidth={lineWidth}
        strokeDasharray={line.dashed ? dash : undefined}
        strokeLinecap={line.kind === "segment" && !line.dashed ? "round" : "butt"}
      />,
    );
    // A whole line carries on past the edge: arrows there, as curves get.
    if (line.kind === "line") {
      arrowheads([p, q], width, height, Math.max(1, lineWidth / 3)).forEach((triangle, i) =>
        parts.push(
          <polygon
            key={`arrow-${line.id}-${i}`}
            data-arrow=""
            points={triangle.map((c) => `${c.x},${c.y}`).join(" ")}
            fill={line.color}
          />,
        ),
      );
    }
    if (hitWidth) {
      parts.push(
        <line
          key={`hit-${line.id}`}
          data-piece={line.id}
          data-part="body"
          x1={p.x}
          y1={p.y}
          x2={q.x}
          y2={q.y}
          stroke="transparent"
          strokeWidth={hitWidth}
          strokeLinecap="round"
          style={{ pointerEvents: "stroke" }}
        />,
      );
    }
  }
  // A line's own two points, over the lines, as big as placed points. A
  // segment's open end is a hollow circle, hiding the end of the line under it.
  for (const line of lines) {
    for (const end of ["a", "b"] as const) {
      const open = endOpen(line, end);
      parts.push(
        <circle
          key={`handle-${line.id}-${end}`}
          data-line-point={line.id}
          data-end={open ? "open" : "closed"}
          cx={at.x(line[end].x)}
          cy={at.y(line[end].y)}
          r={sizes.point}
          fill={open ? "#ffffff" : line.color}
          stroke={line.color}
          strokeWidth={sizes.pointStroke}
        />,
      );
    }
  }

  const points: GraphPoint[] = pieces.plotPoints.map((p) => (drag?.id === p.id ? { ...p, x: drag.x, y: drag.y } : p));
  for (const point of points) {
    const color = point.color ?? INK;
    // Points from before they had a look stay as they were: white with a dark outline.
    const filled = point.open === undefined ? Boolean(point.color) : !point.open;
    const cx = at.x(point.x);
    const cy = at.y(point.y);
    if (lit(point.id)) {
      parts.push(
        <circle key={`halo-${point.id}`} cx={cx} cy={cy} r={sizes.point * 2} fill={color} fillOpacity={0.25} />,
      );
    }
    parts.push(
      <circle
        key={`point-${point.id}`}
        data-point={point.id}
        data-look={point.open ? "open" : filled ? "closed" : "plain"}
        data-drag-point={draggable && !isTablePointId(point.id) && !isCrossingId(point.id) ? point.id : undefined}
        cx={cx}
        cy={cy}
        r={sizes.point}
        fill={filled ? color : "#ffffff"}
        stroke={color}
        strokeWidth={sizes.pointStroke}
        style={
          draggable && !isTablePointId(point.id) && !isCrossingId(point.id)
            ? { pointerEvents: "auto", cursor: "move", touchAction: "none" }
            : undefined
        }
      />,
    );
    if (!point.hideName && point.name) {
      parts.push(
        <text
          key={`name-${point.id}`}
          x={cx + sizes.point + 4}
          y={cy - sizes.point - 4}
          fontSize={textSize}
          fill={INK}
          style={{ userSelect: "none" }}
        >
          {point.name}
        </text>,
      );
    }
  }

  return (
    <svg
      ref={svg}
      aria-hidden="true"
      data-testid="graph-pieces"
      className="pointer-events-none absolute inset-0 overflow-hidden"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
    >
      {parts}
    </svg>
  );
}
