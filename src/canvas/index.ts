import { createElement, lazy } from "react";
import { resolveCanvas, useSettings, type CanvasSetting } from "../settings/settings";
import type { CanvasViewProps } from "./types";

export type { CanvasController, CanvasTool, CanvasViewProps, CanvasChange } from "./types";
export { CANVAS_TOOLS } from "./types";

/**
 * The two boards. Each is loaded lazily, and only when chosen, so the outline and toolbar work while
 * the canvas bundle downloads, and the new board never downloads Excalidraw. Nothing else in the app
 * imports either one.
 */
const ExcalidrawCanvas = lazy(() => import("./excalidraw/ExcalidrawCanvas"));
const SvgCanvas = lazy(() => import("./svg/SvgCanvas"));

/** The board component for a `canvas` setting: Excalidraw unless the new SVG board was chosen. */
export function canvasFor(choice: CanvasSetting) {
  return choice === "svg" ? SvgCanvas : ExcalidrawCanvas;
}

/**
 * The canvas in use, chosen by the hidden `canvas` setting (`?canvas=svg` or `?canvas=excalidraw`;
 * see applyCanvasSwitch). Excalidraw is the default until 1.8.
 */
export function Canvas(props: CanvasViewProps) {
  const choice = useSettings((s) => resolveCanvas(s.canvas));
  return createElement(canvasFor(choice), props);
}
