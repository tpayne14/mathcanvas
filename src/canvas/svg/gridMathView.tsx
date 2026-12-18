import { memo, type CSSProperties } from "react";
import { fontSizeOf, layoutOf } from "../../doc/gridMath";
import type { GridCell, GridMath } from "../../doc/types";
import { useGridEditing } from "./gridEditing";
import { EquationView } from "../../ui/math/EquationView";

/**
 * How grid math is drawn (Track P): the faint box lines in the board's drawing (SVG, in the block's own ink so the dark
 * theme treats them as it does everything drawn), what is written in each box in the HTML layer next to equations
 * (typeset math, signs and words), and, while one is being written in, the row and the current box in the chrome layer
 * (tokens, never inverted). Box lines are the block's ink at this share, which is at least 3:1 against the board in
 * every theme (see gridMath.test.ts).
 */

/** What one box shows: typeset math, a sign or words, centered, in the block's ink. */
function CellContent({ cell, font, color }: { cell: GridCell; font: number; color: string }) {
  if (!cell.content) return null;
  if (cell.kind === "math")
    return (
      <EquationView latex={cell.content} fontSize={font} color={color} decorative terms data-latex={cell.content} />
    );
  return (
    <span
      className="mc-text whitespace-nowrap"
      style={{ fontSize: font, color, fontFamily: "var(--mc-font)", lineHeight: 1 }}
    >
      {cell.content}
    </span>
  );
}

/**
 * The writing in a block's boxes, in the HTML layer, each box at its place. The box being written in shows nothing
 * here (its editor is drawn over it), and the one being read aloud is outlined by the chrome layer, not here.
 */
export const GridMathCells = memo(function GridMathCells({ obj, style }: { obj: GridMath; style: CSSProperties }) {
  const layout = layoutOf(obj);
  const font = fontSizeOf(obj.box);
  const writing = useGridEditing((s) => (s.id === obj.id ? s.cellId : null));
  return (
    <div data-object-id={obj.id} data-math="gridMath" className="mc-board-math mc-embed mc-grid-math" style={style}>
      {layout.rows.flatMap((row, r) =>
        row.cells.map((place) => {
          const cell = obj.gridRows[r]!.cells[place.index]!;
          return (
            <div
              key={cell.id}
              className="mc-grid-cell"
              data-cell={cell.id}
              data-kind={cell.kind}
              data-row={r}
              data-index={place.index}
              style={{
                left: place.x,
                top: place.y,
                width: place.width,
                height: place.height,
                visibility: writing === cell.id ? "hidden" : undefined,
              }}
            >
              <CellContent cell={cell} font={font} color={obj.style.stroke} />
            </div>
          );
        }),
      )}
    </div>
  );
});

/**
 * Drawn over the block in the chrome layer while it is written in or read: the row being worked on softly shaded, and
 * the current box outlined with a line (never color alone: a shade and a thick line), and the box being read aloud
 * outlined the same way with a dashed edge. `at` is a box that may not be written yet (one past the row's last).
 */
export function GridMathChrome({
  obj,
  row,
  index,
  box,
}: {
  obj: GridMath;
  row: number;
  index: number;
  /** The box being read aloud, if any. */
  box?: { row: number; index: number } | null;
}) {
  const layout = layoutOf(obj);
  const r = layout.rows[Math.min(row, layout.rows.length - 1)];
  if (!r) return null;
  const spot = (at: { row: number; index: number }) => {
    const rr = layout.rows[Math.min(at.row, layout.rows.length - 1)]!;
    const cell = rr.cells[at.index];
    if (cell) return { x: cell.x, y: rr.y, width: cell.width, height: rr.height };
    const end = rr.cells.reduce((n, c) => n + c.width, 0);
    return { x: end, y: rr.y, width: obj.box.width, height: rr.height };
  };
  const here = spot({ row: Math.min(row, layout.rows.length - 1), index });
  const read = box ? spot(box) : null;
  return (
    <g
      transform={`translate(${obj.position.x} ${obj.position.y})`}
      className="mc-grid-chrome"
      data-grid-chrome={obj.id}
    >
      <rect
        className="mc-grid-row"
        x={0}
        y={r.y}
        width={Math.max(layout.width, here.x + here.width)}
        height={r.height}
      />
      {read ? <rect className="mc-grid-reading" x={read.x} y={read.y} width={read.width} height={read.height} /> : null}
      <rect
        className="mc-grid-current"
        data-testid="grid-current-box"
        x={here.x}
        y={here.y}
        width={here.width}
        height={here.height}
      />
    </g>
  );
}
