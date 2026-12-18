import {
  cellOf,
  newCell,
  spanFor,
  withCell,
  withCellInserted,
  withCellRemoved,
  withRowInserted,
  signFor,
  type CellRef,
} from "./gridMath";
import type { GridCell, GridMath } from "./types";

/**
 * The rules of typing into a block's boxes (Track P, decisions 7, 8, 9, 11): what one box's writing becomes, as a pure
 * function of the field's text, so the rules are tested without a browser. A sign closes the term and goes in a box of
 * its own, and the next box is ready for the next term; a sign inside a fraction, a bracket or a root stays where it is.
 */

type Piece = { kind: "math" | "sign"; content: string };

const SIGN_COMMANDS: Record<string, string> = {
  "\\times": "\u00d7",
  "\\cdot": "\u00d7",
  "\\div": "\u00f7",
  "\\le": "\u2264",
  "\\leq": "\u2264",
  "\\ge": "\u2265",
  "\\geq": "\u2265",
  "\\ne": "\u2260",
  "\\neq": "\u2260",
  "\\lt": "<",
  "\\gt": ">",
};

/** The words inside a `\text{…}` box, or null when the writing is not just one. */
export function textOf(latex: string): string | null {
  const m = /^\\text\{([^{}]*)\}$/.exec(latex.trim());
  return m ? m[1]! : null;
}

/** An exponent left open with a sign as its last character (`x^{2+}`) is closed first, so the sign ends the term. */
function closeExponent(latex: string): string {
  const m = /^(.*[\^_])\{([^{}]*)([+\-\u2212=<>*\u00d7\u00f7])\}$/.exec(latex);
  if (!m) return latex;
  const inside = m[2]!;
  return `${inside ? `${m[1]}{${inside}}` : m[1]!.slice(0, -1)}${m[3]}`;
}

/**
 * The writing cut into terms and signs. `negative`: a leading minus belongs to the term (after a sign, or at the start
 * of a row); otherwise it is a sign of its own.
 */
export function splitTerms(latex: string, negative: boolean): Piece[] {
  const text = closeExponent(latex);
  const pieces: Piece[] = [];
  let term = "";
  let depth = 0;
  const flush = () => {
    const t = term.trim();
    if (t) pieces.push({ kind: "math", content: t });
    term = "";
  };
  const sign = (s: string) => {
    // A minus with nothing before it, where a number may be negative, starts the term.
    if (
      (s === "\u2212" || s === "-") &&
      !term.trim() &&
      (pieces.length ? pieces[pieces.length - 1]!.kind === "sign" : negative)
    ) {
      term += "-";
      return;
    }
    flush();
    pieces.push({ kind: "sign", content: signFor(s) ?? s });
  };
  for (let i = 0; i < text.length;) {
    const ch = text[i]!;
    if (ch === "\\") {
      const m = /^\\([a-zA-Z]+|.)/.exec(text.slice(i))!;
      if (depth === 0 && Object.hasOwn(SIGN_COMMANDS, m[0])) sign(SIGN_COMMANDS[m[0]]!);
      else term += m[0];
      i += m[0].length;
      continue;
    }
    if (ch === "{" || ch === "(" || ch === "[") depth++;
    else if (ch === "}" || ch === ")" || ch === "]") depth = Math.max(0, depth - 1);
    else if (depth === 0 && /[+\-\u2212=<>*\u00d7\u00f7\u2264\u2265\u2260]/.test(ch)) {
      sign(ch);
      i++;
      continue;
    }
    term += ch;
    i++;
  }
  flush();
  return pieces;
}

export interface TypeResult {
  block: GridMath;
  /** The box the writing goes on in: another one when a sign was typed. */
  at: CellRef;
  /** Joins one box's typing in one undo step; null when nothing changed. */
  key: string | null;
}

const asCell = (obj: GridMath, p: Piece): GridCell => {
  const cell = newCell(p.kind, p.content);
  return { ...cell, span: spanFor(cell, obj.box) };
};

/**
 * What the field's text means for the box at `at`: the box takes the first term or sign, each one after it gets a box of
 * its own (the rest of the row shifts right), and a sign leaves the next box ready for the next term.
 */
export function typeInto(obj: GridMath, at: CellRef, value: string): TypeResult {
  const same: TypeResult = { block: obj, at, key: null };
  const row = obj.gridRows[at.row];
  if (!row) return same;
  const here = cellOf(obj, at.row, at.index);
  const words = textOf(value);
  if (words !== null) {
    const next = here
      ? withCell(obj, at.row, at.index, { kind: "text", content: words })
      : words
        ? withCellInserted(obj, at.row, row.cells.length, { ...newCell("text", words), span: 1 })
        : obj;
    return next === obj ? same : { block: refit(next, at), at, key: `${here?.id ?? "new"}` };
  }
  const before = at.index > 0 ? row.cells[at.index - 1] : undefined;
  const pieces = splitTerms(value, !before || before.kind === "sign");
  if (pieces.length === 0) {
    // Nothing left in the box (a sign or word deleted, or a term rubbed out).
    if (!here || (here.kind === "math" && !here.content)) return same;
    return { block: withCell(obj, at.row, at.index, { kind: "math", content: "" }), at, key: here.id };
  }
  const [first, ...rest] = pieces as [Piece, ...Piece[]];
  // The box as it already is (a sign shown in its own box and left again): no change, and no new box after it.
  if (here && rest.length === 0 && first.kind === here.kind && first.content === here.content) return same;
  let next = obj;
  if (here) next = withCell(next, at.row, at.index, { kind: first.kind, content: first.content });
  else next = withCellInserted(next, at.row, row.cells.length, asCell(obj, first));
  const placed = at.index;
  let index = placed;
  let key = here?.id ?? `new${at.index}`;
  for (const p of rest) {
    const before = next.gridRows[at.row]!.cells.length;
    next = withCellInserted(next, at.row, ++index, asCell(obj, p));
    if (next.gridRows[at.row]!.cells.length === before) {
      index--;
      break;
    }
    key = next.gridRows[at.row]!.cells[index]!.id;
  }
  // After a sign the next box is for the next term: the one already there if it is empty, else a fresh one.
  const last = next.gridRows[at.row]!.cells[index]!;
  if (last.kind === "sign") {
    const following = next.gridRows[at.row]!.cells[index + 1];
    if (following && !following.content) index++;
    else if (following) {
      const grown = withCellInserted(next, at.row, index + 1, newCell());
      if (grown !== next) {
        next = grown;
        index++;
      }
    } else index++; // one past the end: the box not written yet
  }
  if (next === obj) return same;
  return { block: next, at: { row: at.row, index }, key };
}

const refit = (obj: GridMath, at: CellRef): GridMath => {
  const c = cellOf(obj, at.row, at.index);
  return c ? withCell(obj, at.row, at.index, { span: spanFor(c, obj.box) }) : obj;
};

/**
 * Backspace in an empty box (decision 8): the box goes, the rest of the row shifts left (decision 9), and the writing
 * goes back one box (to the end of the row above from a row's first box, taking the row with it when it was empty).
 */
export function backspaceEmpty(obj: GridMath, at: CellRef): { block: GridMath; at: CellRef } | null {
  const row = obj.gridRows[at.row];
  if (!row) return null;
  const virtual = at.index >= row.cells.length;
  if (at.index > 0) {
    const block = virtual ? obj : withCellRemoved(obj, at.row, at.index);
    return { block, at: { row: at.row, index: at.index - 1 } };
  }
  if (at.row === 0) return null;
  const above = obj.gridRows[at.row - 1]!;
  const alone = row.cells.length <= 1;
  const block = alone ? { ...obj, gridRows: obj.gridRows.filter((_, i) => i !== at.row) } : obj;
  return { block, at: { row: at.row - 1, index: Math.max(0, above.cells.length - 1) } };
}

/** Delete in an empty box: the box goes and the next one takes its place. */
export function deleteEmpty(obj: GridMath, at: CellRef): GridMath | null {
  const row = obj.gridRows[at.row];
  if (!row || at.index >= row.cells.length - 1) return null;
  return withCellRemoved(obj, at.row, at.index);
}

/**
 * Enter (decision 7): a new row under this one, starting under the first box of the row above. On a last row with
 * nothing written in it, Enter is "done" (null).
 */
export function enterRow(obj: GridMath, at: CellRef): { block: GridMath; at: CellRef; key: string } | null {
  const row = obj.gridRows[at.row];
  if (!row) return null;
  const blank = row.cells.every((c) => !c.content.trim());
  if (blank && at.row === obj.gridRows.length - 1) return null;
  const block = withRowInserted(obj, at.row);
  if (block === obj) return null;
  return { block, at: { row: at.row + 1, index: 0 }, key: `row${block.gridRows[at.row + 1]!.id}` };
}
