import { lazy } from "react";

export type { CanvasController, CanvasTool, CanvasViewProps, CanvasChange, PixelRect } from "./types";
export { CANVAS_TOOLS } from "./types";

/**
 * MathCanvas's own board (docs/canvas-plan.md), the only one since 1.8 removed Excalidraw. Loaded lazily, so
 * the outline and toolbar work while the board's bundle downloads. Nothing else in the app imports it.
 */
export const Canvas = lazy(() => import("./svg/SvgCanvas"));

/** A board drawn small and read-only, fitted to its box: the live wall's tiles. Loaded with the board. */
export const BoardStill = lazy(() => import("./svg/BoardStill"));

/** A board made into a picture (the board's "Copy as PNG"), for a class's download. */
export const loadPicture = () => import("./svg/boardPicture");
