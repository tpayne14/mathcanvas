import { createPicture } from "./factories";
import type { DocObject, Point } from "./types";

/**
 * A worksheet brought in from a file (roadmap 2.14, Track E step E1): a PDF becomes one page per sheet, a picture
 * becomes one page, each with the sheet on that page's locked background. Everything here is pure: the reading of
 * the file is in `src/ui/worksheet.ts`.
 */

/** The most sheets one PDF can bring in. */
export const WORKSHEET_MAX_SHEETS = 30;
/** The biggest file, in bytes. */
export const WORKSHEET_MAX_BYTES = 25 * 1024 * 1024;
/** The longest a sheet's text is kept as its description. */
export const WORKSHEET_ALT_MAX = 1500;

/** One sheet as read: a picture of it, its size in pixels, and the words on it (empty for a picture). */
export interface Sheet {
  readonly src: string;
  readonly width: number;
  readonly height: number;
  readonly text: string;
}

/** What a page made from sheet `n` is called ("Worksheet p. 3"). */
export function worksheetPageName(n: number): string {
  return `Worksheet p. ${n}`;
}

/** Why a file can't be brought in, or null if it can. `pages` is known only once a PDF is opened. */
export function worksheetRefusal(file: { name: string; type: string; size: number }, pages?: number): string | null {
  const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  const isPicture = file.type.startsWith("image/");
  if (!isPdf && !isPicture) return "That file isn't a PDF or a picture. Choose a PDF, PNG, JPEG, GIF or SVG.";
  if (file.size > WORKSHEET_MAX_BYTES)
    return `That file is too big: a worksheet can be up to ${WORKSHEET_MAX_BYTES / (1024 * 1024)} MB.`;
  if (pages !== undefined && pages > WORKSHEET_MAX_SHEETS)
    return `That PDF has ${pages} pages: a worksheet can have up to ${WORKSHEET_MAX_SHEETS}.`;
  return null;
}

/** A sheet's words as its description: spaces tidied, and cut at a word if it is long. Empty if there are none. */
export function sheetAlt(text: string): string {
  const tidy = text.replace(/\s+/g, " ").trim();
  if (tidy.length <= WORKSHEET_ALT_MAX) return tidy;
  const cut = tidy.slice(0, WORKSHEET_ALT_MAX);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), WORKSHEET_ALT_MAX / 2))} …`;
}

/** The largest a sheet is drawn on the board, in board units: a letter page's proportions at a readable scale. */
export const SHEET_BOARD_WIDTH = 816;

/** A sheet's box on the board: `SHEET_BOARD_WIDTH` wide at most, never stretched, in its own proportions. */
export function sheetSize(width: number, height: number): { width: number; height: number } {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  const scale = Math.min(1, SHEET_BOARD_WIDTH / w);
  return { width: Math.round(w * scale), height: Math.round(h * scale) };
}

/** The locked background picture for one sheet, its top-left at `at`, on page `page`. */
export function sheetPicture(sheet: Sheet, at: Point, page: string, label: string): DocObject {
  const alt = sheetAlt(sheet.text);
  return {
    ...createPicture({ position: at, src: sheet.src, size: sheetSize(sheet.width, sheet.height), alt, label }),
    onBackground: true,
    page,
  } as DocObject;
}
