import { lazy } from "react";

export type { CanvasController, CanvasTool, CanvasViewProps, CanvasChange } from "./types";
export { CANVAS_TOOLS } from "./types";

/**
 * The canvas implementation in use. Swap this import to change whiteboard
 * libraries; nothing else in the app imports Excalidraw. Loaded lazily so the
 * outline and toolbar work while the (large) canvas bundle downloads.
 */
export const Canvas = lazy(() => import("./excalidraw/ExcalidrawCanvas"));
