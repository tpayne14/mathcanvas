/**
 * Converting between an equation and a row of grid boxes (Track P, step P5, roadmap 2.27, decision 14). Pure.
 *
 * - `equationToRows`: the equation's writing cut into terms and signs, one box each (a system gives a row to each
 *   of its equations). Words can't be put in term boxes, so an equation with words is refused, with the reason.
 * - `rowToLatex`: a row's boxes joined into one equation's writing. A box of words is refused, with the reason.
 *
 * Neither checks that the math is true or even sensible: grid math is a workspace, not a checker.
 */
import { rowsOf } from "../math/systemRows";
import { splitTerms } from "./gridTyping";
import { newCell, spanFor } from "./gridMath";
import type { GridCell, GridRow, Size } from "./types";

export type Converted<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly reason: string };

/** A sign's LaTeX, for the signs that are drawn differently from how they are written. */
const SIGN_LATEX: Record<string, string> = {
  "\u00d7": "\\times",
  "\u00f7": "\\div",
  "\u2212": "-",
  "\u2264": "\\le",
  "\u2265": "\\ge",
  "\u2260": "\\ne",
};

const hasWords = (latex: string) => /\\(?:text|mathrm|textbf|textit)\b/.test(latex);

const clean = (latex: string) => latex.replace(/\\placeholder\{[^{}]*\}/g, "").trim();

/** Each equation of this writing as a list of boxes (the first has the first term), or why it can't be. */
export function equationToRows(latex: string, box: Size): Converted<GridCell[][]> {
  const lines = rowsOf(latex).map(clean).filter(Boolean);
  if (lines.length === 0) return { ok: false, reason: "The equation is empty, so there is nothing to put in boxes." };
  if (lines.some(hasWords))
    return {
      ok: false,
      reason: "This equation has words in it. Boxes hold one term or sign each, so words stay as text.",
    };
  const rows = lines.map((line) =>
    splitTerms(line, true).map((piece) => {
      const cell = newCell(piece.kind, piece.content);
      return { ...cell, span: spanFor(cell, box) };
    }),
  );
  if (rows.some((r) => r.length === 0))
    return { ok: false, reason: "There is nothing in the equation to put in boxes." };
  return { ok: true, value: rows };
}

/** One row's boxes as an equation's writing, or why they can't be. An empty row is refused. */
export function rowToLatex(row: Pick<GridRow, "cells">): Converted<string> {
  const filled = row.cells.filter((c) => c.content.trim() !== "");
  if (filled.length === 0) return { ok: false, reason: "This row is empty, so there is no equation to make." };
  const word = filled.find((c) => c.kind === "text");
  if (word)
    return {
      ok: false,
      reason: `The box “${word.content}” holds words, and an equation can't have words in it. Take it out, or keep the row as boxes.`,
    };
  let out = "";
  for (const cell of filled) {
    const piece = cell.kind === "sign" ? (SIGN_LATEX[cell.content] ?? cell.content) : cell.content.trim();
    // A command ends at a space, so `\times` then `x` must not run together as `\timesx`.
    out += /\\[a-zA-Z]+$/.test(out) && /^[a-zA-Z]/.test(piece) ? ` ${piece}` : piece;
  }
  return { ok: true, value: out };
}

/** The equation a row of a block says (for the graph a row is wired to), or null when it has none. */
export function rowEquation(row: Pick<GridRow, "cells">): string | null {
  const made = rowToLatex(row);
  return made.ok ? made.value : null;
}

/** Every non-empty row of a block as an equation (with the row's place, from 0), or why one can't be (naming the row). */
export function rowsToLatex(rows: readonly Pick<GridRow, "cells">[]): Converted<{ row: number; latex: string }[]> {
  const out: { row: number; latex: string }[] = [];
  for (const [i, row] of rows.entries()) {
    if (row.cells.every((c) => c.content.trim() === "")) continue;
    const made = rowToLatex(row);
    if (!made.ok) return { ok: false, reason: rows.length > 1 ? `Row ${i + 1}: ${made.reason}` : made.reason };
    out.push({ row: i, latex: made.value });
  }
  return out.length
    ? { ok: true, value: out }
    : { ok: false, reason: "There is nothing written in the boxes, so there is no equation to make." };
}
