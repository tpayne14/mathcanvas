import type { ReactNode } from "react";
import { layoutOf } from "../../doc/gridMath";
import type { GridMath } from "../../doc/types";

/** The block's faint box lines (one token color, painted in board.css), drawn in the board's SVG (inside the object's own group, from its position). */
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
            strokeWidth={1}
            shapeRendering="crispEdges"
            vectorEffect="non-scaling-stroke"
          />
        )),
      )}
    </g>
  );
}
