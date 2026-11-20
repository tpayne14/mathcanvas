/**
 * "Copy to clipboard as PNG" and "as SVG" (Excalidraw's right-click menu, and
 * Shift+Alt+C) with equations and graphs in the picture.
 *
 * Excalidraw's own copy draws them as grey boxes with "mathcanvas:graph" on
 * them, because their content is live DOM (see exportScene.ts). Here the copy
 * is made the same way Excalidraw makes it (the same selection, padding, scale,
 * background and dark mode), from a scene in which each equation and graph is
 * a picture of itself (mathPicture.tsx).
 *
 * The right-click menu runs Excalidraw's built-in copy directly, not whatever is
 * registered under its name, so its two items are caught as they're clicked.
 * The keyboard shortcut goes through the registered action, which is replaced.
 */
import {
  CaptureUpdateAction,
  elementsOverlappingBBox,
  exportToBlob,
  exportToSvg,
  getNonDeletedElements,
} from "@excalidraw/excalidraw";
import type { Action } from "@excalidraw/excalidraw/actions/types";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { useEffect, type RefObject } from "react";
import { exportedElements, exportLook, mathElements, withMathAsPictures } from "./exportScene";
import { mathPicture } from "./mathPicture";

export type PictureKind = "png" | "svg";

/** Room left around a copied picture: Excalidraw's own. */
const EXPORT_PADDING = 10;

/** The right-click menu's two copy items (Excalidraw marks each item with its action's name). */
const MENU_ITEMS = '.context-menu [data-testid="copyAsPng"], .context-menu [data-testid="copyAsSvg"]';

/** What's being copied, as Excalidraw would copy it, with equations and graphs as pictures of themselves. */
async function sceneWithPictures(api: ExcalidrawImperativeAPI, parent: HTMLElement) {
  const appState = api.getAppState();
  const { elements, exportingFrame } = exportedElements(
    api.getSceneElements(),
    appState.selectedElementIds,
    (all, frame) => elementsOverlappingBBox({ elements: getNonDeletedElements(all), bounds: frame, type: "overlap" }),
  );
  if (!elements.length) throw new Error("There's nothing on the board to copy.");
  const pictures = new Map<string, string>();
  await Promise.all(
    mathElements(elements).map(async (el) => {
      // One that can't be drawn stays a grey box, rather than the copy failing.
      const picture = await mathPicture(el, parent).catch((error: unknown) => {
        console.error(error);
        return null;
      });
      if (picture) pictures.set(el.id, picture);
    }),
  );
  return { ...withMathAsPictures(elements, api.getFiles(), pictures), exportingFrame, appState };
}

/**
 * Puts `content` on the clipboard. It's handed over straight away, while the
 * click or key press still counts as the student's (Safari insists), and
 * filled in once the picture is ready; browsers that want the content itself
 * get it once it is.
 */
async function writeClipboard(type: string, content: Promise<Blob>) {
  try {
    await navigator.clipboard.write([new ClipboardItem({ [type]: content })]);
  } catch (error) {
    const blob = await content;
    if (type === "text/plain") await navigator.clipboard.writeText(await blob.text());
    else await navigator.clipboard.write([new ClipboardItem({ [type]: blob })]);
    console.warn(error);
  }
}

/** Copies the selection (or, with nothing selected, the whole board) as a PNG picture or SVG code. */
export async function copyAsPicture(api: ExcalidrawImperativeAPI, kind: PictureKind, parent: HTMLElement) {
  const appState = api.getAppState();
  const selection = Object.values(appState.selectedElementIds).some(Boolean);
  const scene = sceneWithPictures(api, parent);
  try {
    if (kind === "png") {
      const scale = appState.exportScale;
      const png = scene.then((s) =>
        exportToBlob({
          elements: s.elements,
          files: s.files,
          exportingFrame: s.exportingFrame,
          appState: exportLook(s.appState),
          exportPadding: EXPORT_PADDING,
          mimeType: "image/png",
          getDimensions: (width: number, height: number) => ({ width: width * scale, height: height * scale, scale }),
        }),
      );
      await writeClipboard("image/png", png);
    } else {
      const svg = scene.then(async (s) => {
        const drawn = await exportToSvg({
          elements: s.elements,
          files: s.files,
          exportingFrame: s.exportingFrame,
          appState: exportLook(s.appState),
          exportPadding: EXPORT_PADDING,
          renderEmbeddables: false,
        });
        return new Blob([drawn.outerHTML], { type: "text/plain" });
      });
      await writeClipboard("text/plain", svg);
    }
    // Excalidraw's own message.
    api.setToast({
      message:
        `Copied ${selection ? "selection" : "canvas"} to clipboard as ${kind.toUpperCase()}\n` +
        `(${appState.exportWithDarkMode ? "Dark" : "Light"} mode)`,
    });
  } catch (error) {
    console.error(error);
    api.updateScene({
      appState: { errorMessage: "Couldn't copy to clipboard." },
      captureUpdate: CaptureUpdateAction.NEVER,
    });
  }
}

/** Excalidraw's copy action, made to copy equations and graphs as they look. */
function copyAction(kind: PictureKind, copy: () => void): Action {
  return {
    name: kind === "png" ? "copyAsPng" : "copyAsSvg",
    label: kind === "png" ? "labels.copyAsPng" : "labels.copyAsSvg",
    trackEvent: false,
    keywords: [kind, "clipboard", "copy"],
    perform: () => {
      copy();
      return false;
    },
    predicate: (elements) => elements.some((e) => !e.isDeleted),
    ...(kind === "png" ? { keyTest: (event) => event.code === "KeyC" && event.altKey && event.shiftKey } : {}),
  };
}

/**
 * Makes "Copy to clipboard as PNG" and "as SVG" draw equations and graphs, from
 * the right-click menu or Shift+Alt+C. `wrapper` holds Excalidraw.
 */
export function useCopyAsPicture(api: ExcalidrawImperativeAPI | null, wrapper: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = wrapper.current;
    if (!api || !el) return;
    // Pictures are drawn inside the board, so they're styled as they are there.
    const board = () => el.querySelector<HTMLElement>(".excalidraw") ?? el;
    for (const kind of ["png", "svg"] as const) {
      api.registerAction(copyAction(kind, () => void copyAsPicture(api, kind, board())));
    }
    const onClick = (event: MouseEvent) => {
      const item = event.target instanceof Element ? event.target.closest<HTMLElement>(MENU_ITEMS) : null;
      if (!item) return;
      // Before Excalidraw's own copy sees it; the menu closes as it would.
      event.preventDefault();
      event.stopPropagation();
      api.updateScene({ appState: { contextMenu: null }, captureUpdate: CaptureUpdateAction.NEVER });
      board().focus();
      void copyAsPicture(api, item.dataset.testid === "copyAsSvg" ? "svg" : "png", board());
    };
    el.addEventListener("click", onClick, true);
    return () => el.removeEventListener("click", onClick, true);
  }, [api, wrapper]);
}
