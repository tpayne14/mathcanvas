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
 * and take away rows and columns at the bottom and right. Tab goes along the cells; Enter goes down a
 * column (adding a row at the bottom); Escape or clicking away finishes. Every change goes into the board
 * straight away, so Ctrl + Z undoes it (the owner's report): a run of typing in a cell is one step, adding or
 * taking away a row or column another. The details panel edits the same cells.
 */

export function TableEditor({
  table,
  onChange,
  onFinish,
}: {
  table: Table;
  /** The cells changed; `coalesce` joins a run of typing in one cell into one undo step. */
  onChange(cells: Cells, coalesce?: string): void;
  onFinish(): void;
}) {
  const cells = table.cells;
  const box = useRef<HTMLDivElement>(null);
  const done = useRef(false);
  const finish = () => {
    if (done.current) return;
    done.current = true;
    onFinish();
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
      if (el.contains(e.relatedTarget as Node | null)) return;
      const from = e.target;
      // Going nowhere can mean the focused cell was taken away with its row or column, or a button turned
      // off (Remove last row with the caret in that row: the owner's report), which isn't clicking away. That
      // shows once the change is drawn: then the editor stays, the focus on a cell that's left.
      if (!e.relatedTarget && from instanceof HTMLElement) {
        setTimeout(() => {
          if (!el.isConnected || el.contains(document.activeElement)) return;
          if (!from.isConnected || from.matches(":disabled")) {
            el.querySelector<HTMLInputElement>("input")?.focus({ preventScroll: true });
          } else finish();
        });
        return;
      }
      finish();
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
      finish();
    } else if (e.key === "Enter") {
      // Down the column, as in a spreadsheet; past the bottom, a new row.
      e.preventDefault();
      if (row + 1 >= rows) {
        if (rows >= TABLE_MAX_ROWS) return;
        onChange(withRowAdded(cells, cells.length));
      }
      focusCell(row + 1, column);
    }
  };

  /** The cell with the focus, if one has it. */
  const focusedCell = () => {
    const active = document.activeElement;
    if (!(active instanceof HTMLInputElement) || !box.current?.contains(active)) return null;
    return { row: Number(active.dataset.row), column: Number(active.dataset.column) };
  };
  // Taking away the row or column the focus is in moves it to the one before, so typing carries on there.
  const removeLastRow = () => {
    const at = focusedCell();
    onChange(withRowRemoved(cells, rows - 1));
    if (at && at.row >= rows - 1) focusCell(rows - 2, at.column);
  };
  const removeLastColumn = () => {
    const at = focusedCell();
    onChange(withColumnRemoved(cells, columns - 1));
    if (at && at.column >= columns - 1) focusCell(at.row, columns - 2);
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
              onChange={(e) => onChange(withCell(cells, r, col, e.target.value), `table-cell:${table.id}:${r},${col}`)}
              onKeyDown={(e) => onKeyDown(e, r, col)}
            />
          )),
        )}
      </div>
      <div className="mc-table-editor-buttons">
        {button("Add row", () => onChange(withRowAdded(cells, rows)), rows >= TABLE_MAX_ROWS)}
        {button("Add column", () => onChange(withColumnAdded(cells, columns)), columns >= TABLE_MAX_COLUMNS)}
        {button("Remove last row", removeLastRow, rows <= 1)}
        {button("Remove last column", removeLastColumn, columns <= 1)}
        {button("Done", finish, false)}
      </div>
    </div>
  );
}
