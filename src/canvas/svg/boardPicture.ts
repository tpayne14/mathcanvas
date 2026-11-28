import { contentPicture, copyTextFonts, embeddedFonts, FontsUsed } from "../excalidraw/mathPicture";
import { objectOf, type DocObject, type ObjectId, type WorkspaceDocument } from "../../doc/types";
import { boundsOfObjects, localBox, rotationCenter } from "./drawing";

/**
 * "Copy to clipboard as PNG" and "as SVG" on MathCanvas's own board (the board-only part of 1.8, the owner's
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

/**
 * What a copy shows: the selection, with what's inside the frames in it, or the whole board when nothing
 * is selected. In stacking order, bottom first.
 */
export function copiedObjects(doc: WorkspaceDocument, selection: readonly ObjectId[]): DocObject[] {
  const chosen = new Set(selection.filter((id) => objectOf(doc, id)));
  if (chosen.size === 0) return doc.order.map((id) => objectOf(doc, id)!).filter(Boolean);
  for (const id of doc.order) {
    const obj = objectOf(doc, id);
    if (obj?.frameId !== undefined && chosen.has(obj.frameId)) chosen.add(id);
  }
  return doc.order.filter((id) => chosen.has(id)).map((id) => objectOf(doc, id)!);
}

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
      if (obj.type === "equation" || obj.type === "graph") return mathImage(obj, parent);
      const drawn = svg.querySelector(`.mc-objects > [data-object-id="${CSS.escape(obj.id)}"]`);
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
async function mathImage(obj: DocObject & { type: "equation" | "graph" }, parent: HTMLElement): Promise<string> {
  const b = localBox(obj);
  const width = b.maxX - b.minX;
  const height = b.maxY - b.minY;
  const picture = await contentPicture(obj, width, height, parent, { svgPlot: true });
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

export type PictureKind = "png" | "svg";

/**
 * Puts the picture on the clipboard, as a PNG or as SVG code (text). It's handed over straight away, while
 * the click or key press still counts as the student's (Safari insists), and filled in once the picture is
 * ready; browsers that want the content itself get it once it is.
 */
export async function copyToClipboard(kind: PictureKind, picture: Promise<BoardPicture>, scale: number) {
  const type = kind === "png" ? "image/png" : "text/plain";
  const content =
    kind === "png"
      ? picture.then((p) => pictureAsPng(p, scale))
      : picture.then((p) => new Blob([p.svg], { type: "text/plain" }));
  try {
    await navigator.clipboard.write([new ClipboardItem({ [type]: content })]);
  } catch (error) {
    const blob = await content;
    if (kind === "svg") await navigator.clipboard.writeText(await blob.text());
    else await navigator.clipboard.write([new ClipboardItem({ [type]: blob })]);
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
