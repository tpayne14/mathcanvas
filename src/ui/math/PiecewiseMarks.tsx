import { memo, useMemo } from "react";
import type { GraphFunction, GraphParameter, Viewport } from "../../doc/types";
import { parseShape } from "../../math/functions";
import { parameterValues } from "../../math/graph";
import { piecewiseEnds } from "../../math/piecewise";

export interface PiecewiseMarksProps {
  functions: readonly GraphFunction[];
  parameters: readonly GraphParameter[];
  view: Viewport;
  /** The plot's size in board pixels. */
  width: number;
  height: number;
  lineWidth: number;
}

/**
 * The ends of a piecewise function's pieces (roadmap 2.11, Step C3): a closed end is a filled dot, an open one a
 * hollow ring (the board's color inside, a thicker edge), so the two are told by their shape and never by color.
 * Drawn over the curve, in the function's own color.
 */
export const PiecewiseMarks = memo(function PiecewiseMarks({
  functions,
  parameters,
  view,
  width,
  height,
  lineWidth,
}: PiecewiseMarksProps) {
  const marks = useMemo(() => {
    if (!(width > 0 && height > 0)) return [];
    const values = parameterValues(parameters);
    return functions.flatMap((fn) => {
      const shape = parseShape(fn.latex);
      if (!shape.ok) return [];
      return shape.parts.flatMap((part) =>
        piecewiseEnds(part, values, view).map((end) => ({ ...end, color: fn.color, id: fn.id })),
      );
    });
  }, [functions, parameters, view, width, height]);
  if (!marks.length) return null;

  const radius = Math.max(5, lineWidth * 1.6);
  const sx = width / (view.xMax - view.xMin);
  const sy = height / (view.yMax - view.yMin);
  return (
    <svg
      width={width}
      height={height}
      className="pointer-events-none absolute inset-0 overflow-hidden"
      aria-hidden="true"
      data-testid="piecewise-marks"
    >
      {marks.map((mark, i) => {
        const cx = (mark.x - view.xMin) * sx;
        const cy = (view.yMax - mark.y) * sy;
        return mark.open ? (
          <circle
            key={i}
            data-mark="open"
            data-function-id={mark.id}
            cx={cx}
            cy={cy}
            r={radius}
            fill="var(--mc-bg)"
            stroke={mark.color}
            strokeWidth={Math.max(2.5, lineWidth * 0.9)}
          />
        ) : (
          <circle
            key={i}
            data-mark="closed"
            data-function-id={mark.id}
            cx={cx}
            cy={cy}
            r={radius}
            fill={mark.color}
            stroke={mark.color}
            strokeWidth={1}
          />
        );
      })}
    </svg>
  );
});
