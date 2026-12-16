import type { Page } from "../doc/types";
import { pageName, type ObjectId } from "../doc/types";

/**
 * Print and save as PDF (roadmap 2.14, Track E step E2). The board is already SVG, so each page is one picture of
 * itself (`pagePicture` on the canvas), put one to a printed page in a print-only view; the browser's own print
 * dialog prints it or saves it as a PDF, so no PDF-writing library is added. Nothing leaves the device.
 */

export type PrintScope = "all" | "this";

/** The page ids to print, in order: every page, or the one being looked at. */
export function pagesToPrint(pages: readonly Page[], current: ObjectId, scope: PrintScope): ObjectId[] {
  if (scope === "all") return pages.map((p) => p.id);
  return pages.some((p) => p.id === current) ? [current] : [];
}

/** How big a page's picture is on paper, as a share of the printable area: it fits both ways and is never enlarged. */
export function printFit(
  width: number,
  height: number,
  area: { width: number; height: number },
): { width: number; height: number } {
  const scale = Math.min(1, area.width / Math.max(1, width), area.height / Math.max(1, height));
  return { width: Math.round(width * scale * 100) / 100, height: Math.round(height * scale * 100) / 100 };
}

/** One page, ready to print: its name for the footer, and its picture as SVG code. */
export interface PrintedPage {
  readonly name: string;
  readonly svg: string | null;
  readonly width: number;
  readonly height: number;
}

/** What a printed page's footer says: "Warm-up, page 2 of 3". */
export function footerText(name: string, index: number, total: number): string {
  return `${name}, page ${index + 1} of ${total}`;
}

export const PRINT_ROOT_ID = "print-root";

/** The line at the top of each page of a worksheet, for a student to write on. */
export const NAME_LINE = "Name ____________________   Date ______________";

/** True while pages are being drawn for the print view, so the app doesn't announce each page it passes through. */
let preparing = false;
export const isPreparingPrint = () => preparing;

/** What printing needs from the board: kept small so it can be tested without a canvas. */
export interface PrintHost {
  pages(): readonly Page[];
  current(): ObjectId;
  /** Goes to a page and resolves once it is drawn. */
  show(id: ObjectId): Promise<void>;
  picture(worksheet: boolean): Promise<{ svg: string; width: number; height: number } | null>;
  say(message: string): void;
  /** Opens the browser's print dialog. */
  print(): void;
}

/** Makes the print-only view, replacing one that is there, and returns it. */
export function buildPrintRoot(pages: readonly PrintedPage[], options: { worksheet?: boolean } = {}): HTMLElement {
  document.getElementById(PRINT_ROOT_ID)?.remove();
  const root = document.createElement("div");
  root.id = PRINT_ROOT_ID;
  root.setAttribute("data-testid", "print-root");
  pages.forEach((page, i) => {
    const section = document.createElement("section");
    section.className = "print-page";
    if (options.worksheet) {
      const line = document.createElement("p");
      line.className = "print-name-line";
      line.textContent = NAME_LINE;
      section.append(line);
    }
    if (page.svg) {
      const img = document.createElement("img");
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(page.svg)}`;
      img.alt = `${page.name}: a picture of the page`;
      const fit = printFit(page.width, page.height, { width: 700, height: 940 });
      img.style.width = `${fit.width}px`;
      img.style.height = `${fit.height}px`;
      img.style.maxWidth = "100%";
      section.append(img);
    } else {
      const empty = document.createElement("p");
      empty.textContent = "Nothing on this page.";
      section.append(empty);
    }
    const footer = document.createElement("p");
    footer.className = "print-footer";
    footer.textContent = footerText(page.name, i, pages.length);
    section.append(footer);
    root.append(section);
  });
  document.body.append(root);
  return root;
}

/**
 * Resolves once every picture in the print view is loaded and decoded. A page's picture is a data: URL set on an
 * `<img>` just now, which the browser loads after this task: a print dialog opened straight away took its snapshot
 * of the pages before the pictures were in, so they printed empty (owner list item 51). Never waits longer than
 * `limit` ms for a picture that can't be read, so printing still opens.
 */
export async function picturesReady(root: ParentNode, limit = 10_000): Promise<void> {
  const images = [...root.querySelectorAll("img")];
  const loaded = Promise.all(
    images.map((img) => {
      if (img.complete && img.naturalWidth > 0) return Promise.resolve();
      // Every browser has decode(); one without it (a test DOM) has nothing to wait for.
      return typeof img.decode === "function" ? img.decode().catch(() => {}) : Promise.resolve();
    }),
  );
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, limit);
  });
  await Promise.race([loaded, late]);
  clearTimeout(timer);
}

/** Takes the print-only view away. */
export function clearPrintRoot(): void {
  document.getElementById(PRINT_ROOT_ID)?.remove();
}

/**
 * Draws each page to print by going to it and taking its picture, goes back to where the person was, builds the print
 * view and opens the print dialog. Says what it does ("Preparing 3 pages to print"). False if there is nothing to print.
 */
export async function printBoard(
  host: PrintHost,
  scope: PrintScope,
  options: { worksheet?: boolean } = {},
): Promise<boolean> {
  const worksheet = options.worksheet === true;
  const pages = host.pages();
  const ids = pagesToPrint(pages, host.current(), scope);
  if (ids.length === 0) return false;
  const here = host.current();
  const what = worksheet ? "worksheet" : "page";
  host.say(ids.length === 1 ? `Preparing the ${what} to print` : `Preparing ${ids.length} ${what}s to print`);
  const printed: PrintedPage[] = [];
  preparing = true;
  try {
    for (const id of ids) {
      if (host.current() !== id) await host.show(id);
      const picture = await host.picture(worksheet);
      printed.push({
        name: pageName({ pages }, id),
        svg: picture?.svg ?? null,
        width: picture?.width ?? 0,
        height: picture?.height ?? 0,
      });
    }
    if (host.current() !== here) await host.show(here);
  } finally {
    preparing = false;
  }
  const root = buildPrintRoot(printed, { worksheet });
  await picturesReady(root);
  window.addEventListener("afterprint", clearPrintRoot, { once: true });
  host.print();
  return true;
}
