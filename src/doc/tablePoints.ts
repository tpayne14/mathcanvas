import { parameterValues } from "../math/graph";
import { parseFunction } from "../math/functions";
import { effectiveLinks } from "./connections";
import type { Cells } from "./table";
import type { Graph, GraphPoint, ObjectId, Table, Viewport, WorkspaceDocument } from "./types";
import { objectOf, setObject } from "./types";

/**
 * A table linked to a graph (Phase 2, step G2): its rows are plotted on the graph as points. The points are
 * worked out from the table whenever it is drawn, never stored on the graph, so they follow every typed cell
 * and go with the link. The first column is x and the second is y; the first row is the headings.
 */

/** Table points' ids start with this, so the graph can tell them from points placed on it by hand. */
export const TABLE_POINT_PREFIX = "table:";

export const isTablePointId = (id: string) => id.startsWith(TABLE_POINT_PREFIX);

/** The color of the points a table plots: a blue that is not any function's. */
export const TABLE_POINT_COLOR = "#1971c2";

const NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)$/;

/**
 * A cell read as a number: "3", "-2.5", ".5" and a minus sign written "−" (and a plain fraction, "1/2");
 * null for anything else, so "abc", "1,5" and "" are not numbers.
 */
export function cellNumber(cell: string): number | null {
  const text = cell.trim().replace(/[−–]/g, "-");
  if (NUMBER.test(text)) return Number(text);
  const [top, bottom, ...more] = text.split("/").map((part) => part.trim());
  if (top !== undefined && bottom !== undefined && more.length === 0 && NUMBER.test(top) && NUMBER.test(bottom)) {
    const value = Number(top) / Number(bottom);
    return Number.isFinite(value) ? value : null;
  }
  return null;
}

export interface TableRows {
  /** The rows that plot, each with the row's number (the headings are row 0, so the first data row is 1). */
  readonly points: readonly { readonly row: number; readonly x: number; readonly y: number }[];
  /** The rows with something in x or y that isn't a number, or one of the two missing: not plotted. */
  readonly skipped: readonly number[];
}

/** What a table's rows give: points, and the rows that can't be points. A row with both cells empty is just blank. */
export function readTableRows(cells: Cells, column = 1): TableRows {
  const points: { row: number; x: number; y: number }[] = [];
  const skipped: number[] = [];
  cells.forEach((cellsInRow, row) => {
    if (row === 0) return;
    const xCell = cellsInRow[0] ?? "";
    const yCell = cellsInRow[column] ?? "";
    if (!xCell.trim() && !yCell.trim()) return;
    const x = cellNumber(xCell);
    const y = cellNumber(yCell);
    if (x === null || y === null) skipped.push(row);
    else points.push({ row, x, y });
  });
  return { points, skipped };
}

const tidy = (n: number) => String(Math.round(n * 1000) / 1000);

/** The graph points a table's rows make: filled dots, named by their coordinates. */
export function tablePoints(table: Pick<Table, "id" | "cells">, column = 1): GraphPoint[] {
  return readTableRows(table.cells, column).points.map(({ row, x, y }) => ({
    // The second column's points keep the id they have always had; another column's say which.
    id: `${TABLE_POINT_PREFIX}${table.id}:${row}${column === 1 ? "" : `:c${column}`}`,
    name: `(${tidy(x)}, ${tidy(y)})`,
    x,
    y,
    open: false,
    color: TABLE_POINT_COLOR,
    hideName: true,
  }));
}

/**
 * The function a table's y column is filled from (Phase 2, step G3): the first of the graph's functions that
 * is a plain y = f(x), skipping inequalities, curves solved for x, and empty or unreadable ones. Null when the
 * graph has none (or is a number line): the y column then stays as typed.
 */
export function fillFunction(graph: Graph, only?: string): ((x: number) => number) | null {
  if (graph.display === "numberLine") return null;
  const values = parameterValues(graph.parameters);
  for (const fn of graph.functions) {
    if (only !== undefined && fn.id !== only) continue;
    if (!fn.latex.trim()) continue;
    const parsed = parseFunction(fn.latex);
    if (parsed.ok && parsed.kind === "y" && parsed.inequality === null) return (x) => parsed.evaluate(x, values);
  }
  return null;
}

const tidyValue = (n: number) => String(Math.round(n * 1e6) / 1e6);

/**
 * The table's cells with the y column worked out from `f`: each row whose x is a number gets f(x) (empty where
 * the function isn't defined there), every other row's y is empty, and the headings stay.
 */
export function filledCells(cells: Cells, f: (x: number) => number, column = 1): string[][] {
  return cells.map((row, r) => {
    if (r === 0 || row.length <= column) return [...row];
    const x = cellNumber(row[0] ?? "");
    const y = x === null ? Number.NaN : f(x);
    return row.map((cell, c) => (c === column ? (Number.isFinite(y) ? tidyValue(y) : "") : cell));
  });
}

/**
 * The table's columns that are filled in right now, each with the function it is filled from: a column that a
 * link joins to a function of a graph that is there (see `effectiveLinks`), the function being plain y = f(x).
 */
function fillSources(doc: WorkspaceDocument, table: Table): Map<number, (x: number) => number> {
  const sources = new Map<number, (x: number) => number>();
  for (const link of effectiveLinks(doc)) {
    const { from, to } = link;
    if (to.object !== table.id || to.column === undefined || from.function === undefined) continue;
    const graph = objectOf(doc, from.object);
    if (graph?.type !== "graph") continue;
    const f = fillFunction(graph, from.function);
    if (f) sources.set(to.column, f);
  }
  return sources;
}

/** The numbers of the table's columns that are being filled in right now (so they can't be typed in). */
export function filledColumns(doc: WorkspaceDocument, table: Table): number[] {
  return [...fillSources(doc, table).keys()].sort((a, b) => a - b);
}

/** Whether this table's y column is being filled in right now (so it can't be typed in). */
export function isFilled(doc: WorkspaceDocument, table: Table): boolean {
  return fillSources(doc, table).has(1);
}

/** The table as it's shown and read: with each column that is linked to a function filled from it. */
export function effectiveTable(doc: WorkspaceDocument, table: Table): Table {
  const sources = fillSources(doc, table);
  if (sources.size === 0) return table;
  let cells: Cells = table.cells;
  for (const [column, f] of sources) cells = filledCells(cells, f, column);
  return { ...table, cells };
}

/** The document with every filled table replaced by what it shows; the same document when none is. */
export function withFilledTables(doc: WorkspaceDocument): WorkspaceDocument {
  let objects: Record<ObjectId, WorkspaceDocument["objects"][ObjectId]> | null = null;
  for (const id of doc.order) {
    const obj = objectOf(doc, id);
    if (obj?.type !== "table") continue;
    const shown = effectiveTable(doc, obj);
    if (shown === obj) continue;
    objects ??= { ...doc.objects };
    setObject(objects, id, shown);
  }
  return objects ? { ...doc, objects } : doc;
}

/** The table columns that plot on this graph: each with its table, in the board's order. */
export function plottedOn(doc: WorkspaceDocument, graphId: ObjectId): { table: Table; column: number }[] {
  const found: { table: Table; column: number }[] = [];
  for (const id of doc.order) {
    const obj = objectOf(doc, id);
    if (obj?.type !== "table") continue;
    for (const { from, to } of effectiveLinks(doc))
      if (from.object === id && from.column !== undefined && to.object === graphId && to.function === undefined)
        found.push({ table: obj, column: from.column });
  }
  return found.sort((a, b) => doc.order.indexOf(a.table.id) - doc.order.indexOf(b.table.id) || a.column - b.column);
}

/** The tables in the document linked to this graph, in the board's order. */
export function tablesLinkedTo(doc: WorkspaceDocument, graphId: ObjectId): Table[] {
  const tables: Table[] = [];
  for (const { table } of plottedOn(doc, graphId)) if (!tables.includes(table)) tables.push(table);
  return tables;
}

/** Every point the tables linked to this graph plot. */
export function pointsPlottedOn(doc: WorkspaceDocument, graphId: ObjectId): GraphPoint[] {
  return plottedOn(doc, graphId).flatMap(({ table, column }) => tablePoints(effectiveTable(doc, table), column));
}

/**
 * A view of the plane that holds all of these points with room around them, at least ten units across, with
 * the axes kept in view when the points are near them; null when there are none.
 */
export function viewportAround(points: readonly { x: number; y: number }[]): Viewport | null {
  if (points.length === 0) return null;
  const span = (values: number[]) => {
    const lo = Math.min(0, ...values);
    const hi = Math.max(0, ...values);
    const pad = Math.max((hi - lo) * 0.15, 1);
    const half = Math.max((hi - lo + 2 * pad) / 2, 5);
    const middle = (hi + lo) / 2;
    return [Math.floor(middle - half), Math.ceil(middle + half)] as const;
  };
  const [xMin, xMax] = span(points.map((p) => p.x));
  const [yMin, yMax] = span(points.map((p) => p.y));
  return { xMin, xMax, yMin, yMax };
}

/** A sentence about the rows left out, for the table and for the screen reader; "" when none are. */
export function skippedNote(skipped: readonly number[], across = false): string {
  if (skipped.length === 0) return "";
  const word = across ? "Column" : "Row";
  const rows = skipped.length === 1 ? `${word} ${skipped[0]} is` : `${word}s ${skipped.join(", ")} are`;
  return `${rows} not plotted: x and y must both be numbers.`;
}

const kept = new Map<string, GraphPoint[]>();

/**
 * These points, as the same array as the last time the same points were given, so a graph whose table points
 * haven't changed isn't drawn again when something else on the board changes.
 */
export function stablePoints(points: GraphPoint[]): GraphPoint[] {
  if (points.length === 0) return NONE;
  const key = JSON.stringify(points);
  const same = kept.get(key);
  if (same) return same;
  if (kept.size > 200) kept.clear();
  kept.set(key, points);
  return points;
}

const NONE: GraphPoint[] = [];
