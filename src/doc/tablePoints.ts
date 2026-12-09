import type { Cells } from "./table";
import type { GraphPoint, ObjectId, Table, Viewport, WorkspaceDocument } from "./types";
import { objectOf } from "./types";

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
export function readTableRows(cells: Cells): TableRows {
  const points: { row: number; x: number; y: number }[] = [];
  const skipped: number[] = [];
  cells.forEach((cellsInRow, row) => {
    if (row === 0) return;
    const [xCell = "", yCell = ""] = cellsInRow;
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
export function tablePoints(table: Pick<Table, "id" | "cells">): GraphPoint[] {
  return readTableRows(table.cells).points.map(({ row, x, y }) => ({
    id: `${TABLE_POINT_PREFIX}${table.id}:${row}`,
    name: `(${tidy(x)}, ${tidy(y)})`,
    x,
    y,
    open: false,
    color: TABLE_POINT_COLOR,
    hideName: true,
  }));
}

/** The tables in the document linked to this graph, in the board's order. */
export function tablesLinkedTo(doc: WorkspaceDocument, graphId: ObjectId): Table[] {
  return doc.order.flatMap((id) => {
    const obj = objectOf(doc, id);
    return obj?.type === "table" && obj.graphLink === graphId ? [obj] : [];
  });
}

/** Every point the tables linked to this graph plot. */
export function pointsPlottedOn(doc: WorkspaceDocument, graphId: ObjectId): GraphPoint[] {
  return tablesLinkedTo(doc, graphId).flatMap(tablePoints);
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
export function skippedNote(skipped: readonly number[]): string {
  if (skipped.length === 0) return "";
  const rows = skipped.length === 1 ? `Row ${skipped[0]} is` : `Rows ${skipped.join(", ")} are`;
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
