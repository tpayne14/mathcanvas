import type { ReactNode } from "react";
import { BOX_LINE_OPACITY, layoutOf } from "../../doc/gridMath";
import type { GridMath } from "../../doc/types";

/** The block's faint box lines, drawn in the board's SVG (inside the object's own group, from its position). */
export function drawGridMath(obj: GridMath): ReactNode {
  const layout = layoutOf(obj);
  return (
    <g data-part="boxes">
      <rect data-part="box" width={layout.width} height={layout.height} fill="none" />
      {layout.rows.flatMap((row) =>
        row.cells.map((cell) => (
          <rect
            key={cell.id}
            data-part="cell"
            x={cell.x}
            y={cell.y}
            width={cell.width}
            height={cell.height}
            fill="none"
            stroke={obj.style.stroke}
            strokeOpacity={BOX_LINE_OPACITY}
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
        )),
      )}
    </g>
  );
}
