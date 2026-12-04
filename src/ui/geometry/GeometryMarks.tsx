import type { Figure } from "../../doc/types";
import type { MeasureLabel, PolygonMarks } from "../../math/geoMarks";
import type { CrossingSpot } from "./marksLayout";

const INK = "#1e1e1e";
const LENGTH_SIZE = 16;
const ANGLE_SIZE = 15;

/** A measurement written with a halo in the page's color, so lines under it don't blur it. */
function Measure({
  at,
  label,
  size,
  showHidden,
  testId,
}: {
  at: { x: number; y: number };
  label: MeasureLabel;
  size: number;
  /** Hidden measurements show as a faint "+" (in Geometry mode, where they can be brought back). */
  showHidden: boolean;
  testId: string;
}) {
  if (label.kind === "hidden" && !showHidden) return null;
  const text = label.kind === "hidden" ? "+" : label.text;
  const custom = label.kind === "custom";
  return (
    <g data-testid={testId} data-label-kind={label.kind} opacity={label.kind === "hidden" ? 0.4 : 1}>
      <text
        x={at.x}
        y={at.y}
        fontSize={size}
        fontWeight={label.kind === "value" ? 600 : 700}
        fontStyle={custom ? "italic" : undefined}
        textAnchor="middle"
        dominantBaseline="central"
        fill={INK}
        stroke="#ffffff"
        strokeWidth={Math.max(3, (4 * size) / LENGTH_SIZE)}
        strokeLinejoin="round"
        paintOrder="stroke"
      >
        {text}
      </text>
    </g>
  );
}

const line = (points: readonly { x: number; y: number }[]) => points.map((p) => `${p.x},${p.y}`).join(" ");

/**
 * What's marked on a geometry's polygons: tick marks on equal sides, an arc
 * (a square at 90 degrees) in each angle, and the lengths and angles written
 * beside them. Drawn over the shapes, under the corners' dots and letters.
 */
export function GeometryMarks({
  figures,
  layout,
  showHidden,
  textScale = 1,
}: {
  figures: readonly Figure[];
  layout: ReadonlyMap<string, PolygonMarks>;
  showHidden: boolean;
  /** How much bigger than usual the measurements are written (the geometry's text size). */
  textScale?: number;
}) {
  return (
    <g data-testid="geometry-marks" pointerEvents="none">
      {figures.map((figure) => {
        const marks = layout.get(figure.id);
        if (!marks) return null;
        const color = figure.style.color;
        return (
          <g key={figure.id} data-marks-for={figure.id}>
            {marks.sides.flatMap((side) =>
              side.ticks.map(([a, b], k) => (
                <line
                  key={`t${side.index}-${k}`}
                  data-testid="tick"
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={color}
                  strokeWidth={2.5}
                  strokeLinecap="round"
                />
              )),
            )}
            {marks.angles.map((angle) => (
              <g key={`a${angle.index}`} fill="none" stroke={color} strokeWidth={2.5} strokeLinejoin="round">
                {angle.square ? <polyline data-testid="right-angle" points={line(angle.square)} /> : null}
                {angle.arcs.map((arc, k) => (
                  <polyline key={k} data-testid="angle-arc" points={line(arc)} strokeLinecap="round" />
                ))}
              </g>
            ))}
            {marks.sides.map((side) =>
              side.label ? (
                <Measure
                  key={`l${side.index}`}
                  testId="side-length"
                  at={side.labelAt}
                  label={side.label}
                  size={LENGTH_SIZE * textScale}
                  showHidden={showHidden}
                />
              ) : null,
            )}
            {marks.angles.map((angle) =>
              angle.label ? (
                <Measure
                  key={`d${angle.index}`}
                  testId="angle-size"
                  at={angle.labelAt}
                  label={angle.label}
                  size={ANGLE_SIZE * textScale}
                  showHidden={showHidden}
                />
              ) : null,
            )}
          </g>
        );
      })}
    </g>
  );
}

/**
 * What's shown where lines cross: arcs (a square at 90 degrees) and tick marks
 * in the lines' ink, and the angles and lengths written, each shown one by
 * one; in Geometry mode, a faint + on each one not shown yet.
 */
export function CrossingMarks({
  spots,
  showHidden,
  textScale = 1,
}: {
  spots: readonly CrossingSpot[];
  showHidden: boolean;
  textScale?: number;
}) {
  if (!spots.length) return null;
  return (
    <g data-testid="crossing-marks" pointerEvents="none">
      {spots.map((spot) => (
        <g key={spot.key} data-crossing={spot.key}>
          <g fill="none" stroke={INK} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round">
            {spot.square ? <polyline data-testid="crossing-right-angle" points={line(spot.square)} /> : null}
            {spot.arcs.map((arc, k) => (
              <polyline key={`a${k}`} data-testid="crossing-arc" points={line(arc)} />
            ))}
            {spot.ticks.map(([a, b], k) => (
              <line key={`t${k}`} data-testid="crossing-tick" x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
            ))}
          </g>
          <Measure
            testId={spot.which === "angle" ? "crossing-angle" : "crossing-length"}
            at={spot.labelAt}
            label={spot.label}
            size={(spot.which === "angle" ? ANGLE_SIZE : LENGTH_SIZE) * textScale}
            showHidden={showHidden}
          />
        </g>
      ))}
    </g>
  );
}
