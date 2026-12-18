import { cellSpeech } from "./gridReading";
import { GRID_MATH_MAX_CELLS, type GridCell, type GridMath, type Point } from "./types";
import { layoutOf, newCell, signFor, signWords, withCellRemoved, type CellRef } from "./gridMath";

/**
 * Moving terms in a block of grid math (Track P step P4, decision 10): a term dropped between two boxes is
 * inserted there, a term dropped on a box swaps with it. Everything here is plain arithmetic on the block's data,
 * so dragging, pick up and place and the voice phrases all make the same move (and one checked command each).
 */

/** Where a term can go: between two boxes of a row (`insert`, before the box at `index`), or on a box (`swap`). */
export type DropSpot =
  | { readonly kind: "insert"; readonly row: number; readonly index: number }
  | { readonly kind: "swap"; readonly row: number; readonly index: number };

const same = (a: CellRef, b: CellRef) => a.row === b.row && a.index === b.index;

/** Whether dropping the term at `from` in this spot would change nothing (back where it is). */
function isNoOp(from: CellRef, spot: DropSpot): boolean {
  if (spot.kind === "swap") return same(from, spot);
  return spot.row === from.row && (spot.index === from.index || spot.index === from.index + 1);
}

/** The block with the term at `from` moved to `spot`; null if it can't (nothing written there, no change, no room). */
export function moveTerm(obj: GridMath, from: CellRef, spot: DropSpot): GridMath | null {
  const source = obj.gridRows[from.row]?.cells[from.index];
  const target = obj.gridRows[spot.row];
  if (!source || !source.content.trim() || !target || isNoOp(from, spot)) return null;
  if (spot.kind === "swap") {
    const other = target.cells[spot.index];
    if (!other) return null;
    const swapped = (row: (typeof obj.gridRows)[number]) =>
      row.cells.some((c) => c.id === source.id || c.id === other.id)
        ? { ...row, cells: row.cells.map((c) => (c.id === source.id ? other : c.id === other.id ? source : c)) }
        : row;
    return { ...obj, gridRows: obj.gridRows.map(swapped) };
  }
  if (spot.index < 0 || spot.index > target.cells.length) return null;
  if (spot.row !== from.row && target.cells.length >= GRID_MATH_MAX_CELLS) return null;
  // The term leaves its row (the rest shifts left), then goes in at the gap, which moved with it if it was before it.
  const at = spot.row === from.row && spot.index > from.index ? spot.index - 1 : spot.index;
  const leftBehind = obj.gridRows[from.row]!.cells.filter((_, i) => i !== from.index);
  let rows = obj.gridRows.map((row, r) => {
    if (r === from.row && r === spot.row)
      return { ...row, cells: [...leftBehind.slice(0, at), source, ...leftBehind.slice(at)] };
    if (r === from.row) return { ...row, cells: leftBehind };
    if (r === spot.row) return { ...row, cells: [...row.cells.slice(0, at), source, ...row.cells.slice(at)] };
    return row;
  });
  // A row the term left empty goes (the rows below move up), unless it is the only one.
  rows = rows.filter((row, r) => row.cells.length > 0 || (r === from.row && rows.length === 1));
  if (!rows.length) return null;
  return { ...obj, gridRows: rows.map((row) => (row.cells.length ? row : { ...row, cells: [newCell()] })) };
}

/** Every place the term at `from` can be dropped, in reading order: each gap in a row, then each box, row by row. */
export function dropSpots(obj: GridMath, from: CellRef): DropSpot[] {
  const spots: DropSpot[] = [];
  obj.gridRows.forEach((row, r) => {
    for (let i = 0; i <= row.cells.length; i++) {
      const gap: DropSpot = { kind: "insert", row: r, index: i };
      if (!isNoOp(from, gap)) spots.push(gap);
      const cell = row.cells[i];
      if (cell && cell.content.trim() && !(r === from.row && i === from.index))
        spots.push({ kind: "swap", row: r, index: i });
    }
  });
  return spots;
}

/** The spot where a term picked up at `from` is first offered: the next one on after where it is (or the last). */
export function firstSpot(
  obj: GridMath,
  from: CellRef,
  spots: readonly DropSpot[] = dropSpots(obj, from),
): DropSpot | null {
  const after = spots.find(
    (s) =>
      s.row > from.row ||
      (s.row === from.row && s.index > from.index) ||
      (s.row === from.row && s.index === from.index && s.kind === "insert"),
  );
  return after ?? spots[spots.length - 1] ?? null;
}

/** The spot a pointer at `p` (relative to the block) means: the middle of a box is "swap", near an edge "insert". */
export function spotAt(obj: GridMath, from: CellRef, p: Point): DropSpot | null {
  const layout = layoutOf(obj);
  if (!layout.rows.length) return null;
  // The row the pointer is in, or the nearest one.
  let r = layout.rows.findIndex((row) => p.y >= row.y && p.y < row.y + row.height);
  if (r < 0) r = p.y < 0 ? 0 : layout.rows.length - 1;
  const row = layout.rows[r]!;
  let spot: DropSpot | null = null;
  const last = row.cells[row.cells.length - 1];
  if (!last || p.x >= last.x + last.width) spot = { kind: "insert", row: r, index: row.cells.length };
  else if (p.x < 0) spot = { kind: "insert", row: r, index: 0 };
  else {
    const hit = row.cells.find((c) => p.x >= c.x && p.x < c.x + c.width) ?? last;
    const share = (p.x - hit.x) / hit.width;
    const cell = obj.gridRows[r]!.cells[hit.index]!;
    if (share >= 0.25 && share <= 0.75 && cell.content.trim()) spot = { kind: "swap", row: r, index: hit.index };
    else spot = { kind: "insert", row: r, index: share < 0.5 ? hit.index : hit.index + 1 };
  }
  return isNoOp(from, spot) ? null : spot;
}

/** Where a spot is described in words: "the end of row 1", "between 2 x and 7", "in place of 7". */
export function spotWords(obj: GridMath, spot: DropSpot): string {
  const row = obj.gridRows[spot.row];
  if (!row) return "";
  const said = (i: number) => {
    const c = row.cells[i];
    return c ? cellSpeech(c) || "an empty box" : "";
  };
  if (spot.kind === "swap") return `in place of ${said(spot.index)}`;
  const rowName = obj.gridRows.length > 1 ? ` of row ${spot.row + 1}` : "";
  if (spot.index === 0) return `the start${rowName}`;
  if (spot.index >= row.cells.length) return `the end${rowName}`;
  return `between ${said(spot.index - 1)} and ${said(spot.index)}`;
}

/** What was done, said: "Moved 3 to the end of row 1", "Swapped 2 x and 7". */
export function moveWords(before: GridMath, from: CellRef, spot: DropSpot): string {
  const source = before.gridRows[from.row]?.cells[from.index];
  const name = source ? cellSpeech(source) : "the term";
  if (spot.kind === "swap") {
    const other = before.gridRows[spot.row]?.cells[spot.index];
    return `Swapped ${name} and ${other ? cellSpeech(other) : "the box"}`;
  }
  return `Moved ${name} to ${spotWords(before, spot)}`;
}

/** The place the term ended up (the box that now holds it), for the writing to carry on from. */
export function whereIs(obj: GridMath, id: string): CellRef | null {
  for (let r = 0; r < obj.gridRows.length; r++) {
    const i = obj.gridRows[r]!.cells.findIndex((c) => c.id === id);
    if (i >= 0) return { row: r, index: i };
  }
  return null;
}

/* ------------------------------ naming a term by what is said ------------------------------ */

const lettersOnly = (s: string) => s.toLowerCase().replace(/[\s{}\\]/g, "");

/** Whether a box is the one `name` names: its LaTeX, its spoken form ("2 x"), its sign or its words. */
export function cellIsCalled(cell: Pick<GridCell, "kind" | "content">, name: string, latex?: string): boolean {
  const said = lettersOnly(name);
  if (!said || !cell.content.trim()) return false;
  if (cell.kind === "text") return lettersOnly(cell.content) === said;
  if (cell.kind === "sign") {
    const sign = signFor(name.trim());
    return (
      sign === cell.content ||
      lettersOnly(signWords(cell.content)) === said ||
      (SIGN_ALIASES[said] ?? "") === cell.content
    );
  }
  return (
    (latex !== undefined && lettersOnly(latex) === lettersOnly(cell.content)) ||
    lettersOnly(cellSpeech(cell)) === said ||
    lettersOnly(cell.content) === said
  );
}

/** Other things people say for a sign. */
const SIGN_ALIASES: Record<string, string> = {
  add: "+",
  minus: "\u2212",
  subtract: "\u2212",
  equal: "=",
  equals: "=",
  equalsign: "=",
  times: "\u00d7",
  multiply: "\u00d7",
  over: "\u00f7",
  divide: "\u00f7",
  dividedby: "\u00f7",
};

/**
 * The boxes `name` could mean, in reading order. `latex` is the name read as math ("two x" is 2x), so it is told by
 * the caller (the voice module owns the spoken-math reader).
 */
export function findCells(obj: GridMath, name: string, latex?: string): CellRef[] {
  const found: CellRef[] = [];
  obj.gridRows.forEach((row, r) =>
    row.cells.forEach((cell, index) => {
      if (cellIsCalled(cell, name, latex)) found.push({ row: r, index });
    }),
  );
  return found;
}

/** The block with this box taken away, closing the gap (decision 9); the row goes too if it was its only box. */
export function withBoxDeleted(obj: GridMath, at: CellRef): GridMath {
  const row = obj.gridRows[at.row];
  if (!row?.cells[at.index]) return obj;
  if (row.cells.length === 1 && obj.gridRows.length > 1)
    return { ...obj, gridRows: obj.gridRows.filter((_, r) => r !== at.row) };
  return withCellRemoved(obj, at.row, at.index);
}
