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
export function sizeFor(table: Pick<Table, "size" | "cells">, cells: Cells): Size {
  const before = tableShape(table.cells);
  const after = tableShape(cells);
  const w = table.size.width / Math.max(1, before.columns);
  const h = table.size.height / Math.max(1, before.rows);
  return { width: Math.round(w * after.columns * 100) / 100, height: Math.round(h * after.rows * 100) / 100 };
}

/** Whether two tables' cells are the same. */
export function sameCells(a: Cells, b: Cells): boolean {
  return a.length === b.length && a.every((r, i) => r.length === b[i]!.length && r.every((v, j) => v === b[i]![j]));
}

/** What screen readers call a cell's field: its column's heading and its row, or "Heading of column 2". */
export function cellName(cells: Cells, row: number, column: number): string {
  const heading = cells[0]?.[column]?.trim();
  if (row === 0) return `Heading of column ${column + 1}`;
  return `${heading ? heading : `Column ${column + 1}`}, row ${row}`;
}
