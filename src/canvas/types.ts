import type { Ref } from "react";
import type { ObjectChange } from "../doc/actions";
import type { ObjectId, Point, WorkspaceDocument } from "../doc/types";

/**
 * The canvas adapter boundary. The rest of the app only talks to the canvas
 * through these types, so the whiteboard library (Excalidraw today) can be
 * swapped without touching the document model, commands or outline.
 */

export const CANVAS_TOOLS = [
  "select",
  "hand",
  "rectangle",
  "ellipse",
  "diamond",
  "arrow",
  "line",
  "freehand",
  "text",
  "eraser",
] as const;
export type CanvasTool = (typeof CANVAS_TOOLS)[number];

export type CanvasChange = ObjectChange;

export interface CanvasViewProps {
  /** What to draw. The canvas never edits this directly. */
  readonly document: WorkspaceDocument;
  readonly selection: readonly ObjectId[];
  readonly theme: "light" | "dark";
  readonly reducedMotion: boolean;
  /** Edits made on the canvas, reported once each gesture finishes. */
  onChanges(changes: readonly CanvasChange[]): void;
  /** `quiet`: a re-sync after an edit, not a new choice by the student (don't announce it). */
  onSelectionChange(ids: readonly ObjectId[], options?: { quiet?: boolean }): void;
  onToolChange(tool: CanvasTool): void;
  onZoomChange(zoom: number): void;
  /** Something was drawn that the document can't hold yet (e.g. an image). */
  onUnsupported(kinds: readonly string[]): void;
  onReady?(): void;
  readonly ref?: Ref<CanvasController>;
}

export interface CanvasController {
  setTool(tool: CanvasTool): void;
  zoomIn(): void;
  zoomOut(): void;
  resetZoom(): void;
  fitToContent(): void;
  /** Brings these objects into view if any part is off-screen. */
  scrollToObjects(ids: readonly ObjectId[]): void;
  /** Centre of the visible area in canvas units: where keyboard-added objects go. */
  getViewportCenter(): Point;
  focus(): void;
}
