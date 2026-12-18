import { memo, type CSSProperties } from "react";
import { boxPlace, fontSizeOf, layoutOf } from "../../doc/gridMath";
import type { GridCell, GridMath } from "../../doc/types";
import { useGridEditing } from "./gridEditing";
import { EquationView } from "../../ui/math/EquationView";
import { useTermPalette } from "../../ui/math/termPalette";
import { useSettings } from "../../settings/settings";
import { colorTerm, termKind, type TermPalette } from "../../math/colorTerms";

/**
 * How grid math is drawn (Track P): the faint box lines in the board's drawing (SVG, in the block's own ink so the dark
 * theme treats them as it does everything drawn), what is written in each box in the HTML layer next to equations
 * (typeset math, signs and words), and, while one is being written in, the row and the current box in the chrome layer
 * (tokens, never inverted). Box lines are the block's ink at this share, which is at least 3:1 against the board in
 * every theme (see gridMath.test.ts).
 */

/** What one box shows: typeset math, a sign or words, centered, in the block's ink. */
export function CellContent({
  cell,
  font,
  color,
  kind,
  palette,
}: {
  cell: GridCell;
  font: number;
  color: string;
  /** With color-coded terms on: which kind of term this box is (like terms across the block are alike). */
  kind?: number;
  palette: TermPalette | null;
}) {
  if (!cell.content) return null;
  if (cell.kind === "math") {
    // Color-coded terms (2.19) color each term box by its kind; a sign stays plain in its own box, a line under or
    // over the term says the kind as well, so color is never the only cue.
    const latex = palette && kind !== undefined ? colorTerm(cell.content, kind, palette) : cell.content;
    return <EquationView latex={latex} fontSize={font} color={color} decorative data-latex={cell.content} />;
  }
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
  // The row being worked on and the box being read are shaded behind the writing (a shade over it would wash it out);
  // their outlines are drawn over, in the chrome layer.
  const workingRow = useGridEditing((s) => (s.id === obj.id ? s.row : -1));
  const workingIndex = useGridEditing((s) => s.index);
  const readingCell = useGridEditing((s) => (s.reading?.id === obj.id ? s.reading.cellId : null));
  const shaded = workingRow >= 0 ? layout.rows[Math.min(workingRow, layout.rows.length - 1)] : undefined;
  const shadeEnd = shaded
    ? Math.max(layout.width, boxPlace(obj, { row: workingRow, index: workingIndex }).x + obj.box.width)
    : 0;
  const reading = readingCell ? layout.rows.flatMap((r) => r.cells).find((c) => c.id === readingCell) : undefined;
  const coloring = useSettings((s) => s.colorTerms);
  const palette = useTermPalette();
  // Like terms, across the whole block, share a kind: the first kind seen is 0, the next 1, and so on.
  const kinds = new Map<string, number>();
  const kindOf = (cell: GridCell): number | undefined => {
    if (!coloring || cell.kind !== "math" || !cell.content.trim()) return undefined;
    const key = termKind(cell.content);
    if (!kinds.has(key)) kinds.set(key, kinds.size);
    return kinds.get(key);
  };
  return (
    <div data-object-id={obj.id} data-math="gridMath" className="mc-board-math mc-embed mc-grid-math" style={style}>
      {shaded ? (
        <div
          className="mc-grid-shade"
          data-testid="grid-row-shade"
          style={{ left: 0, top: shaded.y, width: shadeEnd, height: shaded.height }}
        />
      ) : null}
      {reading ? (
        <div
          className="mc-grid-shade"
          data-shade="reading"
          style={{
            left: reading.x,
            top: layout.rows[reading.row]!.y,
            width: reading.width,
            height: layout.rows[reading.row]!.height,
          }}
        />
      ) : null}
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
              <CellContent cell={cell} font={font} color={obj.style.stroke} kind={kindOf(cell)} palette={palette} />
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
export function GridMathChrome({ obj, row, index }: { obj: GridMath; row: number; index: number }) {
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
  return (
    <g
      transform={`translate(${obj.position.x} ${obj.position.y})`}
      className="mc-grid-chrome"
      data-grid-chrome={obj.id}
    >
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

/** The box being read aloud, outlined with a thick dashed line (a shade and a line, never color alone). */
export function GridMathReading({ obj, cellId }: { obj: GridMath; cellId: string }) {
  const layout = layoutOf(obj);
  const place = layout.rows.flatMap((r) => r.cells).find((c) => c.id === cellId);
  if (!place) return null;
  const row = layout.rows[place.row]!;
  return (
    <g transform={`translate(${obj.position.x} ${obj.position.y})`} className="mc-grid-chrome" aria-hidden="true">
      <rect
        className="mc-grid-reading"
        data-testid="grid-reading-box"
        data-cell={cellId}
        x={place.x}
        y={row.y}
        width={place.width}
        height={row.height}
      />
    </g>
  );
}
