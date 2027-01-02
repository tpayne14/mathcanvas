/**
 * The plane of a graph question: the app's own graph drawing, with the student's points on it. Points are placed by
 * pressing the grid, or with the buttons or the arrow keys and Enter, so no pointer or fine movement is needed.
 */
import { useState, type KeyboardEvent, type MouseEvent } from "react";
import type { Part } from "../../../../shared/checking";
import { announce } from "../../../a11y/announcer";
import { Button } from "../../../ui/base";
import { FOCUS_RING } from "../../../ui/base/styles";
import { axisNumbers } from "../../../ui/math/axisNumbers";
import { GraphPlot } from "../../../ui/math/GraphPlot";
import { move, snap, startAt, type GridWindow } from "../../logic/questions/grid";
import { PartMark } from "./parts";
import { pointWords } from "./words";

const SIZE = 280;
const NONE: [] = [];
const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
};

export function GraphAnswer({
  window,
  points,
  parts,
  onAdd,
  onRemove,
  theirs,
}: {
  window: GridWindow;
  points: readonly [number, number][];
  parts?: Record<string, Part>;
  /** Missing: the points are only shown. */
  onAdd?(point: [number, number]): void;
  onRemove?(at: number): void;
  /** A teacher is looking at them. */
  theirs?: boolean;
}) {
  const [cursor, setCursor] = useState(() => startAt(window));
  const sx = SIZE / (window.xMax - window.xMin);
  const sy = SIZE / (window.yMax - window.yMin);
  const x = (v: number) => (v - window.xMin) * sx;
  const y = (v: number) => (window.yMax - v) * sy;

  const to = (next: [number, number]) => {
    setCursor(next);
    announce(`Cursor at ${pointWords(next)}`);
  };
  const place = (point: [number, number]) => {
    onAdd?.(point);
    announce(`Put a point at ${pointWords(point)}`);
  };
  const key = (e: KeyboardEvent) => {
    const step = ARROWS[e.key];
    if (step) to(move(window, cursor, ...step));
    else if (e.key === "Enter" || e.key === " ") place(cursor);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  const press = (e: MouseEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const at = snap(
      window,
      window.xMin + ((e.clientX - box.left) / box.width) * (window.xMax - window.xMin),
      window.yMax - ((e.clientY - box.top) / box.height) * (window.yMax - window.yMin),
    );
    setCursor(at);
    place(at);
  };
  const range = `The grid goes from ${window.xMin} to ${window.xMax} across and ${window.yMin} to ${window.yMax} up.`;
  const numbers = axisNumbers(window, { width: SIZE, height: SIZE }, 14);
  const placed = points.length ? points.map(pointWords).join(", ") : "none yet";

  return (
    <div className="flex flex-col items-start gap-(--mc-size-gap)">
      {/* An application while points can be placed: it takes the arrow keys and Enter. */}
      {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions */}
      <div
        role={onAdd ? "application" : "img"}
        aria-label={`Graph. ${range} Points: ${placed}.${onAdd ? " Arrow keys move the cursor, Enter puts a point." : ""}`}
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={onAdd ? 0 : undefined}
        className={`relative max-w-full shrink-0 rounded-(--mc-radius) ${FOCUS_RING}`}
        style={{ width: SIZE, height: SIZE, background: "#ffffff" }}
        onKeyDown={onAdd ? key : undefined}
      >
        <GraphPlot
          functions={NONE}
          parameters={NONE}
          view={window}
          width={SIZE}
          height={SIZE}
          lineWidth={4}
          textSize={14}
        />
        <svg
          width={SIZE}
          height={SIZE}
          className="absolute inset-0"
          aria-hidden="true"
          data-graph-press=""
          // Numbers and points are drawn on the plane, across it (scripts/check-overlap.mjs, exception 6).
          data-ink=""
          onClick={onAdd ? press : undefined}
        >
          <g
            fontSize={numbers.text}
            fill="#16181d"
            stroke="#ffffff"
            strokeWidth={3}
            paintOrder="stroke"
            pointerEvents="none"
          >
            {numbers.numbers.map((n) => (
              <text key={`${n.axis}${n.value}`} x={n.x} y={n.y} textAnchor={n.anchor}>
                {n.text}
              </text>
            ))}
          </g>
          {points.map((p, i) => (
            <circle key={i} cx={x(p[0])} cy={y(p[1])} r={7} fill="#1971c2" stroke="#ffffff" strokeWidth={2} />
          ))}
          {onAdd ? (
            <rect
              x={x(cursor[0]) - 11}
              y={y(cursor[1]) - 11}
              width={22}
              height={22}
              fill="none"
              stroke="#16181d"
              strokeWidth={2}
              strokeDasharray="4 3"
            />
          ) : null}
        </svg>
      </div>
      <p className="m-0 text-(length:--mc-text-sm) text-muted">{range}</p>
      {onAdd ? (
        <>
          <p className="m-0">Cursor at {pointWords(cursor)}</p>
          <div className="flex flex-wrap gap-(--mc-size-gap)">
            <Button onClick={() => to(move(window, cursor, -1, 0))}>Left</Button>
            <Button onClick={() => to(move(window, cursor, 1, 0))}>Right</Button>
            <Button onClick={() => to(move(window, cursor, 0, -1))}>Down</Button>
            <Button onClick={() => to(move(window, cursor, 0, 1))}>Up</Button>
            <Button onClick={() => place(cursor)}>Put a point</Button>
          </div>
        </>
      ) : null}
      {points.length ? (
        <ul
          className="m-0 flex list-none flex-col gap-(--mc-size-gap) p-0"
          aria-label={theirs ? "Their points" : "Your points"}
        >
          {points.map((p, i) => (
            <li key={i} className="flex flex-wrap items-center gap-(--mc-size-gap)">
              <span>{pointWords(p)}</span>
              <PartMark part={parts?.[i]} of={`Point ${pointWords(p)}`} theirs={theirs} />
              {onRemove ? (
                <Button aria-label={`Remove the point ${pointWords(p)}`} onClick={() => onRemove(i)}>
                  Remove
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="m-0">No points yet.</p>
      )}
    </div>
  );
}
