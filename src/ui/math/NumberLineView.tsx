import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { graphLineWidth, graphTextSize, numberLineRow } from "../../doc/factories";
import type { Viewport } from "../../doc/types";
import { formatNumber } from "../../math/format";
import { parameterValues } from "../../math/graph";
import { niceStep, parseNumberLine, solveNumberLine, type Interval } from "../../math/numberLine";
import { sameView } from "./graphGestures";
import type { GraphContent } from "./GraphView";
import { useViewGestures } from "./useViewGestures";

const AXIS = "#1e1e1e";

/**
 * How big each part is drawn, in board units, from the graph's line width and
 * number size: the answer's line, its dots, the ticks, and the room at each end
 * of the line for its arrows.
 */
function sizesFor(lineWidth: number, textSize: number) {
  const dot = 3.5 + lineWidth * 0.7;
  return {
    axis: Math.max(1.5, lineWidth * 0.4),
    answer: lineWidth + 1,
    dot,
    text: textSize,
    tick: textSize * 0.35,
    end: Math.max(22, dot * 2.2 + 8),
    /** Labeled numbers at least this far apart, so they don't run together. */
    labelGap: textSize * 1.9,
  };
}

export interface NumberLineViewProps {
  graph: GraphContent;
  /** Being edited: dragging moves the line's numbers left and right; a pinch or the wheel zooms. */
  interactive?: boolean;
  /** The view after a drag, pinch or scroll has finished, rounded to tidy numbers. */
  onViewChange?(viewport: Viewport): void;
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
export function NumberLineView({ graph, interactive = false, onViewChange }: NumberLineViewProps) {
  const outer = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  // What's on screen: where a drag or pinch has it, until a new view is saved
  // (by that drag, an undo or the View fields); otherwise the saved view.
  const [live, setLive] = useState<{ view: Viewport; over: Viewport } | null>(null);
  const view = live?.over === graph.viewport ? live.view : graph.viewport;
  const shown = useRef(graph.viewport);
  const saved = useRef(graph.viewport);
  const callbacks = useRef({ onViewChange });
  useEffect(() => {
    callbacks.current = { onViewChange };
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
  const rows = useMemo(() => {
    const values = parameterValues(graph.parameters);
    const range = { min: graph.viewport.xMin, max: graph.viewport.xMax };
    const found = graph.functions.map((fn) => {
      const parsed = parseNumberLine(fn.latex);
      return { id: fn.id, color: fn.color, intervals: parsed.ok ? solveNumberLine(parsed, values, range) : null };
    });
    return found.length ? found : [{ id: "empty", color: AXIS, intervals: null }];
  }, [graph.functions, graph.parameters, graph.viewport]);

  // Rows too short for their numbers (more typed than the box has grown for yet,
  // or the box made smaller) are drawn smaller, so they never run into each other.
  const textSize = graphTextSize(graph);
  const fit = size.height ? Math.min(1, size.height / rows.length / numberLineRow(textSize)) : 1;
  const { axis, answer, dot, text, tick, end, labelGap } = sizesFor(graphLineWidth(graph) * fit, textSize * fit);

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
    },
    done: (v) => {
      if (sameView(v, saved.current)) return;
      saved.current = v;
      callbacks.current.onViewChange?.(v);
    },
    sideways: true,
  });

  const { width, height } = size;
  const span = view.xMax - view.xMin;
  const drawn = width > 2 * end && height > 0 && span > 0;
  const perUnit = (width - 2 * end) / span;
  const x = (v: number) => end + (v - view.xMin) * perUnit;
  const ticks = drawn ? scale(view, perUnit, labelGap) : [];
  const rowHeight = height / rows.length;
  // Each row: a number written above a dot, the line, and the numbers under it, centred in the row.
  const above = text * 0.9 + 5 + dot;
  const below = Math.max(dot, tick) + 4 + text;
  // The colored arrow where an answer runs off the end, and the line's own arrows under it.
  const head = { length: dot * 2.2, half: dot + 1.5 };
  const axisHead = { length: 6 + axis * 3, half: 3 + axis * 1.5 };
  const triangle = (tip: number, toward: 1 | -1, y: number, h: { length: number; half: number }) =>
    `${tip},${y} ${tip + toward * h.length},${y - h.half} ${tip + toward * h.length},${y + h.half}`;

  const row = (r: (typeof rows)[number], index: number) => {
    const y = index * rowHeight + Math.max(0, (rowHeight - above - below) / 2) + above;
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
    if (!r.intervals) return parts;

    // The answer: lines first, then the dots and circles on top of them.
    const ends: { at: number; included: boolean }[] = [];
    r.intervals.forEach((i: Interval, n) => {
      if (i.from === i.to) {
        ends.push({ at: i.from, included: true });
        return;
      }
      if (i.to < view.xMin || i.from > view.xMax) return;
      const left = i.from < view.xMin;
      const right = i.to > view.xMax;
      const x1 = left ? 1 + head.length : x(i.from);
      const x2 = right ? width - 1 - head.length : x(i.to);
      parts.push(
        <line
          key={`answer${n}`}
          x1={x1}
          x2={x2}
          y1={y}
          y2={y}
          stroke={r.color}
          strokeWidth={answer}
          strokeLinecap="butt"
        />,
      );
      if (left) {
        parts.push(
          <polygon key={`arrow-left${n}`} data-arrow="left" points={triangle(1, 1, y, head)} fill={r.color} />,
        );
      } else ends.push({ at: i.from, included: i.fromIncluded });
      if (right) {
        parts.push(
          <polygon
            key={`arrow-right${n}`}
            data-arrow="right"
            points={triangle(width - 1, -1, y, head)}
            fill={r.color}
          />,
        );
      } else ends.push({ at: i.to, included: i.toIncluded });
    });
    const labeled = new Set(ticks.filter((t) => t.labeled).map((t) => printed(t.at)));
    const written = new Set<string>();
    const drawnEnds = new Set<string>();
    for (const e of ends) {
      if (e.at < view.xMin || e.at > view.xMax) continue;
      // One circle where two stretches meet at a number left out (x ≠ 3).
      const key = `${e.at}${e.included}`;
      if (drawnEnds.has(key)) continue;
      drawnEnds.add(key);
      const name = printed(e.at);
      parts.push(
        <circle
          key={`end${key}`}
          data-end={e.included ? "closed" : "open"}
          data-at={e.at}
          cx={x(e.at)}
          cy={y}
          r={dot}
          fill={e.included ? r.color : "#ffffff"}
          stroke={r.color}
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
          className="absolute inset-0"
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
