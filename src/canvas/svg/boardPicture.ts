import { solveLatex, systemLatex } from "../../doc/system";
import { questionSlot, type PrintLine } from "../../doc/questionSlot";
import { layoutText } from "./textLayout";
import { contentPicture, copyTextFonts, embeddedFonts, FontsUsed } from "./mathPicture";
import { hasInlineMath, splitInlineMath } from "../../doc/inlineMath";
import { DEFAULT_STYLE } from "../../doc/factories";
import { trustedMath } from "../../security/trustedTypes";
import { safeMarkup } from "../../ui/math/equationMarkup";
import type { DocObject, GridMath, QuestionBox, TextBlock } from "../../doc/types";
export { copiedObjects } from "../../doc/clipboard";
import { boundsOfObjects, LINE_HEIGHT, localBox, rotationCenter } from "./drawing";
import { BOX_LINE_COLOR, fontSizeOf, layoutOf } from "../../doc/gridMath";

/**
 * "Copy to clipboard as PNG" on MathCanvas's own board (the board-only part of 1.8, the owner's
 * decision of 28 November 2026). The board is already SVG, so a picture is mostly a copy of it: each object's
 * drawing as the board draws it, without its hit area, focus or handles. Equations and graphs are HTML on the
 * board (MathLayer), so they're drawn again off screen as pictures of themselves (contentPicture, as the
 * Excalidraw board's copy does) and placed at their boxes. The fonts the picture uses go inside it.
 */

/** The room around what's copied, in board units, as Excalidraw leaves it. */
export const PICTURE_PADDING = 10;
/** A copied picture's background: white, as Excalidraw copies a light board. */
const BACKGROUND = "#ffffff";

const num = (n: number) => String(Math.round(n * 100) / 100);

/** The picture's SVG code, and its size in board units. */
export interface BoardPicture {
  svg: string;
  width: number;
  height: number;
}

/**
 * The picture of `objects`, as they're drawn in `svg` (the board's own SVG). `parent` is where equations and
 * graphs are drawn off screen, inside the board so they're styled as they are there. Null for nothing.
 */
export async function boardPicture(
  objects: readonly DocObject[],
  svg: SVGSVGElement,
  parent: HTMLElement,
  /** For printing only: question boxes show their questions. A picture that is kept or shared never does. */
  { printQuestions = false }: { printQuestions?: boolean } = {},
): Promise<BoardPicture | null> {
  const box = boundsOfObjects(objects);
  if (!box) return null;
  const minX = box.minX - PICTURE_PADDING;
  const minY = box.minY - PICTURE_PADDING;
  const width = box.maxX - box.minX + PICTURE_PADDING * 2;
  const height = box.maxY - box.minY + PICTURE_PADDING * 2;
  const fonts = new FontsUsed();
  const parts = await Promise.all(
    objects.map(async (obj) => {
      const lines = printQuestions && obj.type === "question" ? questionSlot()?.printLines(obj.questionId) : null;
      if (obj.type === "question" && lines) return questionPrint(obj, lines, parent, fonts);
      if (obj.type === "equation" || obj.type === "system" || obj.type === "graph") return mathImage(obj, parent);
      if (obj.type === "gridMath") return gridMathCopy(obj, parent);
      if (obj.type === "text" && hasInlineMath(obj.text)) return textWithMathCopy(obj, parent, fonts);
      // In either drawing layer (below or above the HTML layer).
      const drawn = (svg.ownerSVGElement ?? svg).parentElement?.querySelector(
        `.mc-objects > [data-object-id="${CSS.escape(obj.id)}"]`,
      );
      return drawn ? drawingCopy(drawn, fonts) : "";
    }),
  );
  const css = await embeddedFonts(fonts);
  const code =
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" ` +
    `width="${num(width)}" height="${num(height)}" viewBox="${num(minX)} ${num(minY)} ${num(width)} ${num(height)}">` +
    (css ? `<style><![CDATA[${css}]]></style>` : "") +
    `<rect x="${num(minX)}" y="${num(minY)}" width="${num(width)}" height="${num(height)}" fill="${BACKGROUND}"/>` +
    parts.join("") +
    "</svg>";
  return { svg: code, width, height };
}

/**
 * Text with formulas in it, which the board writes in its HTML layer: each run of words as SVG text and
 * each formula as a picture of itself, where the board lays them out (read from the layer, in board units).
 */
async function textWithMathCopy(obj: TextBlock, parent: HTMLElement, fonts: FontsUsed): Promise<string> {
  const shown = parent.querySelector<HTMLElement>(
    `.mc-board-html > .mc-text-math[data-object-id="${CSS.escape(obj.id)}"]`,
  );
  if (!shown) return "";
  const origin = shown.getBoundingClientRect();
  // Screen pixels per board unit: the layer is scaled with the board's zoom.
  const zoom = shown.offsetWidth ? origin.width / shown.offsetWidth : 1;
  const style = getComputedStyle(shown);
  fonts.add(style);
  const parts: string[] = [];
  for (const piece of shown.querySelectorAll<HTMLElement>(":scope > div > span")) {
    const r = piece.getBoundingClientRect();
    const x = obj.position.x + (r.left - origin.left) / zoom;
    const y = obj.position.y + (r.top - origin.top) / zoom;
    const w = r.width / zoom;
    const h = r.height / zoom;
    if (piece.classList.contains("mc-inline-math")) {
      const latex = piece.dataset.latex ?? "";
      const picture = await contentPicture(
        { type: "equation", latex, fontSize: obj.fontSize, style: obj.style, solving: undefined },
        w,
        h,
        parent,
      );
      parts.push(
        `<rect x="${num(x)}" y="${num(y)}" width="${num(w)}" height="${num(h)}" rx="3" fill="${MATH_HIGHLIGHT}"/>`,
      );
      if (picture)
        parts.push(`<image x="${num(x)}" y="${num(y)}" width="${num(w)}" height="${num(h)}" href="${picture}"/>`);
    } else if (piece.textContent) {
      parts.push(
        `<text x="${num(x)}" y="${num(y + h / 2 + obj.fontSize * 0.35)}" font-size="${obj.fontSize}" ` +
          `fill="${escapeAttr(obj.style.stroke)}" style="font-family:${escapeAttr(style.fontFamily)};white-space:pre">` +
          `${escapeText(piece.textContent)}</text>`,
      );
    }
  }
  const c = rotationCenter(obj);
  return obj.rotation
    ? `<g transform="rotate(${num(obj.rotation)} ${num(obj.position.x + c.x)} ${num(obj.position.y + c.y)})">${parts.join("")}</g>`
    : parts.join("");
}

/**
 * A block of grid math as a picture of itself (Track P, decision 13): its faint box lines, as the board draws them (the
 * same one faint color, so a printed page keeps the boxes), and what is written in each box as a picture of
 * itself at the box.
 */
async function gridMathCopy(obj: GridMath, parent: HTMLElement): Promise<string> {
  const layout = layoutOf(obj);
  const font = fontSizeOf(obj.box);
  const lines = layout.rows.flatMap((row) =>
    row.cells.map(
      (cell) =>
        `<rect x="${num(obj.position.x + cell.x)}" y="${num(obj.position.y + cell.y)}" width="${num(cell.width)}" ` +
        `height="${num(cell.height)}" fill="none" stroke="${BOX_LINE_COLOR}" stroke-width="1" shape-rendering="crispEdges"/>`,
    ),
  );
  const writing = await Promise.all(
    layout.rows.flatMap((row, r) =>
      row.cells.map(async (place) => {
        const cell = obj.gridRows[r]!.cells[place.index]!;
        if (!cell.content.trim()) return "";
        const latex = cell.kind === "text" ? `\\text{${cell.content}}` : cell.content;
        const picture = await contentPicture(
          { type: "equation", latex, fontSize: font, style: obj.style, solving: undefined },
          place.width,
          place.height,
          parent,
        );
        return picture
          ? `<image x="${num(obj.position.x + place.x)}" y="${num(obj.position.y + place.y)}" width="${num(place.width)}" ` +
              `height="${num(place.height)}" preserveAspectRatio="none" href="${picture}"/>`
          : "";
      }),
    ),
  );
  return lines.join("") + writing.join("");
}

/** A printed question's text, grid and room, in board units. */
const PRINT_TEXT = 18;
const PRINT_ROOM = 12;
const PRINT_GRID = 200;

/** A question box as it prints: its lines wrapped to the box, made smaller if they would not fit in it. */
async function questionPrint(
  obj: QuestionBox,
  lines: readonly PrintLine[],
  parent: HTMLElement,
  fonts: FontsUsed,
): Promise<string> {
  const { width, height } = obj.size;
  const { x, y } = obj.position;
  const room = width - PRINT_ROOM * 2;
  let at = PRINT_ROOM;
  const parts: string[] = [];
  for (const line of lines) {
    if ("grid" in line) {
      const steps = Array.from({ length: 11 }, (_, i) => (i * PRINT_GRID) / 10);
      const d = steps.map((s) => `M${s} 0V${PRINT_GRID}M0 ${s}H${PRINT_GRID}`).join("");
      parts.push(
        `<path transform="translate(${num(x + PRINT_ROOM)} ${num(y + at)})" d="${d}" stroke="#5f6675" fill="none"/>`,
      );
      at += PRINT_GRID + PRINT_ROOM;
      continue;
    }
    if (hasInlineMath(line.text)) {
      const laid = await mathLine(line.text, Boolean(line.bold), { x: x + PRINT_ROOM, y: y + at }, room, parent, fonts);
      parts.push(laid.svg);
      at += laid.height + PRINT_ROOM / 2;
      continue;
    }
    const laid = layoutText({ text: line.text, fontSize: PRINT_TEXT, width: room, bold: line.bold }, LINE_HEIGHT);
    parts.push(
      ...laid.lines.map(
        (text, i) =>
          `<text x="${num(x + PRINT_ROOM)}" y="${num(y + at + (i + 0.8) * PRINT_TEXT * LINE_HEIGHT)}" ` +
          `font-size="${PRINT_TEXT}" font-weight="${line.bold ? 700 : 400}" fill="#16181d" ` +
          `font-family="sans-serif" style="white-space:pre">${escapeText(text)}</text>`,
      ),
    );
    at += laid.height + PRINT_ROOM / 2;
  }
  const shrink = Math.min(1, (height - PRINT_ROOM) / at);
  return (
    `<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" fill="none" stroke="#5f6675"/>` +
    `<g transform="translate(${num(x * (1 - shrink))} ${num(y * (1 - shrink))}) scale(${shrink})">${parts.join("")}</g>`
  );
}

/**
 * A line with formulas in it, laid out out of sight as the browser wraps it (a word or a formula at a time), then
 * written as SVG: the words as text, each formula as a picture of itself.
 */
async function mathLine(
  line: string,
  bold: boolean,
  from: { x: number; y: number },
  room: number,
  parent: HTMLElement,
  fonts: FontsUsed,
): Promise<{ svg: string; height: number }> {
  const probe = document.createElement("div");
  probe.style.cssText =
    `position:absolute;left:-10000px;top:0;width:${room}px;visibility:hidden;font-family:sans-serif;` +
    `font-size:${PRINT_TEXT}px;font-weight:${bold ? 700 : 400};line-height:${LINE_HEIGHT}`;
  for (const piece of splitInlineMath(line)) {
    if (piece.kind === "math") {
      const span = document.createElement("span");
      span.className = "mc-equation inline-block whitespace-nowrap mc-inline-math";
      span.dataset.latex = piece.latex;
      span.style.fontSize = `${PRINT_TEXT}px`;
      span.innerHTML = trustedMath(safeMarkup(piece.latex) || "&nbsp;") as string;
      probe.append(span);
      continue;
    }
    for (const word of piece.value.split(/(\s+)/)) {
      if (!word) continue;
      if (/^\s+$/.test(word)) {
        probe.append(document.createTextNode(" "));
        continue;
      }
      const span = document.createElement("span");
      span.textContent = word;
      probe.append(span);
    }
  }
  parent.append(probe);
  try {
    const origin = probe.getBoundingClientRect();
    // Screen pixels per board unit: the probe may be inside something scaled.
    const zoom = probe.offsetWidth ? origin.width / probe.offsetWidth : 1;
    fonts.add(getComputedStyle(probe));
    const parts: string[] = [];
    for (const span of probe.querySelectorAll<HTMLElement>(":scope > span")) {
      const r = span.getBoundingClientRect();
      const x = from.x + (r.left - origin.left) / zoom;
      const y = from.y + (r.top - origin.top) / zoom;
      const latex = span.dataset.latex;
      if (latex === undefined) {
        parts.push(
          `<text x="${num(x)}" y="${num(y + r.height / zoom / 2 + PRINT_TEXT * 0.35)}" font-size="${PRINT_TEXT}" ` +
            `font-weight="${bold ? 700 : 400}" font-family="sans-serif" fill="#16181d">` +
            `${escapeText(span.textContent ?? "")}</text>`,
        );
        continue;
      }
      const w = r.width / zoom;
      const h = r.height / zoom;
      const picture = await contentPicture(
        { type: "equation", latex, fontSize: PRINT_TEXT, style: DEFAULT_STYLE, solving: undefined },
        w,
        h,
        parent,
      );
      if (picture)
        parts.push(`<image x="${num(x)}" y="${num(y)}" width="${num(w)}" height="${num(h)}" href="${picture}"/>`);
    }
    return { svg: parts.join(""), height: origin.height / zoom };
  } finally {
    probe.remove();
  }
}

/** A formula's highlight in a copied picture: the light theme's (--mc-math-highlight), as the picture is on white. */
const MATH_HIGHLIGHT = "#e3eeff";

const escapeText = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escapeAttr = (s: string) => escapeText(s).replace(/"/g, "&quot;");

/** Attributes the board puts on an object's drawing for the focus, screen readers and tests. */
const BOARD_ATTRIBUTES = ["class", "tabindex", "role", "aria-label", "aria-roledescription", "aria-describedby", "id"];

/** An object's drawing as the board draws it, without its hit area, and its text in the fonts it shows in. */
function drawingCopy(drawn: Element, fonts: FontsUsed): string {
  const copy = drawn.cloneNode(true) as Element;
  copyTextFonts(drawn, copy, fonts);
  copy.querySelectorAll('[data-part="hit"]').forEach((hit) => hit.remove());
  for (const el of [copy, ...copy.querySelectorAll("*")]) {
    for (const name of [...el.getAttributeNames()]) {
      if (BOARD_ATTRIBUTES.includes(name) || name.startsWith("aria-") || name.startsWith("data-")) {
        el.removeAttribute(name);
      }
    }
  }
  return new XMLSerializer().serializeToString(copy);
}

/** An equation or graph as a picture of itself at its box, turned as the board turns it. */
async function mathImage(
  obj: DocObject & { type: "equation" | "system" | "graph" },
  parent: HTMLElement,
): Promise<string> {
  const b = localBox(obj);
  const width = b.maxX - b.minX;
  const height = b.maxY - b.minY;
  // A system is drawn as one piece of math: its functions stacked under a brace.
  const content =
    obj.type === "system"
      ? {
          type: "equation" as const,
          // Once it is solved step by step, its worked lines, as an equation's are.
          latex: obj.solving?.steps.length ? solveLatex(obj) : systemLatex(obj),
          fontSize: obj.fontSize,
          style: obj.style,
          solving: obj.solving?.steps.length ? obj.solving : undefined,
        }
      : obj;
  const picture = await contentPicture(content, width, height, parent, { svgPlot: true });
  if (!picture) return "";
  const x = obj.position.x + b.minX;
  const y = obj.position.y + b.minY;
  const c = rotationCenter(obj);
  const turn = obj.rotation
    ? ` transform="rotate(${num(obj.rotation)} ${num(obj.position.x + c.x)} ${num(obj.position.y + c.y)})"`
    : "";
  return (
    `<image x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" ` +
    `preserveAspectRatio="none" href="${picture}"${turn}/>`
  );
}

/**
 * Puts the picture on the clipboard as a PNG. It's handed over straight away, while the click or key press still
 * counts as the student's (Safari insists), and filled in once the picture is ready; browsers that want the content
 * itself get it once it is.
 */
export async function copyToClipboard(picture: Promise<BoardPicture>, scale: number) {
  const content = picture.then((p) => pictureAsPng(p, scale));
  try {
    await navigator.clipboard.write([new ClipboardItem({ "image/png": content })]);
  } catch (error) {
    const blob = await content;
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
    console.warn(error);
  }
}

/** The picture drawn as a PNG, `scale` pixels per board unit. */
export async function pictureAsPng(picture: BoardPicture, scale: number): Promise<Blob> {
  const image = new Image();
  const bytes = new TextEncoder().encode(picture.svg);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  image.src = `data:image/svg+xml;base64,${btoa(binary)}`;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(picture.width * scale);
  canvas.height = Math.round(picture.height * scale);
  const context = canvas.getContext("2d")!;
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Couldn't draw the picture."))), "image/png"),
  );
}
