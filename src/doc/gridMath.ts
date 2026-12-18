import { generateKeyBetween, generateNKeysBetween } from "fractional-indexing";
import { newId } from "./factories";
import {
  GRID_MATH_MAX_CELLS,
  GRID_MATH_MAX_ROWS,
  GRID_MATH_MAX_SPAN,
  objectOf,
  type DocObject,
  type GridCell,
  type GridCellKind,
  type GridMath,
  type GridRow,
  type ObjectId,
  type Point,
  type Size,
  type WorkspaceDocument,
} from "./types";

/**
 * Grid math (Track P, roadmap 2.27): the pure parts. A block is rows of boxes on the board's grid; a box is wide
 * enough for "12x²" at the block's text size and about twice a line tall. Everything here is plain arithmetic on the
 * block's data, so the geometry (box size, where a box is, keeping blocks apart) and the edits are tested without a
 * browser.
 */

/** A rectangle in board units. */
export interface BoxRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** The text size a new block uses when nothing else is remembered. */
export const DEFAULT_GRID_MATH_FONT_SIZE = 28;

/**
 * Every box line is one faint line, the same everywhere in a block (the lines between boxes as light as its outer edge),
 * painted from a token and not from the block's ink, so the writing is always the boldest thing. This is the light theme's
 * `--mc-box-line`, which prints on white (3:1 against it, as lines that carry meaning need); the board's other themes
 * have their own values in `tokens.css` (checked in `tokens.test.ts`).
 */
export const BOX_LINE_COLOR = "#8a8f9a";

/** Padding on each side of a term in its box, as a share of the text size. */
const PAD = 0.3;
/** A box is this many text sizes wide ("12x²" with padding fits, with room to spare) and 2.5 tall (2 lines). */
const BOX_WIDTH_EM = 3.4;
const BOX_HEIGHT_EM = 2.5;
/** Box sizes are rounded up to a multiple of this, so they are whole, tidy numbers. */
const ROUND = 4;

const roundUp = (n: number) => Math.ceil(n / ROUND - 1e-9) * ROUND;

/** The box for a text size (what a new block is made with). */
export function boxFor(fontSize: number): Size {
  return { width: roundUp(fontSize * BOX_WIDTH_EM), height: roundUp(fontSize * BOX_HEIGHT_EM) };
}

/** The text size a block with this box writes at (the inverse of `boxFor`, to the whole unit). */
export function fontSizeOf(box: Size): number {
  return Math.max(8, Math.floor(box.height / BOX_HEIGHT_EM + 1e-9));
}

/** A fraction is never set smaller than this, in board units (the design system's 14 px floor, at 100%). */
export const FRACTION_MIN_FONT = 14;

/** Whether this box holds a stacked fraction, which makes its row two boxes tall. */
export function isTall(cell: Pick<GridCell, "kind" | "content">): boolean {
  return cell.kind === "math" && /\\[dt]?frac(?![a-zA-Z])|\\binom(?![a-zA-Z])/.test(cell.content);
}

/** How many boxes tall a row is: 2 when any of its boxes is a fraction, otherwise 1. */
export function rowUnits(row: Pick<GridRow, "cells">): number {
  return row.cells.some(isTall) ? 2 : 1;
}

const WORDS_PER_COMMAND: Record<string, number> = {
  cdot: 0.7,
  times: 0.7,
  div: 0.7,
  pm: 0.7,
  le: 0.7,
  ge: 0.7,
  ne: 0.7,
  leq: 0.7,
  geq: 0.7,
  pi: 0.6,
  theta: 0.6,
  alpha: 0.6,
  beta: 0.6,
};

/** The text inside the group that starts at `at` (just after an opening brace), and where it ends. */
function group(latex: string, at: number): { inner: string; end: number } {
  let depth = 1;
  let i = at;
  for (; i < latex.length; i++) {
    if (latex[i] === "{") depth++;
    else if (latex[i] === "}" && --depth === 0) break;
  }
  return { inner: latex.slice(at, i), end: Math.min(i + 1, latex.length) };
}

/**
 * About how wide a piece of LaTeX is, in text sizes (em). An estimate from the characters, the same on every
 * device, so a term widens to two boxes in the same place for everyone. Fractions are set at 0.8 of the size.
 */
export function mathWidthEm(latex: string): number {
  let w = 0;
  let i = 0;
  const next = (): { text: string; end: number } => {
    // The argument after ^, _ or a command: a {group} or one character.
    while (latex[i] === " ") i++;
    if (latex[i] === "{") {
      const g = group(latex, i + 1);
      return { text: g.inner, end: g.end };
    }
    if (latex[i] === "\\") {
      const m = /^\\[a-zA-Z]+/.exec(latex.slice(i));
      const len = m ? m[0].length : 2;
      return { text: latex.slice(i, i + len), end: i + len };
    }
    return { text: latex.slice(i, i + 1), end: i + 1 };
  };
  while (i < latex.length) {
    const ch = latex[i]!;
    if (ch === " " || ch === "{" || ch === "}") {
      i++;
    } else if (ch === "^" || ch === "_") {
      i++;
      const arg = next();
      w += mathWidthEm(arg.text) * 0.7;
      i = arg.end;
    } else if (ch === "\\") {
      const m = /^\\([a-zA-Z]+)/.exec(latex.slice(i));
      const name = m ? m[1]! : (latex[i + 1] ?? "");
      i += m ? m[0].length : 2;
      if (name === "frac" || name === "dfrac" || name === "tfrac") {
        const top = next();
        i = top.end;
        const bottom = next();
        i = bottom.end;
        w += Math.max(mathWidthEm(top.text), mathWidthEm(bottom.text)) * 0.8 + 0.2;
      } else if (name === "sqrt") {
        while (latex[i] === " ") i++;
        // An optional index [n] is skipped; the radicand is what is under the sign.
        if (latex[i] === "[") i = latex.indexOf("]", i) + 1 || latex.length;
        const arg = next();
        i = arg.end;
        w += mathWidthEm(arg.text) + 0.7;
      } else if (name === "left" || name === "right" || name === "mathrm" || name === "operatorname") {
        // Spacing and wrappers add no width of their own; a delimiter after \left or \right does.
        if (name === "left" || name === "right") w += 0.35;
        if (latex[i] === "." || latex[i] === "(" || latex[i] === ")" || latex[i] === "|") i++;
      } else {
        w += WORDS_PER_COMMAND[name] ?? 0.6;
      }
    } else if (/[0-9.,]/.test(ch)) {
      w += 0.5;
      i++;
    } else if (/[+\-=<>*/\u2212\u00d7\u00f7]/.test(ch)) {
      w += 0.7;
      i++;
    } else if (/[()[\]|]/.test(ch)) {
      w += 0.35;
      i++;
    } else {
      w += 0.55;
      i++;
    }
  }
  return w;
}

/** About how wide a box's content is, in text sizes. */
export function cellWidthEm(cell: Pick<GridCell, "kind" | "content">): number {
  if (cell.kind === "math") return mathWidthEm(cell.content);
  // Signs and words: about half an em a character (a sign is one).
  return Array.from(cell.content).length * 0.5;
}

/** How many boxes wide a box's content needs at this text size: 1 unless it doesn't fit (a term widens to two boxes). */
export function spanFor(cell: Pick<GridCell, "kind" | "content">, box: Size): number {
  const font = fontSizeOf(box);
  const needed = cellWidthEm(cell) * font + 2 * PAD * font;
  return Math.max(1, Math.min(GRID_MATH_MAX_SPAN, Math.ceil(needed / box.width - 1e-9)));
}

/** Where one cell is, relative to its block's position, and its row and place in it. */
export interface CellPlace extends BoxRect {
  readonly row: number;
  readonly index: number;
  readonly id: string;
}

export interface GridLayout {
  /** The width of the widest row, and the height of all of them. At least one box. */
  readonly width: number;
  readonly height: number;
  readonly rows: readonly { readonly y: number; readonly height: number; readonly cells: readonly CellPlace[] }[];
}

/** Every row and box of a block where it is, relative to its position. */
export function layoutOf(obj: Pick<GridMath, "box" | "gridRows">): GridLayout {
  const { box } = obj;
  let y = 0;
  let widest = 1;
  const rows = obj.gridRows.map((row, r) => {
    const height = rowUnits(row) * box.height;
    let x = 0;
    const cells = row.cells.map((cell, index): CellPlace => {
      const place = { row: r, index, id: cell.id, x, y, width: cell.span * box.width, height };
      x += cell.span * box.width;
      return place;
    });
    widest = Math.max(
      widest,
      row.cells.reduce((n, c) => n + c.span, 0),
    );
    const out = { y, height, cells };
    y += height;
    return out;
  });
  return { width: widest * box.width, height: Math.max(y, box.height), rows };
}

/** A block's size on the board. */
export function gridMathSize(obj: Pick<GridMath, "box" | "gridRows">): Size {
  const { width, height } = layoutOf(obj);
  return { width, height };
}

/** A block's rectangle on the board. */
export function gridMathRect(obj: GridMath): BoxRect {
  return { x: obj.position.x, y: obj.position.y, ...gridMathSize(obj) };
}

/** The nearest corner of the box grid to a point (a block's position is always one). */
export function snapToBoxGrid(box: Size, p: Point): Point {
  const x = Math.round(p.x / box.width) * box.width;
  const y = Math.round(p.y / box.height) * box.height;
  return { x: x === 0 ? 0 : x, y: y === 0 ? 0 : y };
}

/** The box of the box grid that holds a point: its column and row, counted from the board's origin. */
export function boxAt(box: Size, p: Point): { col: number; row: number } {
  return { col: Math.floor(p.x / box.width), row: Math.floor(p.y / box.height) };
}

/** The top-left corner of a box of the box grid. */
export function boxCorner(box: Size, col: number, row: number): Point {
  return { x: col * box.width, y: row * box.height };
}

export function rectsOverlap(a: BoxRect, b: BoxRect): boolean {
  return (
    a.x < b.x + b.width - 1e-6 &&
    b.x < a.x + a.width - 1e-6 &&
    a.y < b.y + b.height - 1e-6 &&
    b.y < a.y + a.height - 1e-6
  );
}

/** Every block of the document except these, as rectangles (what a moved or new block has to stay clear of). */
export function otherBlocks(
  doc: Pick<WorkspaceDocument, "objects" | "order">,
  except: ReadonlySet<ObjectId>,
): BoxRect[] {
  const out: BoxRect[] = [];
  for (const id of doc.order) {
    const o = objectOf(doc, id);
    if (o?.type === "gridMath" && !except.has(id)) out.push(gridMathRect(o));
  }
  return out;
}

/**
 * The nearest place to `at` (a corner of the box grid) where a block of this size touches no other block: `at` itself
 * if that is clear, otherwise the nearest free corner (searching outward a box at a time, left, right, up and down
 * before diagonals). Blocks never overlap (decision 6).
 */
export function clearPosition(size: Size, box: Size, at: Point, others: readonly BoxRect[]): Point {
  const clear = (p: Point) => !others.some((o) => rectsOverlap({ ...p, ...size }, o));
  if (clear(at)) return at;
  for (let ring = 1; ring <= 200; ring++) {
    let best: Point | null = null;
    let bestDistance = Infinity;
    for (let dc = -ring; dc <= ring; dc++) {
      for (let dr = -ring; dr <= ring; dr++) {
        if (Math.max(Math.abs(dc), Math.abs(dr)) !== ring) continue;
        const p = { x: at.x + dc * box.width, y: at.y + dr * box.height };
        if (!clear(p)) continue;
        // Straight steps first, then the shortest way.
        const distance = Math.abs(dc) + Math.abs(dr) + (dc && dr ? 0.5 : 0);
        if (distance < bestDistance) {
          best = p;
          bestDistance = distance;
        }
      }
    }
    if (best) return best;
  }
  return at;
}

/**
 * Where a block lands when something asks for it at `want`: on a corner of its own box grid, clear of every block that
 * is not moving with it. Every way a block is moved (the pointer, the keys, typed coordinates, voice) ends here.
 */
export function settledPosition(
  doc: Pick<WorkspaceDocument, "objects" | "order">,
  block: GridMath,
  want: Point,
  moving: ReadonlySet<ObjectId>,
): Point {
  return clearPosition(gridMathSize(block), block.box, snapToBoxGrid(block.box, want), otherBlocks(doc, moving));
}

/** Whether this block, as it would be, touches another block (so growing into one can be refused). */
export function touchesOthers(doc: Pick<WorkspaceDocument, "objects" | "order">, block: GridMath): boolean {
  const mine = gridMathRect(block);
  return otherBlocks(doc, new Set([block.id])).some((o) => rectsOverlap(mine, o));
}

/** Where a point (relative to the block) is: a cell, or the end of a row (an empty box after its last cell), or neither. */
export type CellHit = { row: number; index: number; end: false } | { row: number; index: number; end: true };

/**
 * The cell at a point relative to its block's position. A point in a row beyond its last cell but inside the block
 * is that row's end (a new box to type in); a point outside the block is null.
 */
export function cellAtPoint(obj: Pick<GridMath, "box" | "gridRows">, p: Point): CellHit | null {
  const layout = layoutOf(obj);
  if (p.x < 0 || p.y < 0 || p.x >= layout.width || p.y >= layout.height) return null;
  for (let r = 0; r < layout.rows.length; r++) {
    const row = layout.rows[r]!;
    if (p.y < row.y || p.y >= row.y + row.height) continue;
    for (const cell of row.cells)
      if (p.x >= cell.x && p.x < cell.x + cell.width) return { row: r, index: cell.index, end: false };
    return { row: r, index: row.cells.length, end: true };
  }
  return null;
}

/* ------------------------------ making and changing blocks ------------------------------ */

let counter = 0;
const cellId = () => `${newId()}${(counter++ % 36).toString(36)}`;

export function newCell(kind: GridCellKind = "math", content = "", span = 1): GridCell {
  return { id: cellId(), kind, content, span };
}

export function newRow(
  cells: readonly GridCell[] = [newCell()],
  before: string | null = null,
  after: string | null = null,
): GridRow {
  return { id: newId(), key: generateKeyBetween(before, after), cells };
}

/** Rows for these lists of boxes, each with its own key, in order. */
export function newRows(lists: readonly (readonly GridCell[])[]): GridRow[] {
  const keys = generateNKeysBetween(null, null, lists.length);
  return lists.map((cells, i) => ({ id: newId(), key: keys[i]!, cells }));
}

/** A new block: its first box, empty, at a corner of the box grid. */
export function createGridMath(init: {
  position: Point;
  fontSize?: number;
  box?: Size;
  rows?: readonly GridRow[];
  id?: string;
  label?: string;
  stroke?: string;
}): GridMath {
  const box = init.box ?? boxFor(init.fontSize ?? DEFAULT_GRID_MATH_FONT_SIZE);
  return {
    id: init.id ?? newId(),
    type: "gridMath",
    position: snapToBoxGrid(box, init.position),
    rotation: 0,
    label: init.label ?? "",
    style: { stroke: init.stroke ?? "#1e1e1e", fill: null, strokeWidth: 2 },
    box,
    gridRows: init.rows ?? [newRow()],
  };
}

/** Row keys for `count` rows in order (what a block read from a file with no keys gets). */
export function rowKeys(count: number): string[] {
  return generateNKeysBetween(null, null, count);
}

const replaceRow = (obj: GridMath, r: number, row: GridRow): GridMath => ({
  ...obj,
  gridRows: obj.gridRows.map((x, i) => (i === r ? row : x)),
});

/** The cell at this place, if there is one. */
export function cellOf(obj: GridMath, row: number, index: number): GridCell | undefined {
  return obj.gridRows[row]?.cells[index];
}

/**
 * The block with this box's kind, content or span changed. A change of content or kind refits the span to what is
 * in it (a term too wide for a box widens to two, and goes back to one when it is short again).
 */
export function withCell(obj: GridMath, row: number, index: number, patch: Partial<Omit<GridCell, "id">>): GridMath {
  const r = obj.gridRows[row];
  const cell = r?.cells[index];
  if (!r || !cell) return obj;
  let next: GridCell = { ...cell, ...patch };
  if ("content" in patch || "kind" in patch) next = { ...next, span: spanFor(next, obj.box) };
  if (next.kind === cell.kind && next.content === cell.content && next.span === cell.span) return obj;
  return replaceRow(obj, row, { ...r, cells: r.cells.map((c, i) => (i === index ? next : c)) });
}

/**
 * Writes this into the box at (row, index): the existing box's content changes, or, for a place one past the row's end
 * (a box not written yet), a new box is added there. Nothing is added for empty content.
 */
export function withContent(obj: GridMath, row: number, index: number, kind: GridCellKind, content: string): GridMath {
  const r = obj.gridRows[row];
  if (!r) return obj;
  if (r.cells[index]) return withCell(obj, row, index, { kind, content });
  if (!content) return obj;
  const cell = newCell(kind, content);
  return withCellInserted(obj, row, r.cells.length, { ...cell, span: spanFor(cell, obj.box) });
}

/** A new box at this place in the row (the rest shift right), refused past the least a row may hold. */
export function withCellInserted(obj: GridMath, row: number, index: number, cell: GridCell = newCell()): GridMath {
  const r = obj.gridRows[row];
  if (!r || r.cells.length >= GRID_MATH_MAX_CELLS) return obj;
  const at = Math.max(0, Math.min(index, r.cells.length));
  return replaceRow(obj, row, { ...r, cells: [...r.cells.slice(0, at), cell, ...r.cells.slice(at)] });
}

/** The box taken away; the rest of the row shifts left (decision 9). A row left with no boxes keeps one empty box. */
export function withCellRemoved(obj: GridMath, row: number, index: number): GridMath {
  const r = obj.gridRows[row];
  if (!r || !r.cells[index]) return obj;
  const cells = r.cells.filter((_, i) => i !== index);
  return replaceRow(obj, row, { ...r, cells: cells.length ? cells : [newCell()] });
}

/** A new row after row `row` (or at the top for -1), with the given cells. Refused at the most rows. */
export function withRowInserted(obj: GridMath, after: number, cells: readonly GridCell[] = [newCell()]): GridMath {
  if (obj.gridRows.length >= GRID_MATH_MAX_ROWS) return obj;
  const below = obj.gridRows[after]?.key ?? null;
  const above = obj.gridRows[after + 1]?.key ?? null;
  const row = newRow(cells, below, above);
  return { ...obj, gridRows: [...obj.gridRows.slice(0, after + 1), row, ...obj.gridRows.slice(after + 1)] };
}

/** The row taken away; null when it was the only row (the block goes). */
export function withRowRemoved(obj: GridMath, row: number): GridMath | null {
  if (!obj.gridRows[row]) return obj;
  if (obj.gridRows.length === 1) return null;
  return { ...obj, gridRows: obj.gridRows.filter((_, i) => i !== row) };
}

/**
 * A block with its trailing empty boxes and rows taken off (what stays when writing finishes); null when nothing is
 * written. An empty row between two written rows stays, as a gap the student left.
 */
export function tidied(obj: GridMath): GridMath | null {
  let last = obj.gridRows.length - 1;
  while (last >= 0 && !obj.gridRows[last]!.cells.some((c) => c.content.trim())) last--;
  if (last < 0) return null;
  const kept = obj.gridRows.slice(0, last + 1).map((row) => {
    let end = row.cells.length;
    while (end > 0 && !row.cells[end - 1]!.content.trim()) end--;
    if (end === row.cells.length) return row;
    return { ...row, cells: end > 0 ? row.cells.slice(0, end) : [newCell()] };
  });
  const same = kept.length === obj.gridRows.length && kept.every((r, i) => r === obj.gridRows[i]);
  return same ? obj : { ...obj, gridRows: kept };
}

/* ------------------------------ moving between boxes ------------------------------ */

export interface CellRef {
  readonly row: number;
  readonly index: number;
}

/** Where the box at `at` is, relative to its block: a box not written yet (one past its row's end) is the next one. */
export function boxPlace(
  block: Pick<GridMath, "box" | "gridRows">,
  at: CellRef,
): { x: number; y: number; width: number; height: number } {
  const layout = layoutOf(block);
  const row = layout.rows[Math.min(at.row, layout.rows.length - 1)]!;
  const cell = row.cells[at.index];
  if (cell) return { x: cell.x, y: row.y, width: cell.width, height: row.height };
  const end = row.cells.reduce((n, c) => n + c.width, 0);
  return { x: end, y: row.y, width: block.box.width, height: row.height };
}

/** The box after this one in reading order (on to the next row's first box); the same at the very end. */
export function nextCell(obj: Pick<GridMath, "gridRows">, at: CellRef): CellRef {
  const row = obj.gridRows[at.row];
  if (row && at.index + 1 < row.cells.length) return { row: at.row, index: at.index + 1 };
  if (at.row + 1 < obj.gridRows.length) return { row: at.row + 1, index: 0 };
  return at;
}

/** The box before this one, back to the last box of the row above; the same at the very start. */
export function previousCell(obj: Pick<GridMath, "gridRows">, at: CellRef): CellRef {
  if (at.index > 0) return { row: at.row, index: at.index - 1 };
  if (at.row > 0) return { row: at.row - 1, index: Math.max(0, obj.gridRows[at.row - 1]!.cells.length - 1) };
  return at;
}

/** The box above or below, in the same column (by the box it covers), or this one at the edge. */
export function verticalCell(obj: Pick<GridMath, "box" | "gridRows">, at: CellRef, delta: -1 | 1): CellRef {
  const layout = layoutOf(obj);
  const here = layout.rows[at.row]?.cells[at.index];
  const target = layout.rows[at.row + delta];
  if (!here || !target) return at;
  const x = here.x + 1;
  const hit = target.cells.find((c) => x >= c.x && x < c.x + c.width);
  return { row: at.row + delta, index: hit ? hit.index : Math.max(0, target.cells.length - 1) };
}

/* ------------------------------ reading ------------------------------ */

const SIGN_WORDS: Record<string, string> = {
  "+": "plus",
  "\u2212": "minus",
  "=": "equals",
  "\u00d7": "times",
  "\u00f7": "divided by",
  "<": "is less than",
  ">": "is greater than",
  "\u2264": "is less than or equal to",
  "\u2265": "is greater than or equal to",
  "\u2260": "is not equal to",
};

/** A sign as it is said. */
export function signWords(sign: string): string {
  return SIGN_WORDS[sign] ?? sign;
}

/** Whether a (possibly typed) character is one of the signs that has a box of its own, as its stored character. */
export function signFor(ch: string): string | null {
  if (ch === "-") return "\u2212";
  if (ch === "*") return "\u00d7";
  return Object.hasOwn(SIGN_WORDS, ch) ? ch : null;
}

export type { DocObject };
