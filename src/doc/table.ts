import { TABLE_MAX_COLUMNS, TABLE_MAX_ROWS, type Size, type Table } from "./types";

/**
 * Tables of values (the owner's request, 30 November 2026; the start of roadmap 2.9): the pure parts shared
 * by the board's table editor, the details panel and the actions.
 */

export type Cells = readonly (readonly string[])[];

/** How many rows and columns a table has. */
export function tableShape(cells: Cells): { rows: number; columns: number } {
  return { rows: cells.length, columns: cells[0]?.length ?? 0 };
}

const clamp = (n: number, max: number) => Math.max(1, Math.min(max, Math.round(n)));

/** The cells with this many rows and columns: new ones empty, ones taken away from the end (bottom, right). */
export function withShape(cells: Cells, rows: number, columns: number): string[][] {
  const r = clamp(rows, TABLE_MAX_ROWS);
  const c = clamp(columns, TABLE_MAX_COLUMNS);
  return Array.from({ length: r }, (_, i) => Array.from({ length: c }, (_, j) => cells[i]?.[j] ?? ""));
}

/** One cell changed. */
export function withCell(cells: Cells, row: number, column: number, value: string): string[][] {
  return cells.map((r, i) => r.map((v, j) => (i === row && j === column ? value : v)));
}

/** A row put in before `at` (at the end when `at` is the row count), or taken out. */
export function withRowAdded(cells: Cells, at: number): string[][] {
  if (cells.length >= TABLE_MAX_ROWS) return cells.map((r) => [...r]);
  const blank = Array.from({ length: cells[0]?.length ?? 1 }, () => "");
  return [...cells.slice(0, at).map((r) => [...r]), blank, ...cells.slice(at).map((r) => [...r])];
}
export function withRowRemoved(cells: Cells, at: number): string[][] {
  if (cells.length <= 1) return cells.map((r) => [...r]);
  return cells.filter((_, i) => i !== at).map((r) => [...r]);
}

/** A column put in before `at`, or taken out. */
export function withColumnAdded(cells: Cells, at: number): string[][] {
  if ((cells[0]?.length ?? 0) >= TABLE_MAX_COLUMNS) return cells.map((r) => [...r]);
  return cells.map((r) => [...r.slice(0, at), "", ...r.slice(at)]);
}
export function withColumnRemoved(cells: Cells, at: number): string[][] {
  if ((cells[0]?.length ?? 0) <= 1) return cells.map((r) => [...r]);
  return cells.map((r) => r.filter((_, j) => j !== at));
}

/** A row, a column or the whole table emptied, keeping its shape. */
export function withRowCleared(cells: Cells, at: number): string[][] {
  return cells.map((r, i) => r.map((v) => (i === at ? "" : v)));
}
export function withColumnCleared(cells: Cells, at: number): string[][] {
  return cells.map((r) => r.map((v, j) => (j === at ? "" : v)));
}
export function withTableCleared(cells: Cells): string[][] {
  return cells.map((r) => r.map(() => ""));
}

/** The box a table's new cells take: each cell keeps the size it has now. */
export function sizeFor(table: Pick<Table, "size" | "cells" | "layout">, cells: Cells): Size {
  // Both as shown: for "across" the box has the stored columns going down.
  const before = tableShape(shownCells(table));
  const after = tableShape(shownCells({ layout: table.layout, cells }));
  const w = table.size.width / Math.max(1, before.columns);
  const h = table.size.height / Math.max(1, before.rows);
  return { width: Math.round(w * after.columns * 100) / 100, height: Math.round(h * after.rows * 100) / 100 };
}

/** Whether two tables' cells are the same. */
export function sameCells(a: Cells, b: Cells): boolean {
  return a.length === b.length && a.every((r, i) => r.length === b[i]!.length && r.every((v, j) => v === b[i]![j]));
}

/** What screen readers call a cell's field: its column's heading and its row, or "Heading of column 2". */
export function cellName(cells: Cells, row: number, column: number, across = false): string {
  const heading = cells[0]?.[column]?.trim();
  if (across) {
    if (row === 0) return `Heading of row ${column + 1}`;
    return `${heading ? heading : `Row ${column + 1}`}, value ${row}`;
  }
  if (row === 0) return `Heading of column ${column + 1}`;
  return `${heading ? heading : `Column ${column + 1}`}, row ${row}`;
}

/** Whether a table shows its variables as rows (values going across) instead of columns. */
export const isAcross = (table: Pick<Table, "layout">): boolean => table.layout === "across";

/** Rows turned into columns and back (the same list for either way). */
export function transpose(cells: Cells): string[][] {
  const columns = cells[0]?.length ?? 0;
  return Array.from({ length: columns }, (_, c) => cells.map((row) => row[c] ?? ""));
}

/**
 * The cells as the table shows them: as stored for the usual layout, turned round for `"across"`, so row 0 of
 * what is shown is the first variable's heading and its values.
 */
export function shownCells(table: Pick<Table, "cells" | "layout">): Cells {
  return isAcross(table) ? transpose(table.cells) : table.cells;
}

/** The stored cells for cells as shown (the other way round from `shownCells`). */
export function storedCells(table: Pick<Table, "layout">, shown: Cells): string[][] {
  return isAcross(table) ? transpose(shown) : shown.map((r) => [...r]);
}

/** Where a shown cell is in the stored cells: the same spot, or swapped for "across". */
export function storedSpot(table: Pick<Table, "layout">, row: number, column: number): { row: number; column: number } {
  return isAcross(table) ? { row: column, column: row } : { row, column };
}

/**
 * The layout a table made by dragging a box this wide and tall gets: wider than about 1.5 to 1 puts the variables
 * down the side, with their values going across; anything else is the usual layout.
 */
export const ACROSS_RATIO = 1.5;
export function layoutForDrag(width: number, height: number): "across" | undefined {
  return height > 0 && width / height > ACROSS_RATIO ? "across" : undefined;
}

/** The words for the swap button and its tooltip, by the layout the table has now. */
export const SWAP_LABEL = "Swap rows and columns";
export const swapTooltip = (table: Pick<Table, "layout">) =>
  isAcross(table) ? "Show the values down instead of across" : "Show the values across instead of down";

/**
 * What changes when a table's rows and columns are swapped: only `layout` (so every value stays with its variable),
 * and the box, which keeps each cell's size and its center, so the table turns round its middle. `layout` is
 * null when the new layout is the usual one (the field is then taken away).
 */
export function swapped(table: Pick<Table, "layout" | "size" | "position" | "cells">): {
  layout: "across" | null;
  size: Size;
  position: { x: number; y: number };
} {
  const { rows, columns } = tableShape(shownCells(table));
  const cw = table.size.width / Math.max(1, columns);
  const ch = table.size.height / Math.max(1, rows);
  // After the swap the shown rows are today's columns, and the other way round.
  const size = { width: Math.round(cw * rows * 100) / 100, height: Math.round(ch * columns * 100) / 100 };
  const position = {
    x: Math.round((table.position.x + (table.size.width - size.width) / 2) * 100) / 100,
    y: Math.round((table.position.y + (table.size.height - size.height) / 2) * 100) / 100,
  };
  return { layout: isAcross(table) ? null : "across", size, position };
}

/** The least a dragged table box can be for each shown column and row, so the writing still fits. */
const MIN_DRAGGED_CELL = { width: 40, height: 28 };

/**
 * The box, and the layout, of a table made by dragging from one corner to the other: the dragged box (never
 * smaller than its cells can hold), with the variables across when it is wider than about 1.5 to 1.
 */
export function tableFromDrag(
  start: { x: number; y: number },
  end: { x: number; y: number },
  rows: number,
  columns: number,
): { layout: "across" | undefined; position: { x: number; y: number }; size: Size } {
  const dragged = { width: Math.abs(end.x - start.x), height: Math.abs(end.y - start.y) };
  const layout = layoutForDrag(dragged.width, dragged.height);
  const [shownRows, shownColumns] = layout ? [columns, rows] : [rows, columns];
  const size = {
    width: Math.round(Math.max(dragged.width, shownColumns * MIN_DRAGGED_CELL.width)),
    height: Math.round(Math.max(dragged.height, shownRows * MIN_DRAGGED_CELL.height)),
  };
  return {
    layout,
    position: { x: Math.round(Math.min(start.x, end.x)), y: Math.round(Math.min(start.y, end.y)) },
    size,
  };
}
