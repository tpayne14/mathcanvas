/**
 * The grid as a spreadsheet file, made on the device: a row for each student, and for each thing given a column with
 * the mark and one saying whether it was late. Written like the class list (shared/roster.ts).
 */
import { csvCell } from "../../../../shared/roster";
import { shownMark, type Cell, type Grid } from "./grid";

/** Blank where it wasn't given to them; points where there are points; else whether it is done. */
function markCell(cell: Cell | null): string {
  if (!cell) return "";
  const mark = shownMark(cell);
  if (mark?.kind === "points") return String(mark.points);
  return mark?.kind === "done" ? "Done" : "Not yet";
}

export function gridCsv({ columns, rows }: Grid): string {
  const header = ["Name", ...columns.flatMap((c) => [c.title, `${c.title} late`])];
  const lines = rows.map((row) => [
    row.name,
    ...row.cells.flatMap((cell) => [markCell(cell), cell?.flags.includes("late") ? "Late" : ""]),
  ]);
  return "\uFEFF" + [header, ...lines].map((line) => `${line.map(csvCell).join(",")}\r\n`).join("");
}
