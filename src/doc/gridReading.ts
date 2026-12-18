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

/** "Grid math, 2 rows. Row 1: 2 x, plus, 3, equals, 7. Row 2: …", or "Grid math, empty". */
export function describeGridMath(obj: Pick<GridMath, "gridRows">): string {
  const rows = obj.gridRows.map((row, i) => ({ number: i + 1, text: rowSpeech(row) })).filter((r) => r.text);
  if (!rows.length) return "Grid math, empty";
  const count = rows.length === 1 ? "1 row" : `${rows.length} rows`;
  return `Grid math, ${count}. ${rows.map((r) => `Row ${r.number}: ${r.text}`).join(". ")}`;
}
