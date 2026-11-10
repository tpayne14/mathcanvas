import type { WorkspaceDocument } from "../doc/types";
import { DocumentFormatError, validateDocument } from "../doc/validate";

export const FILE_FORMAT = "mathcanvas";
export const FILE_EXTENSION = ".mathcanvas.json";

export interface MathCanvasFile {
  readonly format: typeof FILE_FORMAT;
  readonly schemaVersion: 1;
  readonly exportedAt: string;
  readonly document: WorkspaceDocument;
}

export function serializeDocument(doc: WorkspaceDocument, now = new Date()): string {
  const file: MathCanvasFile = { format: FILE_FORMAT, schemaVersion: 1, exportedAt: now.toISOString(), document: doc };
  return JSON.stringify(file, null, 2);
}

/** Parses an exported file. Throws DocumentFormatError with a message a student can act on. */
export function parseDocumentFile(text: string): WorkspaceDocument {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new DocumentFormatError("This file isn't a MathCanvas file (it isn't valid JSON).");
  }
  if (typeof data !== "object" || data === null || (data as { format?: unknown }).format !== FILE_FORMAT) {
    throw new DocumentFormatError("This file isn't a MathCanvas file.");
  }
  return validateDocument((data as { document?: unknown }).document);
}

export function exportFileName(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
  return `mathcanvas-${stamp}${FILE_EXTENSION}`;
}

/** Saves the document as a file through the browser's normal download. */
export function downloadDocument(doc: WorkspaceDocument): string {
  const name = exportFileName();
  const blob = new Blob([serializeDocument(doc)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.style.display = "none";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return name;
}
