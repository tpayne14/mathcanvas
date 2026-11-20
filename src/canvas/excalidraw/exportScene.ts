/**
 * What "Copy to clipboard as PNG" (and as SVG) puts in the picture. Pure, with
 * type-only imports from Excalidraw, so it's tested without it.
 *
 * Excalidraw draws embeddable elements in an exported picture as grey boxes
 * with their link written on them ("mathcanvas:graph"), since what's inside an
 * embed is live DOM it can't draw. So equations and graphs are swapped for
 * picture elements of themselves, in the same place and at the same size,
 * before the picture is made.
 */
import type { ExcalidrawFrameLikeElement } from "@excalidraw/excalidraw/element/types";
import type { AppState, BinaryFileData, BinaryFiles } from "@excalidraw/excalidraw/types";
import { embeddedContent, type Element } from "./mapping";

/** Elements overlapping a frame, as Excalidraw works it out (its `elementsOverlappingBBox`). */
export type OverlappingFrame = (elements: readonly Element[], frame: ExcalidrawFrameLikeElement) => readonly Element[];

const isFrameLike = (el: Element): el is ExcalidrawFrameLikeElement => el.type === "frame" || el.type === "magicframe";

/**
 * What a copy shows, as Excalidraw's own copy works it out: the selection (with
 * the text inside its shapes and whatever is inside its frames), or the whole
 * board when nothing is selected. A frame selected on its own is copied as the
 * frame: everything overlapping it, cut off at its edges.
 */
export function exportedElements(
  all: readonly Element[],
  selectedElementIds: Readonly<Record<string, true | boolean>>,
  overlapping: OverlappingFrame,
): { elements: Element[]; exportingFrame: ExcalidrawFrameLikeElement | null } {
  const elements = all.filter((e) => !e.isDeleted);
  const isSelected = (e: Element) =>
    Boolean(selectedElementIds[e.id]) ||
    (e.type === "text" && Boolean(e.containerId && selectedElementIds[e.containerId]));
  const selected = elements.filter(isSelected);
  if (!selected.length) return { elements, exportingFrame: null };
  if (selected.length === 1 && isFrameLike(selected[0]!)) {
    const frame = selected[0];
    return {
      elements: overlapping(elements, frame).filter((e) => !e.frameId || e.frameId === frame.id),
      exportingFrame: frame,
    };
  }
  if (selected.length === 1) return { elements: selected, exportingFrame: null };
  // A frame brings along what's inside it.
  const added = new Set(selected.map((e) => e.id));
  const withFrames: Element[] = [];
  for (const el of selected) {
    if (isFrameLike(el)) {
      for (const child of elements) if (child.frameId === el.id && !added.has(child.id)) withFrames.push(child);
    }
    withFrames.push(el);
  }
  return { elements: withFrames, exportingFrame: null };
}

/** The equations and graphs among `elements`: the ones a picture is made of for a copy. */
export function mathElements(elements: readonly Element[]): Element[] {
  return elements.filter((e) => embeddedContent(e) !== null);
}

/** The file id a math object's picture is kept under, only for the copy being made. */
export const pictureFileIdFor = (id: string) => `${id}-picture`;

/**
 * Swaps each equation and graph that has a picture for an image element of it,
 * keeping its place, size, turn, group and frame, and adds the pictures to the
 * files. `pictures` holds an SVG data: URL per element id; one without a picture
 * (it couldn't be drawn) is left as it was.
 */
export function withMathAsPictures(
  elements: readonly Element[],
  files: BinaryFiles,
  pictures: ReadonlyMap<string, string>,
  now = Date.now(),
): { elements: Element[]; files: BinaryFiles } {
  const added: BinaryFiles = {};
  const swapped = elements.map((el) => {
    const dataURL = pictures.get(el.id);
    if (!dataURL || !embeddedContent(el)) return el;
    const fileId = pictureFileIdFor(el.id) as BinaryFileData["id"];
    added[fileId] = {
      id: fileId,
      dataURL: dataURL as BinaryFileData["dataURL"],
      // Drawn as a picture made of lines and text, so it stays sharp at any size,
      // and a dark copy darkens it with the rest of the board (photos aren't).
      mimeType: "image/svg+xml",
      created: now,
    };
    const image = {
      ...el,
      type: "image",
      fileId,
      status: "saved",
      scale: [1, 1],
      crop: null,
      // An exported picture with a link is wrapped in one; this one is internal.
      link: null,
      strokeColor: "transparent",
      backgroundColor: "transparent",
    };
    return image as unknown as Element;
  });
  return { elements: swapped, files: { ...files, ...added } };
}

/** The look Excalidraw gives its own copies, taken from the board's current settings. */
export function exportLook(appState: AppState) {
  return {
    exportBackground: appState.exportBackground,
    exportWithDarkMode: appState.exportWithDarkMode,
    exportScale: appState.exportScale,
    exportEmbedScene: false,
    viewBackgroundColor: appState.viewBackgroundColor,
    frameRendering: appState.frameRendering,
  };
}
