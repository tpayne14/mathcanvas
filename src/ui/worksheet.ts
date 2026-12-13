import { MAX_PICTURE_SIDE, readPicture } from "./pictures";
import { WORKSHEET_MAX_SHEETS, worksheetRefusal, type Sheet } from "../doc/worksheet";

/**
 * Reads a worksheet file (roadmap 2.14, Track E step E1): a picture as one sheet, a PDF as one sheet per page.
 * Everything happens in this browser: PDF.js (Mozilla, Apache-2.0) is bundled, its worker is a file of this site
 * (so the Content-Security-Policy's `script-src 'self'` and `worker-src 'self'` hold), nothing is uploaded and no
 * script is fetched from anywhere else.
 */

export interface WorksheetRead {
  readonly sheets: readonly Sheet[];
}

/** Said as each sheet is read ("Reading page 4 of 12"). */
export type WorksheetProgress = (done: number, total: number) => void;

/** A file as sheets, or an Error whose message says in plain words why not. */
export async function readWorksheet(file: File, progress?: WorksheetProgress): Promise<WorksheetRead> {
  const refusal = worksheetRefusal(file);
  if (refusal) throw new Error(refusal);
  if (file.type.startsWith("image/")) {
    const picture = await readPicture(file);
    return { sheets: [{ src: picture.src, width: picture.width, height: picture.height, text: "" }] };
  }
  return { sheets: await readPdf(file, progress) };
}

async function readPdf(file: File, progress?: WorksheetProgress): Promise<Sheet[]> {
  const pdfjs = await import("pdfjs-dist");
  // PDF.js's worker runs on this page, as part of this bundle, not as a Web Worker: the page's Trusted Types
  // (`require-trusted-types-for 'script'`) refuse a script URL for `new Worker`, and we don't loosen them. A worksheet
  // is at most 30 sheets, so the work is short; it is read one sheet at a time, so the page stays responsive.
  const globals = globalThis as unknown as { pdfjsWorker?: { WorkerMessageHandler: unknown } };
  if (!globals.pdfjsWorker) {
    const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs");
    globals.pdfjsWorker = { WorkerMessageHandler: worker.WorkerMessageHandler };
  }
  const data = new Uint8Array(await file.arrayBuffer());
  const task = pdfjs.getDocument({ data });
  let pdf;
  try {
    pdf = await task.promise;
  } catch {
    void task.destroy();
    throw new Error("That PDF couldn't be read. It may be damaged or locked with a password.");
  }
  try {
    const tooMany = worksheetRefusal(file, pdf.numPages);
    if (tooMany) throw new Error(tooMany);
    const sheets: Sheet[] = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      progress?.(n, pdf.numPages);
      const page = await pdf.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const scale = Math.min(2, MAX_PICTURE_SIDE / Math.max(base.width, base.height));
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      const context = canvas.getContext("2d");
      if (!context) throw new Error("This browser can't draw the PDF.");
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: context, canvas, viewport }).promise;
      const content = await page.getTextContent();
      const text = content.items.map((item) => ("str" in item ? item.str : "")).join(" ");
      sheets.push({ src: canvas.toDataURL("image/png"), width: canvas.width, height: canvas.height, text });
      page.cleanup();
    }
    return sheets;
  } finally {
    void task.destroy();
  }
}

/** How many sheets a PDF can have: shown in the picker's hint. */
export const MAX_SHEETS = WORKSHEET_MAX_SHEETS;

/** What the import needs from the board and from the announcer: so it can be tested without either. */
export interface WorksheetImportHost {
  addWorksheet(sheets: readonly Sheet[]): unknown[] | null;
  /** Says something to everyone, politely. */
  say(message: string): void;
}

/**
 * Reads a file and brings it in as pages, saying each step aloud ("Reading page 4 of 12", then what was made, or why
 * not). Never throws: a refusal or a failure is said in plain words.
 */
export async function importWorksheetFile(file: File, host: WorksheetImportHost): Promise<boolean> {
  try {
    host.say(`Reading ${file.name}`);
    const { sheets } = await readWorksheet(file, (done, total) => host.say(`Reading page ${done} of ${total}`));
    const added = host.addWorksheet(sheets);
    if (!added) {
      host.say("The worksheet couldn't be added: the board has as many pages as it can.");
      return false;
    }
    host.say(
      sheets.length === 1
        ? "Brought in the worksheet as a page. It is on the page's locked background"
        : `Brought in the worksheet as ${sheets.length} pages. Each sheet is on its page's locked background`,
    );
    return true;
  } catch (problem) {
    host.say(problem instanceof Error ? problem.message : "That worksheet couldn't be read.");
    return false;
  }
}
