import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { NumberLinePiece, Viewport } from "../../doc/types";
import { formatNumber } from "../../math/format";
import { parameterValues } from "../../math/graph";
import { niceStep, parseNumberLine, solveNumberLine, type Interval } from "../../math/numberLine";
import { numberLinePiecesOf } from "../../math/pieces";
import { sameView } from "./graphGestures";
import type { GraphContent } from "./GraphView";
import { numberLineGeometry, numberLineRowsFor } from "./numberLineGeometry";
import { useViewGestures } from "./useViewGestures";

const AXIS = "#1e1e1e";

export interface NumberLineViewProps {
  graph: GraphContent;
  /** Being edited: dragging moves the line's numbers left and right; a pinch or the wheel zooms. */
  interactive?: boolean;
  /** The view after a drag, pinch or scroll has finished, rounded to tidy numbers. */
  onViewChange?(viewport: Viewport): void;
  /** The view on screen while a drag, pinch or scroll is under way (null once it's saved). */
  onLiveView?(viewport: Viewport | null): void;
  /** What to draw for the placed pieces, instead of the graph's own (Interactive graphing shows them as they're dragged). */
  pieces?: readonly NumberLinePiece[];
  /** Always a row for placed pieces, even with none placed yet (Interactive graphing places them there). */
  piecesRow?: boolean;
  /** Segments and rays catch the pointer, marked with `data-piece` (Interactive graphing). */
  hitPieces?: boolean;
  /** A piece to show as picked out (being dragged or with its menu open). */
  highlight?: string | null;
}

/** A piece as the stretch of the line it marks, like an answer. */
function pieceInterval(piece: NumberLinePiece): Interval {
  switch (piece.kind) {
    case "point":
      return { from: piece.at, to: piece.at, fromIncluded: !piece.open, toIncluded: !piece.open };
    case "segment":
      return { from: piece.from, to: piece.to, fromIncluded: !piece.fromOpen, toIncluded: !piece.toOpen };
    case "ray":
      return piece.toward === "right"
        ? { from: piece.at, to: Number.POSITIVE_INFINITY, fromIncluded: !piece.open, toIncluded: false }
        : { from: Number.NEGATIVE_INFINITY, to: piece.at, fromIncluded: false, toIncluded: !piece.open };
  }
}

/** One stretch drawn on a row, in its color; `piece` when it's a placed piece. */
interface Drawn {
  readonly interval: Interval;
  readonly color: string;
  readonly piece?: string;
}

/** A number as it's printed on the line, with a real minus sign. */
const printed = (v: number) => formatNumber(v).replace("-", "−");

/** The ticks and labeled numbers for a view: labels at a tidy step, ticks at it or a finer one. */
function scale(view: Viewport, perUnit: number, labelGap: number) {
  const label = niceStep(labelGap / perUnit);
  const mantissa = Math.round(label / 10 ** Math.floor(Math.log10(label)));
  // Ticks for each whole number between labels 2 or 5 apart; halves between labels 1 apart, given room.
  const finer = mantissa === 1 ? label / 2 : label / mantissa;
  const tick = finer * perUnit >= (mantissa === 1 ? 30 : 10) ? finer : label;
  const ticks: { at: number; labeled: boolean }[] = [];
  const first = Math.ceil(view.xMin / tick - 1e-9);
  for (let n = first; n * tick <= view.xMax + 1e-9 * tick && ticks.length < 400; n++) {
    const at = Number((n * tick).toPrecision(12));
    ticks.push({ at, labeled: Math.abs(at / label - Math.round(at / label)) < 1e-6 });
  }
  return ticks;
}

/**
 * Draws a graph's functions as number lines, one under another on the same
 * scale: each answer a thick line in its function's color, closed dots on
 * numbers that are included and open circles on ones that aren't, and arrows
 * where it carries on past the end. Purely visual (hidden from screen readers):
 * the outline and details panel say the same in words.
 */
export function NumberLineView({
  graph,
  interactive = false,
  onViewChange,
  onLiveView,
  pieces,
  piecesRow = false,
  hitPieces = false,
  highlight,
}: NumberLineViewProps) {
  const outer = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  // What's on screen: where a drag or pinch has it, until a new view is saved
  // (by that drag, an undo or the View fields); otherwise the saved view.
  const [live, setLive] = useState<{ view: Viewport; over: Viewport } | null>(null);
  const view = live?.over === graph.viewport ? live.view : graph.viewport;
  const shown = useRef(graph.viewport);
  const saved = useRef(graph.viewport);
  const callbacks = useRef({ onViewChange, onLiveView });
  useEffect(() => {
    callbacks.current = { onViewChange, onLiveView };
  });
  useEffect(() => {
    shown.current = graph.viewport;
    saved.current = graph.viewport;
  }, [graph.viewport]);

  // Drawn in board units: the box's own size (the board's zoom scales it on screen).
  useEffect(() => {
    const el = outer.current;
    if (!el) return;
    const measure = () => setSize({ width: el.offsetWidth, height: el.offsetHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Each function's answer, worked out for the saved view (not again on every frame of a drag).
  const typed = useMemo(() => {
    const values = parameterValues(graph.parameters);
    const range = { min: graph.viewport.xMin, max: graph.viewport.xMax };
    return graph.functions.map((fn) => {
      const parsed = parseNumberLine(fn.latex);
      const intervals = parsed.ok ? solveNumberLine(parsed, values, range) : null;
      return { id: fn.id, items: intervals?.map((interval): Drawn => ({ interval, color: fn.color })) ?? null };
    });
  }, [graph.functions, graph.parameters, graph.viewport]);
  // What's placed by dragging, on a row of its own under them (or the only row, with nothing typed).
  const placed = pieces ?? numberLinePiecesOf(graph);
  const layout = numberLineRowsFor(typed.length, placed.length, piecesRow);
  const placedRow = {
    id: "pieces",
    items: placed.map((p): Drawn => ({ interval: pieceInterval(p), color: p.color, piece: p.id })),
  };
  const rows = layout.count > typed.length ? [...typed, placedRow] : typed;

  useViewGestures(outer, interactive, {
    area: () => {
      const box = outer.current?.getBoundingClientRect();
      if (!box || !size.width) return null;
      const k = box.width / size.width;
      return { left: box.left + end * k, top: box.top, width: box.width - 2 * end * k, height: box.height };
    },
    shown: () => shown.current,
    show: (v) => {
      shown.current = v;
      setLive({ view: v, over: graph.viewport });
      callbacks.current.onLiveView?.(v);
    },
    done: (v) => {
      callbacks.current.onLiveView?.(null);
      if (sameView(v, saved.current)) return;
      saved.current = v;
      callbacks.current.onViewChange?.(v);
    },
    sideways: true,
  });

  const { width, height } = size;
  const geometry = numberLineGeometry(graph, view, size, rows.length);
  const { axis, answer, dot, text, tick, end, labelGap, drawn, perUnit, x } = geometry;
  const ticks = drawn ? scale(view, perUnit, labelGap) : [];
  // The colored arrow where an answer runs off the end, and the line's own arrows under it.
  const head = { length: dot * 2.2, half: dot + 1.5 };
  const axisHead = { length: 6 + axis * 3, half: 3 + axis * 1.5 };
  const triangle = (tip: number, toward: 1 | -1, y: number, h: { length: number; half: number }) =>
    `${tip},${y} ${tip + toward * h.length},${y - h.half} ${tip + toward * h.length},${y + h.half}`;

  const row = (r: (typeof rows)[number], index: number) => {
    const y = geometry.rowY(index);
    const parts: ReactNode[] = [];
    // The line itself, with an arrow at each end.
    parts.push(
      <line key="axis" x1={6} x2={width - 6} y1={y} y2={y} stroke={AXIS} strokeWidth={axis} />,
      <polygon key="axis-left" points={triangle(2, 1, y, axisHead)} fill={AXIS} />,
      <polygon key="axis-right" points={triangle(width - 2, -1, y, axisHead)} fill={AXIS} />,
    );
    for (const t of ticks) {
      const half = t.labeled ? tick : tick * 0.6;
      parts.push(
        <line
          key={`tick${t.at}`}
          x1={x(t.at)}
          x2={x(t.at)}
          y1={y - half}
          y2={y + half}
          stroke={AXIS}
          strokeWidth={axis}
        />,
      );
      if (t.labeled) {
        parts.push(
          <text
            key={`label${t.at}`}
            x={x(t.at)}
            y={y + Math.max(dot, tick) + 4 + text * 0.8}
            fontSize={text}
            textAnchor="middle"
            fill={AXIS}
          >
            {printed(t.at)}
          </text>,
        );
      }
    }
    if (!r.items) return parts;

    // The answer: lines first, then the dots and circles on top of them.
    const ends: { at: number; included: boolean; color: string; piece?: string }[] = [];
    r.items.forEach(({ interval: i, color, piece }: Drawn, n) => {
      if (i.from === i.to) {
        ends.push({ at: i.from, included: i.fromIncluded, color, piece });
        return;
      }
      if (i.to < view.xMin || i.from > view.xMax) return;
      const left = i.from < view.xMin;
      const right = i.to > view.xMax;
      const x1 = left ? 1 + head.length : x(i.from);
      const x2 = right ? width - 1 - head.length : x(i.to);
      if (piece && piece === highlight) {
        parts.push(
          <line
            key={`halo${n}`}
            x1={x1}
            x2={x2}
            y1={y}
            y2={y}
            stroke={color}
            strokeOpacity={0.25}
            strokeWidth={answer * 3.2}
            strokeLinecap="round"
          />,
        );
      }
      parts.push(
        <line
          key={`answer${n}`}
          data-piece-line={piece}
          x1={x1}
          x2={x2}
          y1={y}
          y2={y}
          stroke={color}
          strokeWidth={answer}
          strokeLinecap="butt"
        />,
      );
      if (piece && hitPieces) {
        parts.push(
          <line
            key={`hit${n}`}
            data-piece={piece}
            data-part="body"
            x1={x1}
            x2={x2}
            y1={y}
            y2={y}
            stroke="transparent"
            strokeWidth={Math.max(answer * 4, dot * 4)}
            style={{ pointerEvents: "stroke" }}
          />,
        );
      }
      if (left) {
        parts.push(<polygon key={`arrow-left${n}`} data-arrow="left" points={triangle(1, 1, y, head)} fill={color} />);
      } else ends.push({ at: i.from, included: i.fromIncluded, color, piece });
      if (right) {
        parts.push(
          <polygon key={`arrow-right${n}`} data-arrow="right" points={triangle(width - 1, -1, y, head)} fill={color} />,
        );
      } else ends.push({ at: i.to, included: i.toIncluded, color, piece });
    });
    const labeled = new Set(ticks.filter((t) => t.labeled).map((t) => printed(t.at)));
    const written = new Set<string>();
    const drawnEnds = new Set<string>();
    for (const e of ends) {
      if (e.at < view.xMin || e.at > view.xMax) continue;
      // One circle where two stretches meet at a number left out (x ≠ 3).
      const key = `${e.at}${e.included}${e.color}`;
      if (drawnEnds.has(key)) continue;
      drawnEnds.add(key);
      const name = printed(e.at);
      if (e.piece && e.piece === highlight) {
        parts.push(<circle key={`halo${key}`} cx={x(e.at)} cy={y} r={dot * 2} fill={e.color} fillOpacity={0.25} />);
      }
      parts.push(
        <circle
          key={`end${key}`}
          data-end={e.included ? "closed" : "open"}
          data-at={e.at}
          data-piece-end={e.piece}
          cx={x(e.at)}
          cy={y}
          r={dot}
          fill={e.included ? e.color : "#ffffff"}
          stroke={e.color}
          strokeWidth={Math.max(2.5, answer * 0.55)}
        />,
      );
      // A number that isn't labeled on the line is written above its dot.
      if (!labeled.has(name) && !written.has(name)) {
        written.add(name);
        parts.push(
          <text key={`value${e.at}`} x={x(e.at)} y={y - dot - 5} fontSize={text * 0.9} textAnchor="middle" fill={AXIS}>
            {name}
          </text>,
        );
      }
    }
    return parts;
  };

  return (
    <div ref={outer} className={`relative h-full w-full ${interactive ? "mc-graph-live" : ""}`}>
      {drawn ? (
        <svg
          aria-hidden="true"
          data-testid="number-line"
          className={`absolute inset-0 ${hitPieces ? "" : "pointer-events-none"}`}
          style={hitPieces ? { pointerEvents: "none" } : undefined}
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
        >
          {rows.map((r, i) => (
            <g key={r.id} data-row={i}>
              {row(r, i)}
            </g>
          ))}
        </svg>
      ) : null}
    </div>
  );
}
