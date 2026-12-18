import { speakLatex } from "../math/speech";
import { signWords } from "./gridMath";
import type { GridCell, GridMath, GridRow } from "./types";

/**
 * How grid math is read (Track P, decision 12): box by box, row by row. The words are the same ones the
 * description, the outline and reading aloud use, so a box is said the same wherever it is heard.
 */

/** What one box says: math as its spoken form, a sign as its word, words as they are; empty for an empty box. */
export function cellSpeech(cell: Pick<GridCell, "kind" | "content">): string {
  const content = cell.content.trim();
  if (!content) return "";
  if (cell.kind === "sign") return signWords(content);
  if (cell.kind === "text") return content;
  return speakLatex(content) || content;
}

/** One thing to say: a written box, where it is, and its words. */
export interface SpokenBox {
  readonly row: number;
  readonly index: number;
  readonly id: string;
  readonly text: string;
}

/** Every written box of a block in reading order (left to right, top row first), empty boxes left out. */
export function spokenBoxes(obj: Pick<GridMath, "gridRows">): SpokenBox[] {
  const out: SpokenBox[] = [];
  obj.gridRows.forEach((row, r) =>
    row.cells.forEach((cell, index) => {
      const text = cellSpeech(cell);
      if (text) out.push({ row: r, index, id: cell.id, text });
    }),
  );
  return out;
}

/** A row said in one go: "2 x, plus, 3, equals, 7". */
export function rowSpeech(row: Pick<GridRow, "cells">): string {
  return row.cells.map(cellSpeech).filter(Boolean).join(", ");
}

/** A box's place in the words said for its block, so the box being read can be found from the word being said. */
export interface SaidBox {
  readonly row: number;
  readonly index: number;
  readonly id: string;
  /** Where its words start and end in the block's description. */
  readonly start: number;
  readonly end: number;
}

/** The block's description and where each box's words are in it. */
export function describeGridMathBoxes(obj: Pick<GridMath, "gridRows">): { text: string; boxes: SaidBox[] } {
  const rows = obj.gridRows
    .map((row, i) => ({ i, said: spokenBoxes({ gridRows: [row] }) }))
    .filter((r) => r.said.length > 0);
  if (!rows.length) return { text: "Grid math, empty", boxes: [] };
  let text = `Grid math, ${rows.length === 1 ? "1 row" : `${rows.length} rows`}. `;
  const boxes: SaidBox[] = [];
  rows.forEach((r, n) => {
    text += `Row ${r.i + 1}: `;
    r.said.forEach((b, k) => {
      if (k) text += ", ";
      boxes.push({ row: r.i, index: b.index, id: b.id, start: text.length, end: text.length + b.text.length });
      text += b.text;
    });
    if (n < rows.length - 1) text += ". ";
  });
  return { text, boxes };
}

/** "Grid math, 2 rows. Row 1: 2 x, plus, 3, equals, 7. Row 2: …", or "Grid math, empty". */
export function describeGridMath(obj: Pick<GridMath, "gridRows">): string {
  return describeGridMathBoxes(obj).text;
}

/**
 * The box being read aloud (Track P, decision 12): the one whose words the word being said is in, or has just left, in the text being
 * read, which holds a block's description. Null when no block's words are in it or the voice is between boxes.
 */
export function boxBeingRead(
  blocks: readonly Pick<GridMath, "id" | "gridRows">[],
  reading: string,
  wordStart: number,
): { id: string; cellId: string } | null {
  for (const block of blocks) {
    const { text, boxes } = describeGridMathBoxes(block);
    const at = reading.indexOf(text);
    if (at < 0 || !boxes.length) continue;
    const rel = wordStart - at;
    if (rel < 0 || rel > text.length) return null;
    // Between two boxes (the voice is on a comma or "Row 2:") the box just read stays lit.
    const hit = boxes.filter((b) => b.start <= rel).pop();
    return hit ? { id: block.id, cellId: hit.id } : null;
  }
  return null;
}
