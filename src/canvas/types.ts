import type { Ref } from "react";
import type { ObjectMenuHost } from "../ui/objectMenu";
import type { ObjectChange } from "../doc/actions";
import type { BoardAction } from "./svg/boardActions";
import type { Bounds } from "../doc/geometry";
import type {
  DocObject,
  GraphLabelPlace,
  Link,
  ObjectId,
  ObjectStyle,
  Point,
  Port,
  WorkspaceDocument,
} from "../doc/types";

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
  "highlighter",
  "text",
  "table",
  "gridMath",
  "eraser",
] as const;
export type CanvasTool = (typeof CANVAS_TOOLS)[number];

export type CanvasChange = ObjectChange;

/** A box in client pixels. */
export interface PixelRect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export interface CanvasViewProps {
  /** What to draw. The canvas never edits this directly. */
  readonly document: WorkspaceDocument;
  /**
   * The page's locked background (Track D, step D2): drawn under everything in `document`, never picked, selected
   * or reached by Tab. Null or missing: none, or a teacher has unlocked it (then it is in `document`).
   */
  readonly backdrop?: WorkspaceDocument | null;
  /**
   * A second document drawn above everything in `document` (a teacher's marks over a student's work), never picked,
   * selected or reached by Tab, and hidden from the pointer. Its ids must not be those of `document`'s objects.
   * The canvas draws what it is given: the page to show is the caller's to choose.
   */
  readonly overlay?: WorkspaceDocument | null;
  /** Fit to content fits the backdrop too: it is someone's work being looked at, not the page's decoration. */
  readonly fitBackdrop?: boolean;
  readonly selection: readonly ObjectId[];
  readonly theme: "light" | "dark";
  readonly reducedMotion: boolean;
  /** Once a stylus is used, only it draws (fingers move the board). Off: fingers always draw. */
  readonly stylusOnly?: boolean;
  /** The Grid math tool is chosen (Track P): the board shows its grid box-sized, so each box is one square. */
  readonly gridMathTool?: boolean;
  /** Whether the board shows a grid behind everything. */
  readonly grid?: boolean;
  /** The right-click menu's Show grid / Hide grid, or Ctrl + '. */
  onGridChange?(on: boolean): void;
  /**
   * Snap to grid (item 20): while on, and the grid is shown, objects land on gridlines as they are moved, drawn,
   * resized and nudged. Alt held turns it off for one drag.
   */
  readonly snapToGrid?: boolean;
  /** The right-click menu's Snap to grid. */
  onSnapToGridChange?(on: boolean): void;
  /**
   * Edits made on the canvas, reported once each gesture finishes. `coalesce`: edits with the same key close
   * together are one undo step (a run of arrow-key moves).
   */
  onChanges(changes: readonly CanvasChange[], options?: { coalesce?: string }): void;
  /** `quiet`: a re-sync after an edit, not a new choice by the student (don't announce it). */
  onSelectionChange(ids: readonly ObjectId[], options?: { quiet?: boolean }): void;
  onToolChange(tool: CanvasTool): void;
  onZoomChange(zoom: number): void;
  /** Something was drawn that the document can't hold yet (e.g. an image). */
  onUnsupported(kinds: readonly string[]): void;
  /** The student asked to edit an object from the canvas (e.g. an equation's link icon). */
  onEditRequest?(id: ObjectId): void;
  /** A slider on a graph moved (one undo step per drag). */
  onSetParameter?(id: ObjectId, name: string, value: number): void;
  /** A slider value typed exactly on the board. */
  onTypeParameter?(id: ObjectId, name: string, value: number): void;
  /** "Wrap selection in frame" on the board's right-click menu: a new frame around these objects. */
  onWrapInFrame?(ids: readonly ObjectId[]): void;
  onWrapInFrame?(ids: readonly ObjectId[]): void;
  /** What the right-click object menu needs from the app, beyond the board's own actions (as the context bar's ··· has). */
  objectMenuHost?: {
    /** Runs a typed or spoken command ("make an x box"). */
    command(text: string): void;
    /** Opens the Details view for the selection. */
    details(): void;
    /** The tables and equations linked to this graph. */
    linkedHere(graph: DocObject | undefined): readonly { id: string; name: string }[];
    unlink(id: ObjectId): void;
    /** Actions of whoever opened the board. */
    extra?: ObjectMenuHost["extra"];
  };
  /** "Remove all elements from frame" on the board's right-click menu: what's in it taken out. */
  onEmptyFrame?(frameId: ObjectId): void;
  /** "Add link" or "Edit link" on the right-click menu, or Ctrl + K: the selected object's link field. */
  onEditLink?(id: ObjectId): void;
  /** "Link to graph…" on a table's menus: choose the graph its rows are plotted on. */
  onLinkGraph?(id: ObjectId): void;
  /** "Link Function to Graph" with an equation and a graph selected: the graph follows the equation. */
  onLinkFunction?(equation: ObjectId, graph: ObjectId): void;
  /** Two attachment points were tapped: make this link (Track N). The words say whether it was made, or why not. */
  onConnect?(link: Link): { ok: boolean; message: string };
  /** A wire's end was dropped on empty board, or a connected point and then empty board were clicked: remove the connections at that point. Returns the words to say. */
  onDisconnectPoint?(port: Port): string;
  /** A function's label beside a graph was dragged or moved by key to this place (null: back to the default column). */
  onMoveLabel?(graph: ObjectId, fn: string, place: GraphLabelPlace | null): void;
  /** "Unlink from graph" on a linked table's or equation's menus (one undo step). */
  onUnlinkGraph?(id: ObjectId): void;
  /** Text or a table is being edited in place on the board (null: neither): the key hint follows it. */
  onEditingChange?(editing: "text" | "note" | "table" | "gridMath" | "gridMove" | null): void;
  onReady?(): void;
  readonly ref?: Ref<CanvasController>;
}

export interface CanvasController {
  setTool(tool: CanvasTool): void;
  zoomIn(): void;
  zoomOut(): void;
  resetZoom(): void;
  /**
   * Zooms to this level, keeping the point on screen at `around` (client pixels;
   * default the middle) still, then moves everything by `shift` screen pixels.
   */
  setZoom(zoom: number, around?: { x: number; y: number }, shift?: { x: number; y: number }): void;
  fitToContent(): void;
  /** Moves the view by (dx, dy) screen pixels, as if scrolling. */
  pan(dx: number, dy: number): void;
  /** Brings these objects into view if any part is off-screen. */
  scrollToObjects(ids: readonly ObjectId[]): void;
  /** Centre of the visible area in canvas units: where keyboard-added objects go. */
  getViewportCenter(): Point;
  focus(): void;
  /** Converts a point on screen (client pixels) to canvas units, and back. */
  toScene(clientX: number, clientY: number): Point;
  toClient(point: Point): { x: number; y: number };
  getZoom(): number;
  /** Scrolls or zooms the canvas with a wheel event that landed on something drawn over it. */
  forwardWheel(event: WheelEvent): void;
  /** The topmost object under a point on screen, if any. */
  objectAt(clientX: number, clientY: number): ObjectId | null;
  /**
   * Whether the double-click just made should edit what it's on: only when both its presses were made with
   * Select or Move in hand (the owner's request). A drawing tool's first press may have drawn something and
   * gone back to Select.
   */
  doubleClickEdits(): boolean;
  /** Where an object is on screen right now (client pixels), even mid-drag; null if it isn't on the board. */
  screenBounds(id: ObjectId): { left: number; top: number; width: number; height: number } | null;
  /** The box these objects take up as drawn, in canvas units; null if none of them is on the board. */
  boundsOf(ids: readonly ObjectId[]): Bounds | null;
  /**
   * Zooms the board to this object (about 0.45 s, at once with Reduce motion) so it fills the board inside
   * `margin` pixels (all round, or each side) and below `top` more pixels kept clear. Remembers the view it left.
   */
  zoomToObject(
    id: ObjectId,
    options: {
      margin: number | { left: number; right: number; top: number; bottom: number };
      top?: number;
      maxZoom?: number;
      /** Without the glide, for keeping up with something that has just moved on the screen at once. */
      atOnce?: boolean;
    },
  ): void;
  /**
   * Moves the view so this box (client pixels) shows inside `area` (the board less its bars, drawers and keyboard,
   * client pixels): nothing if it already fits, else the least panning, and zooming out only if it can't fit at
   * this zoom; never zooming in. A box that stays the same size on screen whatever the zoom (a card of lines and keys)
   * passes `zoom: false`: zooming out would not shrink it, so the view only pans. The one way a feature moves the view to show something. True if the view moved.
   */
  bringIntoView(box: PixelRect, area: PixelRect, options?: { zoom?: boolean }): boolean;
  /** Goes back to the view `zoomToObject` left, the same way. Does nothing if it wasn't used. */
  restoreView(): void;
  /** The color, fill and line width new drawings get. */
  setDrawingStyle(style: Partial<ObjectStyle>): void;
  /** Starts editing an object's text or a table's cells in place (what Enter or a double-click does). False if it has none. */
  edit(id: ObjectId): boolean;
  /** Starts a new text block at this board point, to be typed in place: it is added (one undo step) once something is typed. */
  newText(at: Point): boolean;
  /** Starts moving a term of a block of grid math: choose a term, then where it goes (Track P). False if nothing is written. */
  moveTerm(id: ObjectId): boolean;
  /**
   * A picture of the page as it is drawn now (its locked background and its objects, equations and graphs
   * included), as SVG code, for printing; `withoutStudents` leaves out what a student added (a worksheet). Null
   * if there is nothing to draw.
   */
  pagePicture(options?: { withoutStudents?: boolean }): Promise<{ svg: string; width: number; height: number } | null>;
  /** Does what the right-click menu does (duplicate, lock, delete…) to the selection: one undo step. */
  runAction(action: BoardAction): void;
}
