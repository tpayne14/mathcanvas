import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import {
  cellName,
  sizeFor,
  withCell,
  withColumnAdded,
  withColumnRemoved,
  withRowAdded,
  withRowRemoved,
  type Cells,
} from "../../doc/table";
import { TABLE_MAX_COLUMNS, TABLE_MAX_ROWS, type Table } from "../../doc/types";
import { rotationCenter } from "./drawing";

/**
 * Editing a table of values in place on the board (the owner's request, 30 November 2026): a field over
 * each cell, in the board's HTML layer so it moves and zooms with the board, and buttons below it to add
 * and take away rows and columns. Tab goes along the cells; Enter goes down a column (adding a row at the
 * bottom); Escape or clicking away finishes, as one change. The details panel edits the same cells.
 */

export function TableEditor({ table, onFinish }: { table: Table; onFinish(cells: Cells | null): void }) {
  const [cells, setCells] = useState<Cells>(table.cells);
  const [at, setAt] = useState({ row: table.cells.length > 1 ? 1 : 0, column: 0 });
  const box = useRef<HTMLDivElement>(null);
  const done = useRef(false);
  const latest = useRef(cells);
  useEffect(() => {
    latest.current = cells;
  }, [cells]);
  const finish = (keep: boolean) => {
    if (done.current) return;
    done.current = true;
    onFinish(keep ? latest.current : null);
  };
  // Where the focus goes next, once the cells it's in are drawn (a new row's, say): once, then forgotten.
  const pendingFocus = useRef<{ row: number; column: number } | null>(null);
  const [, redraw] = useState(0);
  const focusCell = (row: number, column: number) => {
    pendingFocus.current = { row, column };
    redraw((n) => n + 1);
  };
  useEffect(() => {
    const to = pendingFocus.current;
    if (!to) return;
    pendingFocus.current = null;
    box.current
      ?.querySelector<HTMLInputElement>(`input[data-row="${to.row}"][data-column="${to.column}"]`)
      ?.focus({ preventScroll: true });
  });
  // Opened, the first row under the headings. A frame later: the press that opened it may still move the
  // focus to the board.
  useEffect(() => {
    const frame = requestAnimationFrame(() => focusCell(table.cells.length > 1 ? 1 : 0, 0));
    return () => cancelAnimationFrame(frame);
    // Only where it starts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Focus leaving the editor (clicking away, Tab past Done) finishes it.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const out = (e: FocusEvent) => {
      if (!el.contains(e.relatedTarget as Node | null)) finish(true);
    };
    el.addEventListener("focusout", out);
    return () => el.removeEventListener("focusout", out);
    // finish reads refs only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const rows = cells.length;
  const columns = cells[0]?.length ?? 1;
  const size = sizeFor(table, cells);
  const w = size.width / columns;
  const h = size.height / rows;
  const c = rotationCenter(table);

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>, row: number, column: number) => {
    if (e.key === "Escape") {
      e.preventDefault();
      finish(true);
    } else if (e.key === "Enter") {
      // Down the column, as in a spreadsheet; past the bottom, a new row.
      e.preventDefault();
      if (row + 1 >= rows) {
        if (rows >= TABLE_MAX_ROWS) return;
        setCells((now) => withRowAdded(now, now.length));
      }
      setAt({ row: row + 1, column });
      focusCell(row + 1, column);
    }
  };

  const button = (label: string, action: () => void, disabled: boolean) => (
    <button
      type="button"
      className="mc-table-editor-button"
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={action}
    >
      {label}
    </button>
  );

  return (
    <div
      ref={box}
      className="mc-table-editor"
      role="group"
      aria-label={`Editing the table. Tab goes along the cells, Enter down a column; Escape finishes.`}
      data-editing-id={table.id}
      style={{
        left: table.position.x,
        top: table.position.y,
        width: size.width,
        ...(table.rotation ? { transform: `rotate(${table.rotation}deg)`, transformOrigin: `${c.x}px ${c.y}px` } : {}),
      }}
    >
      <div
        className="mc-table-editor-cells"
        style={{ gridTemplateColumns: `repeat(${columns}, ${w}px)`, gridAutoRows: `${h}px` }}
      >
        {cells.map((row, r) =>
          row.map((value, col) => (
            <input
              key={`${r},${col}`}
              data-row={r}
              data-column={col}
              aria-label={cellName(cells, r, col)}
              value={value}
              spellCheck={false}
              style={{ fontSize: table.fontSize, color: table.style.stroke, fontWeight: r === 0 ? 700 : undefined }}
              onFocus={() => setAt({ row: r, column: col })}
              onChange={(e) => setCells((now) => withCell(now, r, col, e.target.value))}
              onKeyDown={(e) => onKeyDown(e, r, col)}
            />
          )),
        )}
      </div>
      <div className="mc-table-editor-buttons">
        {button("Add row", () => setCells((now) => withRowAdded(now, at.row + 1)), rows >= TABLE_MAX_ROWS)}
        {button(
          "Add column",
          () => setCells((now) => withColumnAdded(now, at.column + 1)),
          columns >= TABLE_MAX_COLUMNS,
        )}
        {button(
          "Remove row",
          () => {
            setCells((now) => withRowRemoved(now, at.row));
            const next = Math.max(0, Math.min(at.row, rows - 2));
            setAt({ row: next, column: at.column });
            focusCell(next, at.column);
          },
          rows <= 1,
        )}
        {button(
          "Remove column",
          () => {
            setCells((now) => withColumnRemoved(now, at.column));
            const next = Math.max(0, Math.min(at.column, columns - 2));
            setAt({ row: at.row, column: next });
            focusCell(at.row, next);
          },
          columns <= 1,
        )}
        {button("Done", () => finish(true), false)}
      </div>
    </div>
  );
}
