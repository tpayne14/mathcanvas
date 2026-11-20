import { useEffect, useRef, useState, type ReactNode } from "react";
import type { GraphLine, GraphPoint, Viewport } from "../../doc/types";
import {
  clipLine,
  endOpen,
  freePoint,
  linesOf,
  regionPolygon,
  regionsOf,
  type PlanePieces as Pieces,
} from "../../math/pieces";
import { arrowheads } from "./arrowheads";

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

/** A tidy step for snapping a dragged point: about 1/40 of the visible width (…, 0.25, 0.5, 1, 2, 5, …). */
function snapStep(range: number): number {
  const raw = range / 40;
  const power = 10 ** Math.floor(Math.log10(raw));
  const scaled = raw / power;
  const nice = scaled < 1.5 ? 1 : scaled < 3.5 ? 2.5 : scaled < 7.5 ? 5 : 10;
  return nice * power;
}

const snapTo = (value: number, step: number) => {
  const snapped = Number((Math.round(value / step) * step).toPrecision(12));
  return snapped === 0 ? 0 : snapped;
};

export interface PlanePiecesProps {
  pieces: Pieces;
  view: Viewport;
  lineWidth: number;
  textSize: number;
  /**
   * While the graph is being edited, its points (not its lines) can be dragged,
   * snapped to a tidy step; this is called once one is let go somewhere new.
   */
  onMovePoint?(pointId: string, x: number, y: number): void;
  /**
   * Interactive graphing: lines and shaded regions catch the pointer (a line by
   * a band this wide around it, in board units), marked with `data-piece`.
   */
  hitWidth?: number;
  /** A piece to show as picked out (being dragged or with its menu open). */
  highlight?: string | null;
}

/**
 * The points, lines, segments and shading placed on a graph, drawn over its
 * plot in board units (the board's zoom scales them like the rest of the graph).
 * Purely visual: the outline and details panel describe them.
 */
export function PlanePieces({ pieces, view, lineWidth, textSize, onMovePoint, hitWidth, highlight }: PlanePiecesProps) {
  const svg = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  // A point being dragged in the graph editor: where it is now (snapped).
  const [drag, setDrag] = useState<{ id: string; x: number; y: number } | null>(null);
  const latest = useRef({ view, onMovePoint, points: pieces.plotPoints });
  useEffect(() => {
    latest.current = { view, onMovePoint, points: pieces.plotPoints };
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
      // Holding Ctrl (or ⌘) turns snapping off, for as long as it's held.
      const at = (client: { x: number; y: number }, free: boolean) => {
        const box = el.getBoundingClientRect();
        const v = latest.current.view;
        const x = v.xMin + ((client.x - box.left) / box.width) * (v.xMax - v.xMin);
        const y = v.yMax - ((client.y - box.top) / box.height) * (v.yMax - v.yMin);
        if (free) return freePoint({ x, y }, v);
        return {
          x: snapTo(x, snapStep(v.xMax - v.xMin)),
          y: snapTo(y, snapStep(v.yMax - v.yMin)),
        };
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
  if (!width || !height || !(view.xMax > view.xMin) || !(view.yMax > view.yMin)) {
    return <svg ref={svg} aria-hidden="true" className="pointer-events-none absolute inset-0" />;
  }
  const at = plotMapping(view, width, height);
  const sizes = pieceSizes(lineWidth);
  const lines = linesOf(pieces);
  const dash = `${lineWidth * 2.4} ${lineWidth * 1.8}`;
  const parts: ReactNode[] = [];

  // Shading first, under everything else.
  for (const region of regionsOf(pieces)) {
    const polygon = regionPolygon(region.at, lines, view);
    if (polygon.length < 3) continue;
    parts.push(
      <polygon
        key={`region-${region.id}`}
        data-region={region.id}
        data-piece={hitWidth ? region.id : undefined}
        data-part={hitWidth ? "body" : undefined}
        points={polygon.map((p) => `${at.x(p.x)},${at.y(p.y)}`).join(" ")}
        fill={region.color}
        fillOpacity={highlight === region.id ? PIECE_SHADE * 1.6 : PIECE_SHADE}
        style={hitWidth ? { pointerEvents: "fill" } : undefined}
      />,
    );
  }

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
    if (highlight === line.id) {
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
    if (highlight === point.id) {
      parts.push(
        <circle key={`halo-${point.id}`} cx={cx} cy={cy} r={sizes.point * 2} fill={color} fillOpacity={0.25} />,
      );
    }
    parts.push(
      <circle
        key={`point-${point.id}`}
        data-point={point.id}
        data-look={point.open ? "open" : filled ? "closed" : "plain"}
        data-drag-point={draggable ? point.id : undefined}
        cx={cx}
        cy={cy}
        r={sizes.point}
        fill={filled ? color : "#ffffff"}
        stroke={color}
        strokeWidth={sizes.pointStroke}
        style={draggable ? { pointerEvents: "auto", cursor: "move", touchAction: "none" } : undefined}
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
