import { useEffect, useId, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import { announce } from "../../a11y/announcer";
import { ContextMenu } from "../../ui/base/ContextMenu";
import type { MenuItem } from "../../ui/base/Menu";
import { boardPicture, copyToClipboard, type PictureKind } from "./boardPicture";
import { clipboardText, copiedObjects, pasteCopies, readClipboard } from "../../doc/clipboard";
import { createPicture, createShape } from "../../doc/factories";
import { boardSize, readPicture } from "../../ui/pictures";
import {
  createTable,
  createText,
  DEFAULT_FONT_SIZE,
  DEFAULT_STYLE,
  DEFAULT_TABLE_FONT_SIZE,
} from "../../doc/factories";
import { rememberedTextSize } from "../../settings/settings";
import {
  boxAt,
  boxCorner,
  boxFor,
  cellAtPoint,
  cellOf,
  clearPosition,
  createGridMath,
  DEFAULT_GRID_MATH_FONT_SIZE,
  gridMathRect,
  gridMathSize,
  snapToBoxGrid,
  otherBlocks,
  tidied,
  touchesOthers,
  type CellRef,
} from "../../doc/gridMath";
import type { GridMath } from "../../doc/types";
import { GridMathEditor } from "./GridMathEditor";
import { GridMathGhost, GridMathSource, GridMathSpot, GridMathTools } from "./GridMathMove";
import { carryStatus, useGridMoves } from "./useGridMoves";
import { setGridEditing, setGridReading, useGridEditing, type GridEdit } from "./gridEditing";
import { boxBeingRead, cellSpeech } from "../../doc/gridReading";
import { useReading } from "../../audio/speech";
import { GridMathChrome, GridMathReading } from "./gridMathView";
import { displayName, typeName } from "../../doc/naming";
import { measureBoxesWith, nearestAnchor } from "../../doc/bindings";
import {
  ATTACH_REACH_PX,
  followingLines,
  hasJoinedLines,
  linesFollowingMove,
  objectsNear,
  sameShown,
  SHOW_POINTS_PX,
  type Attachment,
  type AttachShown,
} from "./attaching";
import { AttachPoints } from "./AttachPoints";
import { ConnectionPoints, WireLines } from "./ConnectionPoints";
import { queueLive, useLiveDrag } from "./liveDrag";
import { setLabelZoom } from "./connectionPoints";
import { ringTouches } from "./erasing";
import { ALIGN_REACH_PX, alignMove, type Box, type Guide } from "./aligning";
import { canLink } from "../../doc/links";
import { effectiveTable, isFilled, withFilledTables } from "../../doc/tablePoints";
import {
  objectOf,
  type DocObject,
  type ObjectId,
  type ObjectPatch,
  type ObjectStyle,
  type Shape,
  type Table,
  type Point,
  type WorkspaceDocument,
} from "../../doc/types";
import { fingerDistance, TwoFingerGesture } from "../../ui/pinch";
import type { CanvasChange, CanvasController, CanvasTool, CanvasViewProps } from "../types";
import "./board.css";
import {
  boundsOfObjects,
  forgetMeasuredBoxes,
  localBox,
  midpointAlong,
  noteLayout,
  placedBox,
  rotatePoint,
  rotationCenter,
} from "./drawing";
import { leadOf, selectionFor, strokeGroupOf } from "./readingOrder";
import { groupName } from "./strokeGroups";
import { setStrokeGroupOpen, useOpenStrokeGroups } from "./strokeGroupState";
import { besideBoard, boardStops, focusRingCorners, pixels, type Stop } from "./focus";
import { arrowDelta, edgeSpeed, moveChanges, movingIds } from "./moving";
import { BIG_GRID_STEPS, GRID_STEP, nudgeChanges, snapModeOf, snapMove, snapPoint } from "./snapping";
import { isSwitchKey } from "../../access/switchKeys";
import { addPoint, fingerPans, strokeFrom } from "./pen";
import { evenEnd, isLineTool, shapeFromDrag, shapeKindFor } from "./shapes";
import {
  cornerPoint,
  handleLayout,
  movePoint,
  pointOnBoard,
  keepsProportions,
  resizeBy,
  resizeChange,
  resizeSide,
  rotationTo,
  sidePoint,
  type Corner,
  type Resize,
  type Side,
} from "./resizing";
import {
  applyUpdates,
  boxCorners,
  groupBox,
  groupScale,
  resizableObjects,
  resizesTogether,
  scaleTogether,
  type Box as GroupBox,
} from "./groupResize";
import { addToSelection, boxBetween, clickSelection, objectsInBox } from "./selection";
import {
  flipChanges,
  geometryGridChange,
  lockChanges,
  menuShortcut,
  pasteStyleChanges,
  reorderChange,
  textStyleChanges,
  SHORTCUTS,
  STEP_LABELS,
  stepChanges,
  unlockAllChanges,
  unlockedIds,
  type BoardAction,
} from "./boardActions";
import { MathLayer } from "./MathLayer";
import { TextEditor, type TextEdit } from "./TextEditor";
import { TableEditor } from "./TableEditor";
import { sameCells, sizeFor, tableFromDrag, type Cells } from "../../doc/table";
import { Objects } from "./ObjectView";
import { drawnAboveMath } from "./layers";
import { drawObject, FRAME_NAME_GAP, FRAME_NAME_SIZE, labelFontSize, labelWidth } from "./objects";
import {
  applyWheel,
  blendViews,
  bringIntoView,
  centeredOn,
  FOCUS_MS,
  focusView,
  fitView,
  isInView,
  dragBy,
  INITIAL_VIEWPORT,
  PAN_STEP,
  panBy,
  pinchView,
  sameView,
  toScene,
  toScreen,
  viewportCenter,
  viewTransform,
  ZOOM_STEP,
  zoomAround,
  type ScreenPoint,
  type Viewport,
  type WheelInput,
} from "./viewport";

/**
 * MathCanvas's own board (roadmap 1.0, docs/canvas-plan.md), chosen with `?canvas=svg`. Step 1: the
 * board pans and zooms. Step 4: it draws the document's objects (ObjectView), one `<g>` each in
 * `doc.order`, and fits, finds and scrolls to them. Step 7: each object is a Tab stop, in reading order
 * (readingOrder.ts), with a focus ring; focus selects, and Enter, Escape and Delete work on the focused
 * object (section 4). Step 8: Select picks objects by their hit areas (a click, Shift + click, a Shift + drag
 * box), Ctrl + A, Escape and Delete work on the board, and the selection is outlined. Moving and drawing
 * come in the later steps.
 *
 * The view is kept in a ref, not React state: a pan or zoom writes the `transform` attributes once per
 * animation frame and renders nothing; only the zoom percentage (through `onZoomChange`) is redrawn.
 */

const PAN_KEYS: Record<string, readonly [number, number]> = {
  ArrowLeft: [-PAN_STEP, 0],
  ArrowRight: [PAN_STEP, 0],
  ArrowUp: [0, -PAN_STEP],
  ArrowDown: [0, PAN_STEP],
};

/** Tools with which a drag on the empty board pans it. The drawing tools draw instead (later steps). */
const PANNING_TOOLS: ReadonlySet<CanvasTool> = new Set(["select", "hand"]);

const SVG_NS = "http://www.w3.org/2000/svg";

/** The Button size's target (`--mc-size-target`) in pixels, at least 44 (jsdom has no styles: 44). */
function targetSize(el: Element): number {
  const value = getComputedStyle(el).getPropertyValue("--mc-size-target").trim();
  const n = parseFloat(value);
  if (!Number.isFinite(n)) return 44;
  const px = value.endsWith("rem") ? n * parseFloat(getComputedStyle(document.documentElement).fontSize || "16") : n;
  return Math.max(44, px);
}

const wheelInput = (event: WheelEvent): WheelInput => ({
  deltaX: event.deltaX,
  deltaY: event.deltaY,
  deltaMode: event.deltaMode,
  ctrlKey: event.ctrlKey,
  metaKey: event.metaKey,
  shiftKey: event.shiftKey,
});

/** The id the handles of a selection resized together carry (in place of an object's). */
const GROUP_HANDLE = "selection";

/** A stand-in for the selection's box, so the same corner handles are laid out round it. */
function groupHandleObject(box: GroupBox): DocObject {
  return createShape({
    id: GROUP_HANDLE,
    kind: "rectangle",
    position: { x: box.minX, y: box.minY },
    size: { width: box.maxX - box.minX, height: box.maxY - box.minY },
  });
}

/** The object as a resize would leave it, drawn live during the drag. */
function resizedObject(obj: DocObject, r: Resize): DocObject {
  const change = resizeChange(obj, r);
  return change?.kind === "update" ? ({ ...obj, ...change.patch } as DocObject) : obj;
}

/** How far (screen pixels) a Shift + drag goes before its direction is chosen for good. */
const AXIS_DECIDE_PX = 8;

/** The narrowest a text box can be dragged out or resized to, in board units. */
const MIN_TEXT_WIDTH = 20;

/** Closer than this on screen (pixels), the grid shows every fifth line only. */
const GRID_MIN_GAP = 8;

/** How far a duplicate sits from what it copies, in board units, as Excalidraw's Duplicate. */
const DUPLICATE_OFFSET = 10;

type MenuEntry = [BoardAction, string, Pick<MenuItem, "disabled" | "groupStart">?];

/**
 * The right-click menu, as Excalidraw's (the owner's request, 30 November 2026). On objects: cut, copy and
 * paste; copy as a picture; copy and paste styles; a link; frames; the order; flips; duplicate; lock; delete.
 * On the empty board: paste, copy the board as a picture, select all, and unlock all when anything is
 * locked. Locked objects offer only what leaves them as they are, and Unlock. Groups aren't here: the board
 * file has no groups (docs/canvas-plan.md).
 */
function menuItems(
  doc: WorkspaceDocument,
  selection: readonly ObjectId[],
  styleCopied: boolean,
  can: { wrap: boolean; empty: boolean; link: boolean; graphLink: boolean; grid?: boolean; snap?: boolean },
): MenuEntry[] {
  const chosen = selection.map((id) => objectOf(doc, id)).filter((o): o is DocObject => Boolean(o));
  if (!chosen.length) {
    const entries: MenuEntry[] = [
      ["paste", "Paste"],
      ["png", "Copy to clipboard as PNG", { groupStart: true }],
      ["svg", "Copy to clipboard as SVG"],
      ["selectAll", "Select all", { groupStart: true }],
    ];
    if (can.grid !== undefined) entries.push(["grid", can.grid ? "Hide grid" : "Show grid"]);
    if (can.snap !== undefined) entries.push(["snapToGrid", can.snap ? "Don't snap to grid" : "Snap to grid"]);
    if (doc.order.some((id) => objectOf(doc, id)?.locked)) entries.push(["unlockAll", "Unlock all"]);
    return entries;
  }
  const free = chosen.filter((o) => !o.locked);
  const none = !free.length;
  const off = (disabled: boolean) => (disabled ? { disabled: true } : {});
  const loose = free.filter((o) => o.type !== "frame");
  const frame = chosen.length === 1 && chosen[0]!.type === "frame" ? chosen[0]! : null;
  const one = chosen.length === 1 ? chosen[0]! : null;
  const entries: MenuEntry[] = [
    ["cut", "Cut", off(none)],
    ["copy", "Copy"],
    ["paste", "Paste"],
    ["png", "Copy to clipboard as PNG", { groupStart: true }],
    ["svg", "Copy to clipboard as SVG"],
    ["copyStyles", "Copy styles", { groupStart: true, ...off(chosen.length !== 1) }],
    ["pasteStyles", "Paste styles", off(!styleCopied || none)],
  ];
  if (can.link && one && canLink(one))
    entries.push(["link", one.link ? "Edit link" : "Add link", { groupStart: true, ...off(Boolean(one.locked)) }]);
  // An equation and a graph, and nothing else, selected: the graph can follow the equation (the owner's request).
  if (
    can.graphLink &&
    chosen.length === 2 &&
    chosen.some((o) => o.type === "equation" || o.type === "system") &&
    chosen.some((o) => o.type === "graph")
  )
    entries.push(["linkFunction", "Link Function to Graph", { groupStart: true, ...off(none) }]);
  if (can.graphLink && (one?.type === "equation" || one?.type === "system") && one.graphLink)
    entries.push(["unlinkGraph", "Unlink from graph", { groupStart: true, ...off(Boolean(one.locked)) }]);
  if (can.graphLink && one?.type === "table") {
    const off1 = Boolean(one.locked);
    entries.push(["linkGraph", one.graphLink ? "Change graph…" : "Link to graph…", { groupStart: true, ...off(off1) }]);
    if (one.graphLink) entries.push(["unlinkGraph", "Unlink from graph", off(off1)]);
  }
  if (one?.type === "geometry")
    entries.push([
      "geometryGrid",
      one.backgroundOnBoard ? "Hide grid in geometry" : "Show grid in geometry",
      { groupStart: true, ...off(Boolean(one.locked)) },
    ]);
  if (can.wrap && loose.length) entries.push(["wrap", "Wrap selection in frame", { groupStart: true }]);
  if (can.empty && frame && doc.order.some((id) => doc.objects[id]?.frameId === frame.id))
    entries.push(["emptyFrame", "Remove all elements from frame", loose.length ? {} : { groupStart: true }]);
  entries.push(
    ["backward", "Send backward", { groupStart: true, ...off(none) }],
    ["forward", "Bring forward", off(none)],
    ["back", "Send to back", off(none)],
    ["front", "Bring to front", off(none)],
  );
  // Flip is offered only when everything chosen can be mirrored (shapes, lines, arrows, pen strokes, pictures).
  if (chosen.every((o) => o.type === "shape" || o.type === "freehand" || o.type === "image"))
    entries.push(
      ["flipHorizontal", "Flip horizontal", { groupStart: true, ...off(none) }],
      ["flipVertical", "Flip vertical", off(none)],
    );
  entries.push(
    ["duplicate", "Duplicate", { groupStart: true, ...off(none) }],
    ["lock", none ? "Unlock" : "Lock"],
    ["delete", "Delete", { groupStart: true, ...off(none) }],
  );
  return entries;
}

/** The frame whose name, written above it, is at (x, y) on the page; null for none. */
function frameNameAt(board: Element, x: number, y: number): ObjectId | null {
  for (const name of board.querySelectorAll('.mc-objects > [data-object-type="frame"] [data-part="name"]')) {
    const r = name.getBoundingClientRect();
    if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom)
      return name.closest("[data-object-id]")?.getAttribute("data-object-id") ?? null;
  }
  return null;
}

/** How far each further picture pasted or dropped at once is put from the one before, in canvas units. */
const PICTURE_STEP = 24;
/** How long after a click on the selected object the one behind it is picked: past a double-click's second press. */
const PICK_BEHIND_MS = 350;
/** How long a copy's message shows over the board. */
const NOTICE_MS = 4000;

/** The eraser's ring, in screen pixels: what it touches, it takes. */
const ERASER_RADIUS_PX = 10;

/** The tools a double-click can edit objects with (the owner's request): Select and Move. */
const EDITS_ON_DOUBLE_CLICK: ReadonlySet<CanvasTool> = new Set(["select", "hand"]);
/** Presses this close together (ms) can be one double-click. */
const DOUBLE_CLICK_MS = 800;

/** Whether two attachment points (or none) are the same. */
const sameAttachment = (a: Attachment | null, b: Attachment | null) =>
  a === b || (a !== null && b !== null && a.id === b.id && a.anchor.x === b.anchor.x && a.anchor.y === b.anchor.y);

// Lines join objects at attachment points on their boxes as the board draws them (measured text and equations).
measureBoxesWith(localBox);
export default function SvgCanvas(props: CanvasViewProps) {
  const { ref } = props;
  const board = useRef<HTMLDivElement>(null);
  const viewLayer = useRef<SVGGElement>(null);
  const htmlLayer = useRef<HTMLDivElement>(null);
  const wireLayer = useRef<HTMLDivElement>(null);
  /** Above the top drawing layer: the editors (text, a table) being typed in. */
  const htmlTopLayer = useRef<HTMLDivElement>(null);
  const topViewLayer = useRef<SVGGElement>(null);
  const chromeViewLayer = useRef<SVGGElement>(null);
  const ring = useRef<SVGPolygonElement>(null);
  const eraserRing = useRef<SVGCircleElement>(null);
  const outlines = useRef<SVGGElement>(null);
  /** The one box round a multi-selection (T41). */
  const groupOutline = useRef<SVGPolygonElement>(null);
  const handles = useRef<SVGGElement>(null);
  /**
   * The object being resized or turned, as the drag would leave it: drawn instead of the document's until
   * the pointer lifts, so everything (a graph's plot, an equation, a geometry's shapes) changes live, and
   * the board draws it the one way it draws everything.
   */
  const [live, setLive] = useState<DocObject | null>(null);
  /** A selection being resized together, as the drag would leave it (drawn instead of the document's). */
  const [liveGroup, setLiveGroup] = useState<readonly DocObject[] | null>(null);
  /** The tools the last two presses on the board were made with, and when, the latest last (for double-clicks). */
  const pressTools = useRef<{ tool: CanvasTool; at: number }[]>([]);
  /**
   * Whether a double-click now edits what it's on: Select or Move is in hand, and so it was for the presses
   * just made (a drawing tool's first press may have drawn a shape and gone back to Select).
   */
  const doubleClickEdits = () => {
    const now = performance.now();
    const recent = pressTools.current.filter((p) => now - p.at < DOUBLE_CLICK_MS).map((p) => p.tool);
    return [state.current.tool, ...recent].every((t) => EDITS_ON_DOUBLE_CLICK.has(t));
  };
  /** The lines what's being moved is lined up on (aligning.ts), drawn dashed while it's snapped to them. */
  const [guides, setGuidesState] = useState<Guide[]>([]);
  const setGuides = (next: Guide[]) =>
    setGuidesState((was) => (JSON.stringify(was) === JSON.stringify(next) ? was : next));
  const [following, setFollowing] = useState<{
    /** The document they were worked out from: once it changes (the move is in), they're dropped. */
    doc: WorkspaceDocument;
    lines: Record<ObjectId, DocObject>;
  } | null>(null);
  /** While a line's end is dragged or a line drawn: the attachment points shown, and the one the end would join. */
  const [attach, setAttachState] = useState<AttachShown | null>(null);
  /** Shows these attachment points (or none), drawing the board again only if they changed. */
  const setAttach = (next: AttachShown | null) => setAttachState((was) => (next && sameShown(was, next) ? was : next));
  /** The attachment points to show with an end at `at` (on board), and the one it would join. */
  const attachAt = (at: Point, hot: Attachment | null, except: ObjectId[] = []): AttachShown => {
    const zoom = state.current.view.s;
    return { ids: objectsNear(latest.current.document, at, SHOW_POINTS_PX / zoom, except), hot, zoom };
  };
  // Text and equations are boxed from measurements that are only right once the fonts have loaded: when
  // they do, the boxes are measured again and what's drawn from them is drawn again.
  const [fontsVersion, setFontsVersion] = useState(0);
  useEffect(() => {
    const fonts = typeof document === "undefined" ? undefined : document.fonts;
    if (!fonts) return;
    const refresh = () => {
      forgetMeasuredBoxes();
      setFontsVersion((v) => v + 1);
    };
    if (fonts.status !== "loaded") void fonts.ready.then(refresh);
    fonts.addEventListener?.("loadingdone", refresh);
    return () => fonts.removeEventListener?.("loadingdone", refresh);
  }, []);
  const shown = useMemo(() => {
    // A table whose y column is filled from its graph is drawn with those values.
    let doc = withFilledTables(props.document);
    if (fontsVersion) {
      const objects = { ...doc.objects };
      for (const id of Object.keys(objects)) {
        const o = objects[id];
        if (o && (o.type === "text" || o.type === "equation")) objects[id] = { ...o } as typeof o;
      }
      doc = { ...doc, objects };
    }
    if (live) doc = { ...doc, objects: { ...doc.objects, [live.id]: live } };
    if (liveGroup)
      doc = { ...doc, objects: { ...doc.objects, ...Object.fromEntries(liveGroup.map((o) => [o.id, o])) } };
    // Lines joined to what's being resized or turned follow it live (the owner's request).
    const lines =
      following?.doc === props.document
        ? following.lines
        : live
          ? followingLines(props.document, doc, new Set([live.id]))
          : null;
    if (lines) doc = { ...doc, objects: { ...doc.objects, ...lines } };
    return doc;
  }, [live, liveGroup, following, props.document, fontsVersion]);
  // What a resize or turn in progress leaves, for the wires and points to follow in real time (T38).
  useEffect(() => {
    const objects: Record<ObjectId, DocObject> = {
      ...(live ? { [live.id]: live } : {}),
      ...Object.fromEntries((liveGroup ?? []).map((o) => [o.id, o])),
    };
    if (Object.keys(objects).length) queueLive({ base: props.document, objects });
    else if (useLiveDrag.getState().objects) queueLive({ objects: null });
  }, [live, liveGroup, props.document]);
  // The board's grid (the right-click menu, Ctrl + '): a pattern in screen pixels, moved and sized with the view.
  const gridId = `mc-grid-${useId().replace(/[^\w-]/g, "")}`;
  const gridPattern = useRef<SVGPatternElement>(null);
  const drawGrid = useRef(() => {
    const pattern = gridPattern.current;
    if (!pattern) return;
    const { tx, ty, s } = state.current.view;
    // Every GRID_STEP board units, or every five of them when that's too close together on screen.
    const step = GRID_STEP * s >= GRID_MIN_GAP ? GRID_STEP * s : GRID_STEP * 5 * s;
    const n = (v: number) => String(Math.round(v * 100) / 100);
    pattern.setAttribute("width", n(step));
    pattern.setAttribute("height", n(step));
    pattern.setAttribute("x", n(tx % step));
    pattern.setAttribute("y", n(ty % step));
    pattern.firstElementChild?.setAttribute("d", `M ${n(step)} 0 L 0 0 0 ${n(step)}`);
  });
  useEffect(() => {
    if (props.grid) drawGrid.current();
  }, [props.grid]);

  // What's drawn above the HTML layer (equations, graphs, text with formulas): everything after the topmost of them.
  // The locked background (step D2) is drawn first, under everything, and nothing in it is reachable.
  const { drawn, backdropIds } = useMemo(() => {
    const back = props.backdrop;
    if (!back || back.order.length === 0) return { drawn: shown, backdropIds: undefined };
    return {
      drawn: { ...shown, objects: { ...back.objects, ...shown.objects }, order: [...back.order, ...shown.order] },
      backdropIds: new Set(back.order),
    };
  }, [shown, props.backdrop]);
  const aboveMath = useMemo(() => drawnAboveMath(drawn), [drawn]);
  /** The document as drawn (with the live object), for the selection's outline and handles. */
  const shownDoc = useRef(shown);
  /** Drops a shape being drawn (Escape, another tool); set by the gesture effect. */
  const cancelDrawing = useRef(() => {});
  const selectBox = useRef<SVGRectElement>(null);
  // Callbacks change identity every render; read the latest ones from a ref.
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });
  // The math layer's callbacks, the same every render so its objects aren't drawn again for nothing.
  // The right-click menu (1.8's board-only part), where it opened and what had the focus then.
  const [menu, setMenu] = useState<{
    x: number;
    y: number;
    from: HTMLElement | SVGElement | null;
    /** The board's region, where the menu goes (ContextMenu's `container`). */
    region: Element | null;
  } | null>(null);
  // What a copy as picture said, shown for a moment over the board (and announced).
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);
  /** Copies the selection (or, with nothing selected, the whole board) as a PNG picture or SVG code. */
  const copyPicture = useRef((kind: PictureKind) => {
    const el = board.current;
    const svg = el?.querySelector<SVGSVGElement>(".mc-board-svg");
    if (!el || !svg) return;
    const { document: doc, selection } = latest.current;
    const objects = copiedObjects(doc, selection);
    if (!objects.length) return;
    const what = selection.some((id) => doc.objects[id]) ? "selection" : "canvas";
    const picture = boardPicture(objects, svg, el).then((p) => {
      if (!p) throw new Error("Nothing to copy.");
      return p;
    });
    const done = (text: string) => {
      setNotice(text);
      announce(text);
    };
    copyToClipboard(kind, picture, window.devicePixelRatio || 1).then(
      () => done(`Copied ${what} to clipboard as ${kind.toUpperCase()}`),
      (error: unknown) => {
        console.error(error);
        done("Couldn't copy to clipboard.");
      },
    );
  });
  // The style Copy styles took, for Paste styles (kept while the board is open, as Excalidraw keeps it).
  const [copiedStyle, setCopiedStyle] = useState<ObjectStyle | null>(null);
  const copiedStyleNow = useRef<ObjectStyle | null>(null);
  useEffect(() => {
    copiedStyleNow.current = copiedStyle;
  }, [copiedStyle]);
  /** Puts copies of objects on the board, selected (Paste, Duplicate). */
  const addCopies = useRef((objects: readonly DocObject[], offset?: number) => {
    // A copy of a grid math block sits on the box grid, clear of every block (the copies of one paste keep apart too).
    const placed: DocObject[] = [];
    const copies = pasteCopies(objects, offset).map((copy) => {
      if (copy.type !== "gridMath") return copy;
      const others = [
        ...otherBlocks(latest.current.document, new Set()),
        ...placed.map((p) => gridMathRect(p as GridMath)),
      ];
      const at = clearPosition(gridMathSize(copy), copy.box, snapToBoxGrid(copy.box, copy.position), others);
      const next = { ...copy, position: at };
      placed.push(next);
      return next;
    });
    if (!copies.length) return;
    latest.current.onChanges(copies.map((object) => ({ kind: "add", object })));
    latest.current.onSelectionChange(
      copies.map((o) => o.id),
      { quiet: true },
    );
  });
  /**
   * Does what the right-click menu or its shortcut asked (the owner's request, 30 November 2026: everything
   * Excalidraw's menu does). Each change is one undo step; locked objects are left as they are.
   */
  const boardAction = useRef((action: BoardAction) => {
    const { document: doc, selection } = latest.current;
    const chosen = selection.filter((id) => objectOf(doc, id));
    const apply = (changes: readonly CanvasChange[]) => {
      if (changes.length) latest.current.onChanges(changes);
    };
    const locked = () => announce("It's locked. Unlock it first (Ctrl + Shift + L).");
    switch (action) {
      case "copy":
      case "cut": {
        if (!chosen.length) return;
        const objects = copiedObjects(doc, chosen);
        void navigator.clipboard?.writeText(clipboardText(objects)).catch((error: unknown) => console.warn(error));
        if (action === "copy") announce(`Copied ${objects.length === 1 ? "1 object" : `${objects.length} objects`}`);
        else {
          const cut = unlockedIds(doc, chosen);
          if (cut.length) apply(cut.map((id) => ({ kind: "delete", id })));
          else locked();
        }
        return;
      }
      case "paste": {
        // Read from the clipboard, which the browser may ask about first; Ctrl + V needs no asking.
        const read = navigator.clipboard?.readText?.();
        if (!read) {
          announce("Press Ctrl + V to paste here.");
          return;
        }
        read.then(
          (text) => {
            const copied = readClipboard(text);
            if (copied.length) addCopies.current(copied);
            else announce("There's nothing copied from the board to paste. Pictures paste with Ctrl + V.");
          },
          () => announce("The browser didn't allow reading the clipboard. Press Ctrl + V to paste here."),
        );
        return;
      }
      case "png":
      case "svg":
        copyPicture.current(action);
        return;
      case "copyStyles": {
        const first = chosen.length ? objectOf(doc, chosen[0]!) : undefined;
        if (!first) return;
        setCopiedStyle({ ...first.style });
        announce(`Copied the style of ${displayName(first)}`);
        return;
      }
      case "pasteStyles":
        if (copiedStyleNow.current) apply(pasteStyleChanges(doc, chosen, copiedStyleNow.current));
        return;
      case "link":
        if (chosen.length === 1 && objectOf(doc, chosen[0]!) && canLink(objectOf(doc, chosen[0]!)!))
          latest.current.onEditLink?.(chosen[0]!);
        else announce("Select one text, shape, drawing or picture to give it a link.");
        return;
      case "linkGraph":
        if (chosen.length === 1 && objectOf(doc, chosen[0]!)?.type === "table")
          latest.current.onLinkGraph?.(chosen[0]!);
        else announce("Select one table to link it to a graph.");
        return;
      case "linkFunction": {
        const picked = chosen.map((id) => objectOf(doc, id)).filter(Boolean);
        const equation = picked.find((o) => o?.type === "equation" || o?.type === "system");
        const graph = picked.find((o) => o?.type === "graph");
        if (picked.length === 2 && equation && graph) latest.current.onLinkFunction?.(equation.id, graph.id);
        else announce("Select one equation and one graph to link the equation to the graph.");
        return;
      }
      case "unlinkGraph": {
        const only = chosen.length === 1 ? objectOf(doc, chosen[0]!) : undefined;
        if (only?.type === "table" || only?.type === "equation") latest.current.onUnlinkGraph?.(only.id);
        return;
      }
      case "wrap": {
        const loose = unlockedIds(doc, chosen).filter((id) => objectOf(doc, id)?.type !== "frame");
        if (loose.length) latest.current.onWrapInFrame?.(loose);
        return;
      }
      case "emptyFrame":
        if (chosen.length === 1 && objectOf(doc, chosen[0]!)?.type === "frame")
          latest.current.onEmptyFrame?.(chosen[0]!);
        return;
      case "forward":
      case "backward":
      case "front":
      case "back": {
        const change = reorderChange(doc, chosen, action);
        if (change) apply([change]);
        return;
      }
      case "flipHorizontal":
      case "flipVertical":
        apply(flipChanges(doc, chosen, action === "flipHorizontal" ? "horizontal" : "vertical"));
        return;
      case "duplicate": {
        const free = unlockedIds(doc, chosen);
        if (free.length) addCopies.current(copiedObjects(doc, free), DUPLICATE_OFFSET);
        else if (chosen.length) locked();
        return;
      }
      case "lock":
        apply(lockChanges(doc, chosen));
        return;
      case "moveLeft":
      case "moveRight":
      case "moveUp":
      case "moveDown":
      case "bigger":
      case "smaller": {
        if (!chosen.length) return;
        const free = unlockedIds(doc, chosen);
        if (!free.length) return locked();
        const changes = stepChanges(doc, free, action, Boolean(latest.current.snapToGrid && latest.current.grid));
        // A run of taps is one undo step, as a run of arrow keys is.
        if (changes.length) latest.current.onChanges(changes, { coalesce: `step:${action}:${free.join(",")}` });
        announce(changes.length ? STEP_LABELS[action].done : "It can't go any further that way.");
        return;
      }
      case "delete": {
        const doomed = unlockedIds(doc, chosen);
        if (doomed.length) apply(doomed.map((id) => ({ kind: "delete", id })));
        else if (chosen.length) locked();
        return;
      }
      case "selectAll": {
        // With the Select tool, so what's selected can be moved straight away (the owner's request).
        const el = board.current;
        if (state.current.tool !== "select") {
          cancelDrawing.current();
          state.current.tool = "select";
          if (el) el.dataset.tool = "select";
          latest.current.onToolChange("select");
        }
        const all = unlockedIds(doc, doc.order);
        if (all.length) latest.current.onSelectionChange(all);
        return;
      }
      case "grid":
        latest.current.onGridChange?.(!latest.current.grid);
        return;
      case "snapToGrid": {
        const on = !latest.current.snapToGrid;
        latest.current.onSnapToGridChange?.(on);
        announce(
          on
            ? latest.current.grid
              ? "Snap to grid on"
              : "Snap to grid on. It works while the grid is shown."
            : "Snap to grid off",
        );
        return;
      }
      case "bold":
      case "italic":
      case "underline":
        apply(textStyleChanges(doc, chosen, action));
        return;
      case "geometryGrid": {
        const change = chosen.length === 1 ? geometryGridChange(doc, chosen[0]!) : null;
        if (change) apply([change]);
        return;
      }
      case "unlockAll":
        apply(unlockAllChanges(doc));
        return;
    }
  });
  // A table being edited in place (TableEditor), and what to do when it's done.
  const [tableEdit, setTableEdit] = useState<ObjectId | null>(null);
  /** A change made in the table editor: into the board at once, so it can be undone while still editing. */
  const changeTable = (id: ObjectId, cells: Cells, coalesce?: string) => {
    const table = objectOf(latest.current.document, id);
    if (table?.type !== "table" || sameCells(cells, table.cells)) return;
    latest.current.onChanges(
      [{ kind: "update", id, patch: { cells: cells.map((r) => [...r]), size: sizeFor(table, cells) } }],
      coalesce ? { coalesce } : undefined,
    );
  };
  const finishTableEdit = (id: ObjectId) => {
    setTableEdit(null);
    // Back to the board, on the table, unless the focus has gone somewhere else on purpose.
    requestAnimationFrame(() => {
      const root = board.current;
      const active = document.activeElement;
      // Not if another table or text has been opened meanwhile: taking the focus from it would close it.
      if (!root || editing.current || root.querySelector(".mc-table-editor")) return;
      if (active && active !== document.body && !root.contains(active)) return;
      root
        .querySelector<SVGGElement>(`.mc-objects > [data-object-id="${CSS.escape(id)}"]`)
        ?.focus({ preventScroll: true });
    });
  };
  // Grid math (Track P): the block being written in and its box. A block not yet on the board (a click on an empty box,
  // until the first thing is typed) is `draft`. `n` tells one writing session from the next, so the end of an old one
  // (its field losing focus a frame after a click) can't end a new one.
  const [gridEdit, setGridEdit] = useState<GridEdit | null>(null);
  const gridEditRef = useRef(gridEdit);
  const gridSessions = useRef(0);
  const gridBlock: GridMath | null = (() => {
    if (!gridEdit) return null;
    const stored = objectOf(props.document, gridEdit.id);
    if (stored?.type === "gridMath") return stored;
    return gridEdit.draft ?? null;
  })();
  // The box being read aloud (decision 12) follows the word being said, in a block whose words are in what is read.
  const gridReading = useGridEditing((s) => s.reading);
  const saying = useReading((s) => s.speaking);
  const sayingText = useReading((s) => s.text);
  const sayingWord = useReading((s) => s.wordStart);
  const gridBlocks = useMemo(
    () =>
      props.document.order
        .map((id) => objectOf(props.document, id))
        .filter((o): o is GridMath => o?.type === "gridMath"),
    [props.document],
  );
  useEffect(() => {
    const now = saying && gridBlocks.length ? boxBeingRead(gridBlocks, sayingText, sayingWord) : null;
    const was = useGridEditing.getState().reading;
    if (now?.id !== was?.id || now?.cellId !== was?.cellId) setGridReading(now);
  }, [saying, sayingText, sayingWord, gridBlocks]);
  const readBlock = gridReading ? (gridBlocks.find((b) => b.id === gridReading.id) ?? null) : null;
  // The box-sized grid while writing in boxes: the Grid math tool is chosen, or a block is being written in.
  const boxGrid = gridBlock
    ? gridBlock.box
    : props.gridMathTool
      ? boxFor(rememberedTextSize("equation", DEFAULT_GRID_MATH_FONT_SIZE))
      : null;
  const boxGridId = `mc-box-grid-${useId().replace(/[^\w-]/g, "")}`;
  const boxPattern = useRef<SVGPatternElement>(null);
  const boxGridSize = useRef(boxGrid);
  useEffect(() => {
    boxGridSize.current = boxGrid;
  });
  const drawBoxGrid = useRef(() => {
    const pattern = boxPattern.current;
    const box = boxGridSize.current;
    if (!pattern || !box) return;
    const { tx, ty, s } = state.current.view;
    const w = box.width * s;
    const h = box.height * s;
    const n = (v: number) => String(Math.round(v * 100) / 100);
    pattern.setAttribute("width", n(w));
    pattern.setAttribute("height", n(h));
    pattern.setAttribute("x", n(tx % w));
    pattern.setAttribute("y", n(ty % h));
    pattern.firstElementChild?.setAttribute("d", `M ${n(w)} 0 L 0 0 0 ${n(h)}`);
  });
  useEffect(() => {
    drawBoxGrid.current();
  }, [boxGrid?.width, boxGrid?.height]);
  /** Ends a writing session on `block`: its trailing empty boxes go, and a block with nothing in it is not kept. */
  const settleGrid = useRef((id: ObjectId) => {
    const stored = objectOf(latest.current.document, id);
    if (stored?.type !== "gridMath") return;
    const tidy = tidied(stored);
    if (tidy === null) latest.current.onChanges([{ kind: "delete", id }]);
    else if (tidy !== stored) latest.current.onChanges([{ kind: "update", id, patch: { gridRows: tidy.gridRows } }]);
  });
  // Moving terms (P4): picking one up, dragging one, and what is said to the grid (useGridMoves).
  const gridMovesRef = useRef<ReturnType<typeof useGridMoves> | null>(null);
  /** Starts writing in a block's box, or at a point on the board (a new block if no block is there). */
  const startGridEdit = useRef((target: { id: ObjectId; row?: number; index?: number } | { at: Point }) => {
    const { document: doc } = latest.current;
    // A click somewhere else while a term is picked up puts it back.
    if (gridMovesRef.current?.carry) gridMovesRef.current.cancel(false);
    const before = gridEditRef.current;
    const n = ++gridSessions.current;
    let next: NonNullable<typeof gridEdit> | null = null;
    if ("id" in target) {
      const block = objectOf(doc, target.id);
      if (block?.type !== "gridMath" || block.locked) return false;
      const last = block.gridRows.length - 1;
      const row = Math.min(target.row ?? last, last);
      next = { n, id: block.id, row, index: target.index ?? block.gridRows[row]!.cells.length };
    } else {
      for (const id of [...doc.order].reverse()) {
        const o = objectOf(doc, id);
        if (o?.type !== "gridMath" || o.locked || o.onBackground) continue;
        const hit = cellAtPoint(o, { x: target.at.x - o.position.x, y: target.at.y - o.position.y });
        if (hit) {
          next = { n, id, row: hit.row, index: hit.index };
          break;
        }
      }
      if (!next) {
        const box = boxFor(rememberedTextSize("equation", DEFAULT_GRID_MATH_FONT_SIZE));
        const spot = boxAt(box, target.at);
        const made = createGridMath({
          position: boxCorner(box, spot.col, spot.row),
          box,
          stroke: state.current.drawingStyle.stroke,
        });
        const position = clearPosition(gridMathSize(made), box, made.position, otherBlocks(doc, new Set()));
        const draft = { ...made, position };
        next = { n, id: draft.id, row: 0, index: 0, draft };
      }
    }
    if (before && before.id !== next.id) settleGrid.current(before.id);
    gridEditRef.current = next;
    setGridEdit(next);
    if (!next.draft) latest.current.onSelectionChange([next.id], { quiet: true });
    return true;
  });
  /** A change made in the grid editor: into the board at once (a new block is added by its first writing). */
  const changeGrid = (next: GridMath, coalesce: string): boolean => {
    const { document: doc } = latest.current;
    // A block can't grow into another: the change is refused and the writing goes back to what it was.
    if (touchesOthers(doc, next)) {
      announce("There is no room here. Move the other block, or this one.");
      return false;
    }
    const edit = gridEditRef.current;
    if (edit?.draft && !edit.added && edit.id === next.id) {
      // The first writing in a new block adds it; the writing after it (which may come before the board has drawn
      // the block) changes it.
      gridEditRef.current = { ...edit, draft: next, added: true };
      setGridEdit(gridEditRef.current);
      latest.current.onChanges([{ kind: "add", object: next }]);
      latest.current.onSelectionChange([next.id], { quiet: true });
      return true;
    }
    if (edit?.draft && edit.id === next.id) {
      gridEditRef.current = { ...edit, draft: next };
      setGridEdit(gridEditRef.current);
    }
    latest.current.onChanges([{ kind: "update", id: next.id, patch: { gridRows: next.gridRows } }], { coalesce });
    return true;
  };
  const moveGridAt = (to: CellRef, say = true) => {
    const was = gridEditRef.current;
    if (!was) return;
    // The ref first: the next keystroke may arrive before the board has drawn this one.
    const moved = { ...was, row: to.row, index: to.index };
    gridEditRef.current = moved;
    setGridEdit(moved);
    if (!say) return;
    // Arrows, Tab and Space say each box (decision 12): "2 x, box 1, row 1".
    const stored = objectOf(latest.current.document, was.id);
    const block = stored?.type === "gridMath" ? stored : was.draft;
    const cell = block?.gridRows[to.row]?.cells[to.index];
    // A moment later, so it is not covered by the "Changed Grid math" the typing before it makes.
    const words = `${(cell && cellSpeech(cell)) || "Empty box"}, box ${to.index + 1}, row ${to.row + 1}`;
    window.setTimeout(() => {
      const now = gridEditRef.current;
      if (now && now.row === to.row && now.index === to.index) announce(words);
    }, 150);
  };
  const finishGridEdit = (n: number, byKeyboard: boolean) => {
    const edit = gridEditRef.current;
    if (!edit || edit.n !== n) return;
    gridEditRef.current = null;
    setGridEdit(null);
    setGridEditing(null);
    settleGrid.current(edit.id);
    requestAnimationFrame(() => {
      const root = board.current;
      const active = document.activeElement;
      // Not if writing has begun again meanwhile (a click in another box), which has the focus now.
      if (!root || gridEditRef.current || root.querySelector(".mc-grid-editor")) return;
      if (active && active !== document.body && !root.contains(active) && !byKeyboard) return;
      const group = root.querySelector<SVGGElement>(`.mc-objects > [data-object-id="${CSS.escape(edit.id)}"]`);
      (group ?? root).focus({ preventScroll: true });
    });
  };
  const gridMoves = useGridMoves({
    document: () => latest.current.document,
    selection: () => latest.current.selection,
    tool: () => state.current.tool,
    editRef: gridEditRef,
    changeGrid,
    moveGridAt,
    openSession: (edit) => {
      const before = gridEditRef.current;
      const next: GridEdit = { ...edit, n: ++gridSessions.current };
      if (before && before.id !== next.id) settleGrid.current(before.id);
      gridEditRef.current = next;
      setGridEdit(next);
      latest.current.onSelectionChange([next.id], { quiet: true });
    },
    addBlock: (block) => {
      if (touchesOthers(latest.current.document, block)) return false;
      latest.current.onChanges([{ kind: "add", object: block }]);
      latest.current.onSelectionChange([block.id], { quiet: true });
      return true;
    },
    center: () => {
      const size = viewport.current?.size() ?? { width: 0, height: 0 };
      return toScene(state.current.view, { x: size.width / 2, y: size.height / 2 });
    },
    stroke: () => state.current.drawingStyle.stroke,
    focusBlock: (id) =>
      requestAnimationFrame(() =>
        board.current
          ?.querySelector<SVGGElement>(`.mc-objects > [data-object-id="${CSS.escape(id)}"]`)
          ?.focus({ preventScroll: true }),
      ),
  });
  useLayoutEffect(() => {
    gridMovesRef.current = gridMoves;
  });
  const dragBlock = gridMoves.drag ? objectOf(props.document, gridMoves.drag.id) : undefined;
  const carried = gridMoves.carry ? objectOf(props.document, gridMoves.carry.id) : undefined;
  const carryBlock = carried?.type === "gridMath" ? carried : null;
  // Text being edited in place (step 13), and the object it's for.
  const [textEdit, setTextEdit] = useState<TextEdit | null>(null);
  const editing = useRef<TextEdit | null>(null);
  // The key hint at the top follows what's being edited.
  const editingKind = tableEdit
    ? "table"
    : gridMoves.carry
      ? "gridMove"
      : gridEdit
        ? "gridMath"
        : textEdit
          ? textEdit.kind === "note"
            ? "note"
            : "text"
          : null;
  useEffect(() => {
    latest.current.onEditingChange?.(editingKind);
  }, [editingKind]);
  /** Starts editing a text object's text or a shape's, in place (Enter, a double-click), or new text at a point. */
  const startTextEdit = useRef((id: ObjectId | null, at?: Point, width?: number, formula?: number) => {
    const { document: doc } = latest.current;
    let edit: TextEdit | null = null;
    const obj = id ? objectOf(doc, id) : undefined;
    // Grid math is written in its boxes (GridMathEditor).
    if (obj?.type === "gridMath") return startGridEdit.current({ id: obj.id });
    // A table's cells are edited in place in a grid of fields (TableEditor).
    if (obj?.type === "table") {
      if (obj.locked) return false;
      setTableEdit(obj.id);
      return true;
    }
    if (!id && at) {
      const style = state.current.drawingStyle;
      edit = {
        id: null,
        kind: "text",
        at,
        fontSize: rememberedTextSize("text", DEFAULT_FONT_SIZE),
        color: style.stroke ?? DEFAULT_STYLE.stroke,
        rotation: 0,
        value: "",
        name: "New text",
        ...(width ? { width } : {}),
      };
    } else if (obj?.type === "text") {
      edit = {
        id: obj.id,
        kind: "text",
        at: obj.position,
        fontSize: obj.fontSize,
        color: obj.style.stroke,
        rotation: obj.rotation,
        value: obj.text,
        name: `Text of ${displayName(obj)}`,
        width: obj.width,
        bold: obj.bold,
        italic: obj.italic,
        underline: obj.underline,
        ...(formula !== undefined ? { formula } : {}),
      };
    } else if (obj?.type === "note") {
      // Written inside the card, from its top left corner, wrapped as the card wraps it.
      const { width, padding } = noteLayout(obj);
      edit = {
        id: obj.id,
        kind: "note",
        at: pointOnBoard(obj, { x: padding, y: padding }),
        fontSize: obj.fontSize,
        color: obj.style.stroke,
        width: width - padding * 2,
        rotation: obj.rotation,
        value: obj.text,
        name: `Text of ${displayName(obj)}`,
      };
    } else if (obj?.type === "shape") {
      const line = obj.kind === "line" || obj.kind === "arrow";
      const local = line ? midpointAlong(obj.points) : { x: obj.size.width / 2, y: obj.size.height / 2 };
      const turned = rotatePoint(local, rotationCenter(obj), obj.rotation);
      edit = {
        id: obj.id,
        kind: "label",
        at: { x: obj.position.x + turned.x, y: obj.position.y + turned.y },
        fontSize: labelFontSize(obj),
        color: obj.style.stroke,
        width: line ? Math.max(120, obj.size.width) : labelWidth(obj.kind, obj.size.width, labelFontSize(obj)),
        rotation: obj.rotation,
        value: obj.text,
        name: `Text in ${displayName(obj)}`,
      };
    } else if (obj?.type === "frame") {
      edit = {
        id: obj.id,
        kind: "name",
        at: { x: obj.position.x, y: obj.position.y - FRAME_NAME_GAP },
        fontSize: FRAME_NAME_SIZE,
        color: DEFAULT_STYLE.stroke,
        rotation: 0,
        value: obj.label,
        name: `Name of ${displayName(obj)}`,
      };
    }
    if (!edit) return false;
    editing.current = edit;
    setTextEdit(edit);
    return true;
  });
  /** Finishes the edit: new text is added (selected, back on Select), a change made, emptied text removed. */
  /** Ctrl + B, I or U while typing text: the whole text bold, italic or underlined, as it'll be saved. */
  const styleTextEdit = useRef((key: "bold" | "italic" | "underline") => {
    const edit = editing.current;
    if (!edit || edit.kind !== "text") return;
    const on = !edit[key];
    const next = { ...edit, [key]: on };
    editing.current = next;
    setTextEdit(next);
    if (edit.id) latest.current.onChanges([{ kind: "update", id: edit.id, patch: { [key]: on } }]);
    announce(`${key === "bold" ? "Bold" : key === "italic" ? "Italic" : "Underline"} ${on ? "on" : "off"}`);
  });
  const finishTextEdit = useRef((value: string) => {
    const edit = editing.current;
    if (!edit) return;
    editing.current = null;
    setTextEdit(null);
    const { document: doc } = latest.current;
    const s = state.current;
    let focusId: ObjectId | null = edit.id;
    if (!edit.id) {
      if (value.trim()) {
        const text = {
          ...createText({ text: value, position: edit.at, fontSize: edit.fontSize }),
          ...(edit.width ? { width: edit.width } : {}),
          ...(edit.bold ? { bold: true } : {}),
          ...(edit.italic ? { italic: true } : {}),
          ...(edit.underline ? { underline: true } : {}),
          style: { ...DEFAULT_STYLE, ...s.drawingStyle, fill: null },
        };
        s.tool = "select";
        if (board.current) board.current.dataset.tool = "select";
        latest.current.onToolChange("select");
        latest.current.onChanges([{ kind: "add", object: text }]);
        latest.current.onSelectionChange([text.id], { quiet: true });
        focusId = text.id;
      }
    } else {
      const obj = objectOf(doc, edit.id);
      if (obj?.type === "frame") {
        const label = value.replace(/\s+/g, " ").trim();
        if (label !== obj.label) latest.current.onChanges([{ kind: "update", id: obj.id, patch: { label } }]);
      } else if (obj?.type === "text" && !value.trim()) {
        latest.current.onChanges([{ kind: "delete", id: obj.id }]);
        focusId = null;
      } else if (obj && "text" in obj && obj.text !== value) {
        latest.current.onChanges([{ kind: "update", id: obj.id, patch: { text: value } }]);
      }
    }
    // Back to the board, on what was edited, so its keys go on working; not if another edit has started
    // meanwhile (Enter again straight away), whose editor taking the focus away would close.
    requestAnimationFrame(() => {
      const root = board.current;
      if (
        !root ||
        editing.current ||
        (document.activeElement && document.activeElement !== document.body && !root.contains(document.activeElement))
      )
        return;
      const target = focusId
        ? root.querySelector<SVGGElement>(`.mc-objects > [data-object-id="${CSS.escape(focusId)}"]`)
        : null;
      (target ?? root).focus({ preventScroll: true });
    });
  });
  // The text being edited isn't drawn under its field.
  useEffect(() => {
    const root = board.current;
    if (!root) return;
    root
      .querySelectorAll(".mc-objects > [data-editing], .mc-board-html > .mc-text-math[data-editing]")
      .forEach((g) => g.removeAttribute("data-editing"));
    if (textEdit?.id) {
      const sel = `[data-object-id="${CSS.escape(textEdit.id)}"]`;
      // Its drawing, and its formulas in the HTML layer.
      root.querySelector(`.mc-objects > ${sel}`)?.setAttribute("data-editing", "");
      root.querySelector(`.mc-board-html > .mc-text-math${sel}`)?.setAttribute("data-editing", "");
    }
  }, [textEdit, props.document]);

  // The shape being drawn (step 11), shown in canvas units over the drawing until it's added.
  const [draft, setDraft] = useState<DocObject | null>(null);
  const [mathCallbacks] = useState(() => ({
    onEdit: (id: ObjectId, patch: ObjectPatch) => latest.current.onChanges([{ kind: "update", id, patch }]),
    onSetParameter: (id: ObjectId, name: string, value: number) => latest.current.onSetParameter?.(id, name, value),
    onTypeParameter: (id: ObjectId, name: string, value: number) => latest.current.onTypeParameter?.(id, name, value),
  }));

  // The view and what's been drawn and reported of it. `view` is always current, so the controller's
  // conversions straight after a zoom see it; the DOM catches up on the next frame.
  const state = useRef({
    view: INITIAL_VIEWPORT as Viewport,
    drawn: null as Viewport | null,
    reportedZoom: 1,
    frame: 0,
    /** The view before zoomToObject, for restoreView, and the animation frame moving it. */
    focusFrom: null as Viewport | null,
    focusFrame: 0,
    tool: "select" as CanvasTool,
    /** The drawing style new objects will take (used from step 11, when shapes are drawn). */
    drawingStyle: {} as Partial<ObjectStyle>,
    /** The object that has the keyboard focus (itself or something inside it), if any. */
    focused: null as ObjectId | null,
    /** The next focus selects without announcing it (the object next to one just deleted). */
    quietFocus: false,
  });

  /**
   * Draws the focus ring around the focused object, in screen pixels, or hides it. The ring is the
   * design system's: `--mc-focus-width` wide in `focus`, `--mc-focus-offset` outside the object, at
   * every zoom, turned with the object.
   */
  const drawRing = useRef(() => {
    const el = ring.current;
    const s = state.current;
    // The object as it's drawn now, so the ring follows a live resize or move too.
    const obj = s.focused
      ? (shownDoc.current.objects[s.focused] ?? latest.current.document.objects[s.focused])
      : undefined;
    if (!el) return;
    if (!obj || !board.current || editing.current) {
      el.setAttribute("visibility", "hidden");
      return;
    }
    const style = getComputedStyle(board.current);
    const width = pixels(style.getPropertyValue("--mc-focus-width"), 3);
    const offset = pixels(style.getPropertyValue("--mc-focus-offset"), 2);
    const corners = focusRingCorners(obj, s.view, offset + width / 2);
    el.setAttribute("points", corners.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" "));
    el.setAttribute("visibility", "visible");
  });

  /**
   * Draws the selection's outline (step 8): an accent line just around each selected object, in screen
   * pixels, turned with it, inside the focus ring's gap. Redrawn on every pan, zoom, edit and selection.
   */
  const drawSelection = useRef(() => {
    const group = outlines.current;
    if (!group) return;
    const { selection } = latest.current;
    const doc = shownDoc.current;
    const view = state.current.view;
    // While text is typed in place only the editor's own outline shows its box.
    const ids = editing.current ? [] : selection.filter((id) => objectOf(doc, id));
    while (group.childElementCount > ids.length) group.lastElementChild!.remove();
    ids.forEach((id, i) => {
      let el = group.children[i] as SVGPolygonElement | undefined;
      if (!el) {
        el = document.createElementNS(SVG_NS, "polygon");
        el.setAttribute("class", "mc-selection-outline");
        group.append(el);
      }
      el.dataset.selectedId = id;
      const corners = focusRingCorners(objectOf(doc, id)!, view, 1);
      el.setAttribute("points", corners.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" "));
    });
    // Two or more selected: one box round all of them (their bounds together), as well as each one's own outline.
    const around = groupOutline.current;
    if (around) {
      const all = ids.length >= 2 ? boundsOfObjects(ids.map((id) => objectOf(doc, id)!)) : null;
      if (all) {
        // Drawn a little outside the objects' own outlines, turned with the view (board corners, then screen).
        const pad = 8;
        const [a, b, c, d] = boxCorners(all).map((p) => toScreen(view, p)) as [
          ScreenPoint,
          ScreenPoint,
          ScreenPoint,
          ScreenPoint,
        ];
        const corners = [
          { x: a.x - pad, y: a.y - pad },
          { x: b.x + pad, y: b.y - pad },
          { x: c.x + pad, y: c.y + pad },
          { x: d.x - pad, y: d.y + pad },
        ];
        around.setAttribute("points", corners.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" "));
        around.setAttribute("visibility", "visible");
      } else around.setAttribute("visibility", "hidden");
    }
    if (ids.length === 1) drawHandles.current(objectOf(doc, ids[0]!)!);
    else {
      // Two or more that can be resized: one box round them with the corner handles (resized together).
      const box = resizesTogether(doc, ids) ? groupBox(resizableObjects(doc, ids)) : null;
      drawHandles.current(
        null,
        box ? groupHandleObject(box) : undefined,
        ids.length - resizableObjects(doc, ids).length,
      );
    }
  });

  /**
   * The resize and rotation handles of the one selected object (step 10), in screen pixels: a target of
   * `--mc-size-target` (the Button size's) round a small visible dot, at its corners, and one above it to
   * turn it.
   */
  const handleDragged = useRef(false);
  const drawHandles = useRef((single: DocObject | null, together?: DocObject, skipped = 0) => {
    const group = handles.current;
    const obj = single ?? together ?? null;
    if (!group) return;
    // A locked object has none: it can't be resized or turned until it's unlocked.
    if (!obj || !board.current || obj.locked || editing.current) {
      group.replaceChildren();
      return;
    }
    const target = targetSize(board.current);
    const whole = handleLayout(obj, state.current.view, target);
    // Resized together: the box's four corners only (no sides, no turning).
    const layout = together ? { ...whole, sides: [], rotate: null } : whole;
    let wanted: [string, ScreenPoint][] = [
      ...layout.corners.map((at, i): [string, ScreenPoint] => [String(i), at]),
      ...layout.points.map((at, i): [string, ScreenPoint] => [`p${i}`, at]),
      ...layout.sides.map((s): [string, ScreenPoint] => [s.side, s.at]),
      ...(layout.rotate ? [["rotate", layout.rotate] as [string, ScreenPoint]] : []),
    ];
    // While one is dragged, the same handles stay (a side handle doesn't come or go as the object grows), so
    // the one under the pointer stays the element it pressed.
    if (handleDragged.current) {
      const now = [...group.children].map((g) => (g as SVGGElement).dataset.boardHandle);
      const kept = wanted.filter(([name]) => now.includes(name));
      if (kept.length === now.length) wanted = kept;
    }
    // The same object's same handles (as during a resize): moved where they are, so the one being dragged
    // stays the element the pointer pressed.
    const existing = [...group.children] as SVGGElement[];
    if (
      existing.length === wanted.length &&
      existing.every((g, i) => g.dataset.objectHandle === obj.id && g.dataset.boardHandle === wanted[i]![0])
    ) {
      existing.forEach((g, i) => {
        const at = wanted[i]![1];
        g.setAttribute("transform", `translate(${at.x.toFixed(1)} ${at.y.toFixed(1)})`);
        g.querySelector(".mc-handle-target")?.setAttribute("r", String(target / 2));
      });
      return;
    }
    group.replaceChildren();
    const add = (name: string, at: ScreenPoint, label: string) => {
      const g = document.createElementNS(SVG_NS, "g");
      g.setAttribute("class", "mc-handle");
      g.dataset.boardHandle = name;
      g.dataset.objectHandle = obj.id;
      g.setAttribute("transform", `translate(${at.x.toFixed(1)} ${at.y.toFixed(1)})`);
      const hit = document.createElementNS(SVG_NS, "circle");
      hit.setAttribute("class", "mc-handle-target");
      hit.setAttribute("r", String(target / 2));
      // Resize and point handles are small squares, as the design draws them; the rotation handle a hollow circle.
      const dot = document.createElementNS(SVG_NS, name === "rotate" ? "circle" : "rect");
      dot.setAttribute("class", name === "rotate" ? "mc-handle-dot mc-handle-rotate" : "mc-handle-dot");
      const title = document.createElementNS(SVG_NS, "title");
      title.textContent = label;
      g.append(title, hit, dot);
      group.append(g);
    };
    layout.corners.forEach((at, i) =>
      add(
        String(i),
        at,
        together
          ? skipped
            ? "Drag to resize all together (locked ones stay as they are)"
            : "Drag to resize all together"
          : "Drag to resize",
      ),
    );
    layout.points.forEach((at, i) =>
      add(
        `p${i}`,
        at,
        i === 0
          ? "Drag to move its start"
          : i === layout.points.length - 1
            ? "Drag to move its end"
            : "Drag to move this point",
      ),
    );
    layout.sides.forEach((s) =>
      add(s.side, s.at, obj.type === "text" ? "Drag to change where its lines wrap" : "Drag to resize one way"),
    );
    if (layout.rotate) add("rotate", layout.rotate, "Drag to turn");
  });

  /**
   * A move's live preview (step 9): the moving objects' groups, their HTML in the math layer and their
   * outlines and ring shifted by (dx, dy) canvas units, without touching the document; cleared when the
   * moved document is drawn (or straight away if nothing changed).
   */
  const preview = useRef({
    ids: [] as ObjectId[],
    dx: 0,
    dy: 0,
    show(ids: readonly ObjectId[], dx: number, dy: number) {
      const root = board.current;
      if (!root) return;
      // The wires, connection points and labels follow in real time too (T20, T38): drawn from this shift, once a frame.
      queueLive({ base: latest.current.document, move: { ids: [...ids], dx, dy } });
      this.ids = [...ids];
      this.dx = dx;
      this.dy = dy;
      const s = state.current.view.s;
      for (const id of ids) {
        const sel = `[data-object-id="${CSS.escape(id)}"]`;
        root.querySelector(`.mc-objects > ${sel}`)?.setAttribute("transform", `translate(${dx} ${dy})`);
        const html = root.querySelector<HTMLElement>(`.mc-board-html > ${sel}`);
        if (html) html.style.translate = `${dx}px ${dy}px`;
      }
      const shift = `translate(${dx * s} ${dy * s})`;
      outlines.current?.setAttribute("transform", shift);
      if (state.current.focused && ids.includes(state.current.focused)) ring.current?.setAttribute("transform", shift);
    },
    clear() {
      const root = board.current;
      if (!root || !this.ids.length) return;
      queueLive({ move: null });
      for (const id of this.ids) {
        const sel = `[data-object-id="${CSS.escape(id)}"]`;
        root.querySelector(`.mc-objects > ${sel}`)?.removeAttribute("transform");
        const html = root.querySelector<HTMLElement>(`.mc-board-html > ${sel}`);
        if (html) html.style.translate = "";
      }
      outlines.current?.removeAttribute("transform");
      ring.current?.removeAttribute("transform");
      this.ids = [];
      this.dx = 0;
      this.dy = 0;
    },
  });

  // The view as one object, shared by the gestures and the controller.
  const viewport = useRef<{
    set(next: Viewport): void;
    local(clientX: number, clientY: number): ScreenPoint;
    size(): { width: number; height: number };
    wheel(event: WheelEvent): void;
  }>(null);

  useEffect(() => {
    const s = state.current;
    const draw = () => {
      s.frame = 0;
      const view = s.view;
      if (!s.drawn || !sameView(s.drawn, view)) {
        viewLayer.current?.setAttribute("transform", viewTransform(view));
        drawGrid.current();
        drawBoxGrid.current();
        topViewLayer.current?.setAttribute("transform", viewTransform(view));
        chromeViewLayer.current?.setAttribute("transform", viewTransform(view));
        for (const layer of [wireLayer.current, htmlLayer.current, htmlTopLayer.current]) {
          if (!layer) continue;
          layer.style.transform = `translate(${view.tx}px, ${view.ty}px) scale(${view.s})`;
          layer.style.setProperty("--mc-zoom", String(view.s));
        }
        s.drawn = view;
        if (s.focused) drawRing.current();
        drawSelection.current();
      }
      if (view.s !== s.reportedZoom) {
        s.reportedZoom = view.s;
        // The function labels' connection points sit a screen distance from their boxes: the zoom sets the board distance.
        setLabelZoom(view.s);
        useLiveDrag.setState({ zoom: view.s });
        latest.current.onZoomChange(view.s);
      }
    };
    const rect = () => board.current?.getBoundingClientRect() ?? { left: 0, top: 0, width: 0, height: 0 };
    const api = {
      set(next: Viewport) {
        if (sameView(next, s.view)) return;
        s.view = next;
        if (!s.frame) s.frame = requestAnimationFrame(draw);
      },
      local(clientX: number, clientY: number) {
        const r = rect();
        return { x: clientX - r.left, y: clientY - r.top };
      },
      size() {
        const r = rect();
        return { width: r.width, height: r.height };
      },
      wheel(event: WheelEvent) {
        api.set(applyWheel(s.view, wheelInput(event), api.local(event.clientX, event.clientY), api.size().height));
      },
    };
    viewport.current = api;
    draw();
    latest.current.onZoomChange(s.view.s);
    latest.current.onReady?.();
    return () => {
      cancelAnimationFrame(s.frame);
      s.frame = 0;
      s.drawn = null;
    };
  }, []);

  // Pointer, wheel and key gestures, attached directly so the wheel can be stopped from scrolling the page.
  useEffect(() => {
    const el = board.current;
    const vp = viewport.current;
    if (!el || !vp) return;
    const s = state.current;
    const touches = new Map<number, ScreenPoint>();
    let drag: { id: number; last: ScreenPoint; start: ScreenPoint } | null = null;
    // A press on an object with Select (step 8), or a selection box dragged on the empty board, until the pointer comes up.
    let press: {
      id: number;
      object: ObjectId;
      shift: boolean;
      start: ScreenPoint;
      /** It was already the one selected object when pressed (a click then picks what's behind it). */
      alone?: boolean;
      /** Shift + pressed while selected: a click (not a drag) takes it out of the selection. */
      takeOut?: boolean;
      /**
       * A finger's press on an object doesn't select it yet: it does once the finger lifts without moving, or
       * starts dragging it. A second finger landing first (a pan or pinch that began over an object, the
       * owner's report from an iPhone) leaves the selection, and its bar, as they were.
       */
      deferred?: readonly ObjectId[];
      /** Where it was pressed on the board, so a move follows the pointer while the view moves under it. */
      startScene: Point;
      /** The pointer now, and Shift, for moving the view at the board's edge. */
      last?: ScreenPoint;
      shiftNow?: boolean;
      /** Alt, held: no snapping to the grid for this drag. */
      altNow?: boolean;
      /** The direction a Shift + drag chose, kept until the pointer lifts. */
      axis?: "x" | "y";
      /** Once it's past 4 px with the object selected: what moves, and by how much so far (canvas units). */
      moving?: {
        ids: ObjectId[];
        dx: number;
        dy: number;
        joined?: boolean;
        /** What's moving, as one box, and the boxes on screen it can line up with (aligning.ts). */
        box?: Box | null;
        others?: Box[];
      };
    } | null = null;
    let box: { id: number; start: ScreenPoint; shift: boolean } | null = null;
    // A shape being drawn (step 11): where it started, and a line's start after one tap (the second ends it).
    let drawing: {
      id: number;
      start: Point;
      startScreen: ScreenPoint;
      /** Grid math: a written box the press began on, which a drag takes to another place. */
      term?: { id: ObjectId; from: CellRef };
    } | null = null;
    let lineStart: Point | null = null;
    // A line being drawn: the attachment points its start and end are on, if any.
    let lineFrom: Attachment | null = null;
    let lineTo: Attachment | null = null;
    /** Where a line being drawn ends with the pointer at `to`: on an attachment point very near it, if there is one. */
    const lineEnd = (to: Point) => {
      const near = nearestAnchor(latest.current.document, to, ATTACH_REACH_PX / s.view.s);
      const hot = near ? { id: near.id, anchor: near.anchor } : null;
      setAttach(attachAt(to, hot));
      lineTo = hot;
      return near?.at ?? null;
    };
    // A pen stroke being drawn (step 12), and whether a stylus has drawn on this board yet.
    let stroke: { id: number; origin: Point; points: readonly Point[]; highlighter: boolean } | null = null;
    let stylusSeen = false;
    const drawingStyle = () => s.drawingStyle;
    /** Adds the drawn shape, selected, and goes back to Select, as the Excalidraw board does. */
    const finishShape = (start: Point, dragEnd: Point | null, even = false) => {
      const kind = shapeKindFor(s.tool);
      setDraft(null);
      lineStart = null;
      if (!kind) return;
      // A line or arrow drawn from or to an attachment point is joined to that object there (bindings.ts).
      const from = isLineTool(s.tool) ? lineFrom : null;
      const onPoint = isLineTool(s.tool) && dragEnd ? lineEnd(dragEnd) : null;
      const to = onPoint ? lineTo : null;
      lineFrom = null;
      lineTo = null;
      setAttach(null);
      const end = onPoint ?? (dragEnd && even ? evenEnd(kind, start, dragEnd) : dragEnd);
      let shape = shapeFromDrag(kind, start, end, drawingStyle());
      if (end && (from || to) && !(from && to && from.id === to.id && sameAttachment(from, to))) {
        shape = {
          ...shape,
          ...(from ? { from: from.id, fromAnchor: from.anchor } : {}),
          ...(to ? { to: to.id, toAnchor: to.anchor } : {}),
        };
      }
      // Back on Select first, so "Drew Rectangle 1" is what's said last.
      s.tool = "select";
      el.dataset.tool = "select";
      latest.current.onToolChange("select");
      latest.current.onChanges([{ kind: "add", object: shape }]);
      latest.current.onSelectionChange([shape.id], { quiet: true });
    };
    cancelDrawing.current = () => {
      drawing = null;
      lineStart = null;
      lineFrom = null;
      lineTo = null;
      setAttach(null);
      setDraft(null);
    };
    // A drag on a resize or rotation handle (step 10), with what it shows so far.
    let handle: {
      id: number;
      object: ObjectId;
      kind: "resize" | "rotate" | "point";
      /** A line's point being dragged (kind "point"), by its index. */
      point?: number;
      /** Where a dragged line's point is now, and the line as it would be. */
      line?: Pick<Shape, "position" | "points" | "size" | "rotation">;
      /** A dragged end: whether it's a line's first or last point, and the attachment point it's on, if any. */
      end?: "from" | "to";
      attach?: Attachment | null;
      corner: Corner;
      /** A side handle's side: resizing one way. */
      side?: Side;
      /** From the pointer to the grabbed corner when it was pressed (canvas units), kept through the drag. */
      grab: Point;
      resize?: Resize;
      rotation?: number;
    } | null = null;
    // A drag on a corner handle of a selection resized together (item 33): the box and objects it began with.
    let groupDrag: {
      id: number;
      corner: Corner;
      /** From the pointer to the grabbed corner when it was pressed (canvas units). */
      grab: Point;
      box: GroupBox;
      objects: readonly DocObject[];
      changes?: CanvasChange[];
    } | null = null;
    let pinch: { zoom: number; gesture: TwoFingerGesture; anchor: { x: number; y: number } } | null = null;
    // The view follows two fingers once a frame, after both fingers' moves for it are in: worked out from each
    // move, with the other finger's last place, it jumped about when they moved fast (the owner's report).
    let pinchFrame = 0;
    // When a finger's tap on the empty board last cleared the selection. A phone browser may hand the focus back to
    // the object that had it a moment later, and focusing an object selects it: that put the same object back
    // at once (the owner's report from an iPhone), so for a moment after, focus alone doesn't select.
    let touchClearedAt = -Infinity;
    const followFingers = () => {
      pinchFrame = 0;
      if (!pinch || touches.size < 2) return;
      const { middle, distance, fingers } = twoFingers();
      const { scale, middle: at } = pinch.gesture.update(vp.local(middle.x, middle.y), distance, fingers);
      vp.set(pinchView(pinch.zoom, pinch.anchor, at, scale));
    };

    const setPanning = (on: boolean) => {
      if (on) el.dataset.panning = "";
      else delete el.dataset.panning;
    };
    const twoFingers = () => {
      const [a, b] = [...touches.values()];
      return {
        middle: { x: (a!.x + b!.x) / 2, y: (a!.y + b!.y) / 2 },
        distance: fingerDistance(a!, b!),
        fingers: [a!, b!] as const,
      };
    };
    const startDrag = (id: number, at: ScreenPoint) => {
      drag = { id, last: at, start: at };
      setPanning(true);
    };

    /** The object a pointer event landed on, by its group in the drawing (the math layer ignores the pointer). */
    const objectUnder = (target: EventTarget | null): ObjectId | null => {
      const group = target instanceof Element ? target.closest(".mc-objects > [data-object-id]") : null;
      return group?.getAttribute("data-object-id") ?? null;
    };
    /** Whether an event is on a graph being edited in place, which handles it itself (step 14). */
    const inLiveMath = (target: EventTarget | null) =>
      target instanceof Element && Boolean(target.closest(".mc-board-html .mc-embed-live"));
    /** The topmost object whose hit area is under a point on screen (as the controller's `objectAt`). */
    const objectAtPoint = (x: number, y: number): ObjectId | null => {
      let hits: Element[] = [];
      try {
        hits = document.elementsFromPoint(x, y);
      } catch {
        return null;
      }
      for (const hit of hits) {
        const id = el.contains(hit) ? objectUnder(hit) : null;
        if (id) return id;
      }
      return null;
    };
    /** Every object whose hit area is under a point on screen, topmost first. */
    const objectsAtPoint = (x: number, y: number): ObjectId[] => {
      let hits: Element[] = [];
      try {
        hits = document.elementsFromPoint(x, y);
      } catch {
        return [];
      }
      const ids: ObjectId[] = [];
      for (const hit of hits) {
        const id = el.contains(hit) ? objectUnder(hit) : null;
        if (id && !ids.includes(id)) ids.push(id);
      }
      return ids;
    };
    /** What the pointer picks at a point: the topmost object that isn't locked (locked ones let it through). */
    const pickableAt = (target: EventTarget | null, x: number, y: number): ObjectId | null => {
      const doc = latest.current.document;
      const id = objectUnder(target);
      if (id && !objectOf(doc, id)?.locked) return id;
      return objectsAtPoint(x, y).find((o) => !objectOf(doc, o)?.locked) ?? null;
    };
    /**
     * A click on the one selected object, when something is under it there, picks that instead (the
     * owner's request, 30 November 2026): so an object behind another can be selected by clicking where it
     * shows. Done a moment after the click, so a double-click still edits the object in front.
     */
    let pickBehind: ReturnType<typeof setTimeout> | null = null;
    const cancelPickBehind = () => {
      if (pickBehind) clearTimeout(pickBehind);
      pickBehind = null;
    };
    /** Past this many screen pixels a press is a drag, not a click (docs/canvas-plan.md, section 3). */
    const moved = (a: ScreenPoint, b: ScreenPoint) => Math.hypot(b.x - a.x, b.y - a.y) >= 4;
    /** The written box of a grid math block at this point on the board, if there is one (what a drag takes). */
    const writtenBoxAt = (p: Point): { id: ObjectId; from: CellRef } | undefined => {
      const doc = latest.current.document;
      for (const id of [...doc.order].reverse()) {
        const o = objectOf(doc, id);
        if (o?.type !== "gridMath" || o.locked || o.onBackground) continue;
        const hit = cellAtPoint(o, { x: p.x - o.position.x, y: p.y - o.position.y });
        if (!hit) continue;
        return !hit.end && cellOf(o, hit.row, hit.index)?.content.trim()
          ? { id, from: { row: hit.row, index: hit.index } }
          : undefined;
      }
      return undefined;
    };
    /** Shows the selection box between two points on screen, or hides it. */
    const drawBox = (a: ScreenPoint | null, b: ScreenPoint | null) => {
      const rect = selectBox.current;
      if (!rect) return;
      if (!a || !b) {
        rect.setAttribute("visibility", "hidden");
        return;
      }
      const p = vp.local(a.x, a.y);
      const q = vp.local(b.x, b.y);
      const r = boxBetween(p, q);
      rect.setAttribute("x", String(r.minX));
      rect.setAttribute("y", String(r.minY));
      rect.setAttribute("width", String(r.maxX - r.minX));
      rect.setAttribute("height", String(r.maxY - r.minY));
      rect.setAttribute("visibility", "visible");
    };

    /** The Eraser's drag: its pointer, and what it has touched so far. */
    let erasing: { id: number; ids: Set<ObjectId> } | null = null;
    /** The Eraser takes only pen drawings (the owner's request): other objects are deleted by selecting them. */
    /**
     * Takes the pen drawings the eraser's ring touches at this point: exactly what's drawn under the ring, not
     * the wider area the pointer picks strokes by (the owner's report, 1 December 2026).
     */
    const eraseAt = (at: ScreenPoint) => {
      if (!erasing) return;
      const doc = latest.current.document;
      const center = toScene(s.view, vp.local(at.x, at.y));
      const radius = ERASER_RADIUS_PX / s.view.s;
      for (const id of doc.order) {
        const obj = objectOf(doc, id);
        if (obj?.type !== "freehand" || obj.locked || erasing.ids.has(id)) continue;
        if (!ringTouches(obj, center, radius)) continue;
        erasing.ids.add(id);
        el.querySelector(`.mc-objects > [data-object-id="${CSS.escape(id)}"]`)?.setAttribute("data-erasing", "");
      }
    };
    /**
     * Where the eraser is (the owner's report: dragging it, nothing showed where): a ring the size of what it
     * takes, following a mouse, a pen above the screen or a finger on it, for the Eraser only (board.css).
     */
    const showEraser = (e: PointerEvent | null) => {
      const ring = eraserRing.current;
      if (!ring) return;
      if (!e) {
        ring.setAttribute("visibility", "hidden");
        return;
      }
      const at = vp.local(e.clientX, e.clientY);
      ring.setAttribute("cx", String(at.x));
      ring.setAttribute("cy", String(at.y));
      ring.setAttribute("visibility", "visible");
    };
    const down = (e: PointerEvent) => {
      // Another press (the second of a double-click) keeps the object in front.
      cancelPickBehind();
      const middleButton = e.pointerType === "mouse" && e.button === 1;
      if (e.pointerType === "mouse" && e.button !== 0 && !middleButton) return;
      // A graph's slider or its typed value (the math layer), the table editor's fields and buttons, and text
      // being edited (a click puts the caret there: the owner's report) take their own pointer.
      if (
        !middleButton &&
        e.target instanceof Element &&
        e.target.closest(".mc-board-html :is(input, textarea, button, .mc-text-editor)")
      )
        return;
      // A graph being edited in place takes its own pointer (step 14), as on the Excalidraw board.
      if (inLiveMath(e.target)) return;
      // A press elsewhere while text is being edited finishes it, and does nothing more (step 13).
      if (editing.current) {
        e.preventDefault();
        (document.activeElement as HTMLElement | null)?.blur?.();
        return;
      }
      el.focus({ preventScroll: true });
      e.preventDefault();
      const at = { x: e.clientX, y: e.clientY };
      if (e.pointerType === "touch") {
        touches.set(e.pointerId, at);
        if (touches.size === 2) {
          // A second finger: the two pan and pinch together, with any tool.
          drag = null;
          press = null;
          box = null;
          drawBox(null, null);
          handle = null;
          setLive(null);
          // Two fingers move the board: nothing the first touched is erased (the owner's request).
          if (erasing) {
            erasing = null;
            el.querySelectorAll(".mc-objects > [data-erasing]").forEach((g) => g.removeAttribute("data-erasing"));
          }
          // A second finger landing cancels the stroke and pinches instead.
          if (stroke) {
            stroke = null;
            setDraft(null);
          }
          const { middle, distance, fingers } = twoFingers();
          const m = vp.local(middle.x, middle.y);
          pinch = { zoom: s.view.s, gesture: new TwoFingerGesture(m, distance, fingers), anchor: toScene(s.view, m) };
          setPanning(true);
          return;
        }
        if (touches.size > 2) return;
      }
      const capture = () => {
        try {
          // Keeps the gesture when the pointer leaves the board. Synthetic events have no pointer to capture.
          el.setPointerCapture?.(e.pointerId);
        } catch {
          // It still works while the pointer stays over the board.
        }
      };
      if (!middleButton && (s.tool === "text" || s.tool === "table" || s.tool === "gridMath")) {
        // The Text tool: a tap places a text box there to type into (step 13).
        const startPoint =
          s.tool === "gridMath"
            ? toScene(s.view, vp.local(at.x, at.y))
            : onGrid(toScene(s.view, vp.local(at.x, at.y)), e.altKey);
        drawing = {
          id: e.pointerId,
          // Grid math finds the box under the pointer itself: the grid's snapping would move it across a box's edge.
          start: startPoint,
          startScreen: at,
          ...(s.tool === "gridMath" ? { term: writtenBoxAt(startPoint) } : {}),
        };
        capture();
        return;
      }
      if (!middleButton && s.tool === "eraser") {
        // The Eraser (1.8): what it touches, as a drag goes over it, is shown faded, and goes when it lifts.
        showEraser(e);
        erasing = { id: e.pointerId, ids: new Set() };
        eraseAt(at);
        capture();
        return;
      }
      if (!middleButton && (s.tool === "freehand" || s.tool === "highlighter")) {
        if (e.pointerType === "pen") stylusSeen = true;
        if (fingerPans(e.pointerType, Boolean(latest.current.stylusOnly), stylusSeen)) {
          // Once a stylus has drawn, with "Only a stylus draws" on, a finger moves the board.
          capture();
          startDrag(e.pointerId, at);
          return;
        }
        const origin = toScene(s.view, vp.local(at.x, at.y));
        // The Highlighter draws as the pen does, wide and see-through (the owner's request).
        const highlighter = s.tool === "highlighter";
        stroke = { id: e.pointerId, origin, points: [{ x: 0, y: 0 }], highlighter };
        setDraft(strokeFrom(origin, stroke.points, s.drawingStyle, "draft", highlighter));
        capture();
        return;
      }
      if (!middleButton && shapeKindFor(s.tool)) {
        // A shape tool draws wherever it's pressed, over objects too.
        let start = lineStart ?? onGrid(toScene(s.view, vp.local(at.x, at.y)), e.altKey);
        if (isLineTool(s.tool) && !lineStart) {
          // A line starts on an attachment point if it's pressed very near one (and is joined there).
          const near = nearestAnchor(latest.current.document, start, ATTACH_REACH_PX / s.view.s);
          lineFrom = near ? { id: near.id, anchor: near.anchor } : null;
          if (near) start = near.at;
          setAttach(attachAt(start, lineFrom));
        }
        drawing = { id: e.pointerId, start, startScreen: at };
        capture();
        return;
      }
      if (!middleButton && s.tool === "select") {
        // A resize or rotation handle of the selected object (step 10).
        let grip =
          e.target instanceof Element ? e.target.closest<SVGGElement>(".mc-handles [data-board-handle]") : null;
        // A frame's name, which a corner handle can cover, is for moving it, as on the Excalidraw board.
        const named = grip ? frameNameAt(el, e.clientX, e.clientY) : null;
        if (named) grip = null;
        if (grip && grip.dataset.objectHandle === GROUP_HANDLE) {
          const { document: doc, selection } = latest.current;
          const objects = resizableObjects(doc, selection);
          const box = groupBox(objects);
          const corner = (Number(grip.dataset.boardHandle) || 0) as Corner;
          if (box && objects.length >= 2) {
            const pressed = toScene(s.view, vp.local(at.x, at.y));
            const c = boxCorners(box)[corner];
            groupDrag = { id: e.pointerId, corner, grab: { x: c.x - pressed.x, y: c.y - pressed.y }, box, objects };
            handleDragged.current = true;
            capture();
            return;
          }
        }
        if (grip) {
          const name = grip.dataset.boardHandle!;
          const corner = (Number(name) || 0) as Corner;
          const side = (["n", "e", "s", "w"] as const).find((x) => x === name);
          const point = /^p\d+$/.test(name) ? Number(name.slice(1)) : undefined;
          const obj = objectOf(latest.current.document, grip.dataset.objectHandle!);
          const pressed = toScene(s.view, vp.local(at.x, at.y));
          const c =
            !obj || name === "rotate"
              ? pressed
              : point !== undefined && obj.type === "shape"
                ? pointOnBoard(obj, obj.points[point] ?? { x: 0, y: 0 })
                : side
                  ? sidePoint(obj, side)
                  : cornerPoint(obj, corner);
          // A line's end: the other objects' attachment points show while it's dragged (the owner's request).
          const end =
            point === undefined || obj?.type !== "shape"
              ? undefined
              : point === 0
                ? "from"
                : point === obj.points.length - 1
                  ? "to"
                  : undefined;
          const joinedTo = end && obj?.type === "shape" ? obj[end] : undefined;
          const joinedAt = end && obj?.type === "shape" ? obj[`${end}Anchor`] : undefined;
          const attachment = joinedTo && joinedAt ? { id: joinedTo, anchor: joinedAt } : null;
          handle = {
            id: e.pointerId,
            object: grip.dataset.objectHandle!,
            kind: name === "rotate" ? "rotate" : point !== undefined ? "point" : "resize",
            point,
            corner,
            side,
            grab: { x: c.x - pressed.x, y: c.y - pressed.y },
            ...(end ? { end, attach: attachment } : {}),
          };
          if (end && obj?.type === "shape")
            setAttach(attachAt(pointOnBoard(obj, obj.points[point!]!), attachment, [obj.id]));
          handleDragged.current = true;
          capture();
          return;
        }
        // Select picks what's under the pointer (its hit area, objects.tsx), topmost first.
        const object = named ?? pickableAt(e.target, e.clientX, e.clientY);
        // Ctrl or ⌘ + click on an object with a link opens it in a new tab (step 14), as on the Excalidraw board.
        const linked = object && (e.ctrlKey || e.metaKey) ? objectOf(latest.current.document, object) : undefined;
        const link = linked && "link" in linked ? linked.link : undefined;
        if (link) {
          window.open(link, "_blank", "noopener,noreferrer");
          return;
        }
        if (object) {
          const { selection } = latest.current;
          const alone = selection.length === 1 && selection[0] === object;
          // Shift on an object already selected keeps it until the pointer comes up without moving: a Shift
          // + drag moves the whole selection along one direction (the owner's request), a Shift + click
          // takes it out.
          const takeOut = e.shiftKey && selection.includes(object);
          const next = takeOut ? selection : clickSelection(selection, object, e.shiftKey);
          const byFinger = e.pointerType === "touch" && next !== selection && !takeOut;
          if (next !== selection && !byFinger) latest.current.onSelectionChange(next);
          press = {
            ...(byFinger ? { deferred: next } : {}),
            id: e.pointerId,
            object,
            shift: e.shiftKey,
            start: at,
            startScene: toScene(s.view, vp.local(at.x, at.y)),
            alone,
            takeOut,
          };
          capture();
          return;
        }
        // A drag on the empty board draws a selection box (Shift adds to the selection); a click there clears
        // it. Two fingers, the middle button, the Hand tool and scrolling move the board.
        box = { id: e.pointerId, start: at, shift: e.shiftKey };
        capture();
        return;
      }
      if (!middleButton && !PANNING_TOOLS.has(s.tool)) return;
      capture();
      startDrag(e.pointerId, at);
    };

    /** Whether keys and steps move by grid steps: Snap to grid is on and the grid is shown. */
    const gridOn = () => Boolean(latest.current.snapToGrid && latest.current.grid);
    /** Whether drags snap to the grid now: Snap to grid is on, the grid is shown, and Alt isn't held. */
    const snapping = (alt: boolean) => Boolean(latest.current.snapToGrid && latest.current.grid) && !alt;
    const onGrid = (p: Point, alt: boolean): Point => (snapping(alt) ? snapPoint(p, GRID_STEP) : p);

    /**
     * What objects being moved can line up with: their box, and the boxes of the other objects on screen (not
     * pen drawings, nor lines joined to them, which follow them).
     */
    const alignTargets = (doc: WorkspaceDocument, ids: readonly ObjectId[]) => {
      const moving = new Set(ids);
      const box = boundsOfObjects(ids.flatMap((id) => objectOf(doc, id) ?? []));
      const { width, height } = vp.size();
      const a = toScene(s.view, { x: 0, y: 0 });
      const b = toScene(s.view, { x: width, y: height });
      const others = doc.order.flatMap((id) => {
        const o = objectOf(doc, id);
        // Pen drawings aren't lined up with, only objects (the owner's request).
        if (!o || moving.has(id) || o.type === "freehand") return [];
        if (o.type === "shape" && ((o.from && moving.has(o.from)) || (o.to && moving.has(o.to)))) return [];
        const ob = boundsOfObjects([o]);
        if (!ob || ob.maxX < a.x || ob.minX > b.x || ob.maxY < a.y || ob.minY > b.y) return [];
        return [ob];
      });
      return { box, others };
    };
    /** Shows a move where the pointer is now on the board, which the view may have moved under. */
    const showMove = () => {
      if (!press?.moving || !press.last) return;
      const here = toScene(s.view, vp.local(press.last.x, press.last.y));
      press.moving.dx = here.x - press.startScene.x;
      press.moving.dy = here.y - press.startScene.y;
      // Shift keeps the move across or up and down, whichever it first went further (the owner's request);
      // that direction holds for the rest of the drag; another needs a new one.
      if (press.shiftNow && !press.axis && Math.hypot(press.moving.dx, press.moving.dy) * s.view.s >= AXIS_DECIDE_PX)
        press.axis = Math.abs(press.moving.dx) >= Math.abs(press.moving.dy) ? "x" : "y";
      if (press.shiftNow || press.axis) {
        const axis = press.axis ?? (Math.abs(press.moving.dx) >= Math.abs(press.moving.dy) ? "x" : "y");
        if (axis === "x") press.moving.dy = 0;
        else press.moving.dx = 0;
      }
      // Lined up with what's on screen when it comes very close, with a dashed guide while it is (the owner's
      // request, 1 December 2026).
      const { box: movingBox, others } = press.moving;
      const lock = press.axis ?? (press.shiftNow ? (press.moving.dy === 0 ? "x" : "y") : undefined);
      if (movingBox && snapping(Boolean(press.altNow))) {
        // On the grid, the grid wins over the guides: the box's corner (an ellipse's center) lands on a gridline.
        const doc = latest.current.document;
        const mode = snapModeOf(press.moving.ids.flatMap((id) => objectOf(doc, id) ?? []));
        const r = snapMove(movingBox, press.moving.dx, press.moving.dy, GRID_STEP, mode, lock);
        press.moving.dx = r.dx;
        press.moving.dy = r.dy;
        setGuides([]);
      } else if (movingBox && others?.length) {
        const r = alignMove(movingBox, others, press.moving.dx, press.moving.dy, ALIGN_REACH_PX / s.view.s, lock);
        press.moving.dx = r.dx;
        press.moving.dy = r.dy;
        setGuides(r.guides);
      }
      preview.current.show(press.moving.ids, press.moving.dx, press.moving.dy);
      // Lines joined to what's moving follow it as it goes (the owner's request).
      if (press.moving.joined) {
        // Worked out now, not when React gets to it: by then the press may be over (it was: the owner's report
        // of the page going blank on letting go).
        const doc = latest.current.document;
        const lines = linesFollowingMove(doc, press.moving.ids, press.moving.dx, press.moving.dy);
        setFollowing(lines ? { doc, lines } : null);
      }
    };
    let edgeFrame = 0;
    const edgePan = () => {
      edgeFrame = 0;
      if (!press?.moving || !press.last) return;
      const speed = edgeSpeed(press.last, el.getBoundingClientRect());
      if (!speed.x && !speed.y) return;
      vp.set(dragBy(s.view, -speed.x, -speed.y));
      showMove();
      edgeFrame = requestAnimationFrame(edgePan);
    };
    const move = (e: PointerEvent) => {
      if (s.tool === "eraser") showEraser(e);
      if (e.pointerType === "touch" && touches.has(e.pointerId)) {
        touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pinch && touches.size >= 2) {
          if (!pinchFrame) pinchFrame = requestAnimationFrame(followFingers);
          return;
        }
      }
      if (box && e.pointerId === box.id) {
        drawBox(box.start, { x: e.clientX, y: e.clientY });
        return;
      }
      if (erasing && e.pointerId === erasing.id) {
        const events = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [];
        for (const ev of events.length ? events : [e]) eraseAt({ x: ev.clientX, y: ev.clientY });
        return;
      }
      if (stroke && e.pointerId === stroke.id) {
        // Every point the browser saw since the last frame, for a smooth line.
        const events = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [];
        let points = stroke.points;
        for (const ev of events.length ? events : [e]) {
          points = addPoint(points, stroke.origin, toScene(s.view, vp.local(ev.clientX, ev.clientY)));
        }
        if (points !== stroke.points) {
          stroke.points = points;
          setDraft(strokeFrom(stroke.origin, points, s.drawingStyle, "draft", stroke.highlighter));
        }
        return;
      }
      if (drawing?.term && e.pointerId === drawing.id && s.tool === "gridMath") {
        // A term dragged from its box: where it would go is shown as it moves, and it goes when the pointer lifts.
        if (!gridMovesRef.current?.drag && !moved(drawing.startScreen, { x: e.clientX, y: e.clientY })) return;
        const scene = toScene(s.view, vp.local(e.clientX, e.clientY));
        if (!gridMovesRef.current?.drag) gridMovesRef.current?.beginDrag(drawing.term.id, drawing.term.from, scene);
        gridMovesRef.current?.dragTo(scene);
        return;
      }
      if (drawing && e.pointerId === drawing.id && (s.tool === "text" || s.tool === "table")) {
        // A text box or table being dragged out: its outline, thin, as it'll be.
        if (!moved(drawing.startScreen, { x: e.clientX, y: e.clientY })) return;
        const to = onGrid(toScene(s.view, vp.local(e.clientX, e.clientY)), e.altKey);
        setDraft(shapeFromDrag("rectangle", drawing.start, to, { strokeWidth: 1, fill: null }, "draft"));
        return;
      }
      if (drawing && e.pointerId === drawing.id) {
        const kind = shapeKindFor(s.tool);
        if (!kind || (!lineStart && !moved(drawing.startScreen, { x: e.clientX, y: e.clientY }))) return;
        const to = onGrid(toScene(s.view, vp.local(e.clientX, e.clientY)), e.altKey);
        const onPoint = isLineTool(s.tool) ? lineEnd(to) : null;
        if (onPoint) setDraft(shapeFromDrag(kind, drawing.start, onPoint, drawingStyle(), "draft"));
        else setDraft(shapeFromDrag(kind, drawing.start, to, drawingStyle(), "draft", e.shiftKey));
        return;
      }
      if (lineStart && !drawing && isLineTool(s.tool)) {
        // After a line's first tap it follows the pointer to where the second tap will end it.
        const kind = shapeKindFor(s.tool)!;
        const to = onGrid(toScene(s.view, vp.local(e.clientX, e.clientY)), e.altKey);
        const onPoint = lineEnd(to);
        if (onPoint) setDraft(shapeFromDrag(kind, lineStart, onPoint, drawingStyle(), "draft"));
        else setDraft(shapeFromDrag(kind, lineStart, to, drawingStyle(), "draft", e.shiftKey));
        return;
      }
      if (groupDrag && e.pointerId === groupDrag.id) {
        const scene = toScene(s.view, vp.local(e.clientX, e.clientY));
        const to = onGrid({ x: scene.x + groupDrag.grab.x, y: scene.y + groupDrag.grab.y }, e.altKey);
        const { sx, sy, anchor } = groupScale(groupDrag.box, groupDrag.corner, to, e.shiftKey);
        groupDrag.changes = scaleTogether(groupDrag.objects, anchor, sx, sy);
        setLiveGroup(applyUpdates(groupDrag.objects, groupDrag.changes));
        return;
      }
      if (handle && e.pointerId === handle.id) {
        const obj = objectOf(latest.current.document, handle.object);
        if (!obj) return;
        const scene = toScene(s.view, vp.local(e.clientX, e.clientY));
        if (handle.kind === "point" && obj.type === "shape" && handle.point !== undefined) {
          // A line's or arrow's point follows the pointer; Shift keeps it level, upright or at 45° from the
          // point before it, as when it was drawn.
          let to = { x: scene.x + handle.grab.x, y: scene.y + handle.grab.y };
          const other = obj.points[handle.point === 0 ? 1 : handle.point - 1];
          if (e.shiftKey && other) to = evenEnd(obj.kind, pointOnBoard(obj, other), to);
          if (handle.end) {
            // An end very near another object's attachment point goes onto it, and is joined there when let
            // go; nothing else pulls it (the owner's request, 30 November 2026).
            const near = nearestAnchor(latest.current.document, to, ATTACH_REACH_PX / s.view.s, [obj.id]);
            const hot = near ? { id: near.id, anchor: near.anchor } : null;
            // Only the objects the end comes close to show their points (the owner's request).
            setAttach(attachAt(to, hot, [obj.id]));
            if (near) to = near.at;
            handle.attach = hot;
          }
          handle.line = movePoint(obj, handle.point, to);
          setLive({ ...obj, ...handle.line });
        } else if (handle.kind === "rotate") {
          handle.rotation = rotationTo(obj, scene, e.altKey);
          setLive({ ...obj, rotation: handle.rotation });
        } else {
          // The corner follows the pointer from where it was grabbed, not from the handle's middle.
          const to = onGrid({ x: scene.x + handle.grab.x, y: scene.y + handle.grab.y }, e.altKey);
          const r = handle.side
            ? resizeSide(obj, handle.side, to)
            : resizeBy(obj, handle.corner, to, e.shiftKey || keepsProportions(obj));
          handle.resize = r;
          setLive(resizedObject(obj, r));
        }
        return;
      }
      if (press && e.pointerId === press.id) {
        // Dragging a selected object moves the selection (and what's in any frame in it), previewed live.
        const at = { x: e.clientX, y: e.clientY };
        const { document: doc, selection } = latest.current;
        if (!press.moving) {
          const chosen = press.deferred ?? selection;
          if (!moved(press.start, at) || !chosen.includes(press.object)) return;
          if (press.deferred) {
            latest.current.onSelectionChange(press.deferred);
            press.deferred = undefined;
          }
          const ids = movingIds(doc, chosen);
          press.moving = { ids, dx: 0, dy: 0, joined: hasJoinedLines(doc, ids), ...alignTargets(doc, ids) };
          el.dataset.moving = "";
        }
        press.last = at;
        press.shiftNow = e.shiftKey;
        press.altNow = e.altKey;
        showMove();
        // Near the board's edge, the view moves that way, slowly, while the object is held there.
        if (!edgeFrame) edgeFrame = requestAnimationFrame(edgePan);
        return;
      }
      if (!drag || e.pointerId !== drag.id) return;
      vp.set(dragBy(s.view, e.clientX - drag.last.x, e.clientY - drag.last.y));
      drag.last = { x: e.clientX, y: e.clientY };
    };

    const up = (e: PointerEvent) => {
      if (edgeFrame) cancelAnimationFrame(edgeFrame);
      edgeFrame = 0;
      if (pinch && touches.has(e.pointerId)) {
        // The fingers' last moves go into the view before one lifts.
        touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pinchFrame) cancelAnimationFrame(pinchFrame);
        followFingers();
      }
      if (touches.delete(e.pointerId) && pinch) {
        if (touches.size >= 2) return;
        pinch = null;
        // The finger still down carries on panning, so lifting one of two doesn't stop the board.
        const [rest] = [...touches.entries()];
        if (rest) startDrag(rest[0], rest[1]);
        else setPanning(false);
        return;
      }
      const at = { x: e.clientX, y: e.clientY };
      // A finger lifted isn't anywhere: its ring goes (a mouse or pen still above the screen keeps it).
      if (e.pointerType === "touch") showEraser(null);
      if (erasing?.id === e.pointerId) {
        const { ids } = erasing;
        erasing = null;
        el.querySelectorAll(".mc-objects > [data-erasing]").forEach((g) => g.removeAttribute("data-erasing"));
        // One undo step for the whole drag ("Deleted …"); nothing if the gesture was cancelled.
        if (e.type === "pointerup" && ids.size) {
          const doc = latest.current.document;
          latest.current.onChanges([...ids].filter((id) => doc.objects[id]).map((id) => ({ kind: "delete", id })));
        }
        return;
      }
      if (stroke?.id === e.pointerId) {
        const done = stroke;
        stroke = null;
        setDraft(null);
        // Added when the pen lifts, one undo step ("Drew Freehand drawing 1"); the pen stays chosen.
        if (e.type === "pointerup") {
          latest.current.onChanges([
            { kind: "add", object: strokeFrom(done.origin, done.points, s.drawingStyle, undefined, done.highlighter) },
          ]);
        }
        return;
      }
      if (drawing?.id === e.pointerId && s.tool === "text") {
        // A click: text as wide as what's typed. A drag: a text box that wraps at its width, as in Excalidraw.
        const { start, startScreen } = drawing;
        drawing = null;
        setDraft(null);
        if (e.type !== "pointerup") return;
        if (moved(startScreen, at)) {
          const end = onGrid(toScene(s.view, vp.local(at.x, at.y)), e.altKey);
          const left = Math.min(start.x, end.x);
          startTextEdit.current(
            null,
            { x: left, y: Math.min(start.y, end.y) },
            Math.max(MIN_TEXT_WIDTH, Math.abs(end.x - start.x)),
          );
        } else startTextEdit.current(null, start);
        return;
      }
      if (drawing?.id === e.pointerId && s.tool === "gridMath") {
        // The Grid math tool: a tap in a box starts writing there (a new block if no block is there).
        const { start, startScreen } = drawing;
        drawing = null;
        setDraft(null);
        if (gridMovesRef.current?.drag) {
          if (e.type === "pointerup") gridMovesRef.current.drop();
          else gridMovesRef.current.cancelDrag();
          return;
        }
        if (e.type === "pointerup" && !moved(startScreen, at)) startGridEdit.current({ at: start });
        return;
      }
      if (drawing?.id === e.pointerId && s.tool === "table") {
        // The Table tool: a tap places a table of values there, its middle where it was tapped, selected and
        // open to fill in; back on Select, as after a shape.
        const { start, startScreen } = drawing;
        drawing = null;
        setDraft(null);
        if (e.type !== "pointerup") return;
        const made = createTable({
          position: { x: 0, y: 0 },
          fontSize: rememberedTextSize("table", DEFAULT_TABLE_FONT_SIZE),
        });
        // A tap makes the usual table, its middle where it was tapped. A drag makes one as big as the box dragged,
        // with its variables across when the box is wide and down when it is tall (item 57).
        const dragged = moved(startScreen, at)
          ? tableFromDrag(
              start,
              onGrid(toScene(s.view, vp.local(at.x, at.y)), e.altKey),
              made.cells.length,
              made.cells[0]!.length,
            )
          : null;
        const table = {
          ...made,
          position: dragged
            ? dragged.position
            : { x: Math.round(start.x - made.size.width / 2), y: Math.round(start.y - made.size.height / 2) },
          ...(dragged ? { size: dragged.size, ...(dragged.layout ? { layout: dragged.layout } : {}) } : {}),
          style: { ...DEFAULT_STYLE, stroke: s.drawingStyle.stroke ?? DEFAULT_STYLE.stroke },
        };
        s.tool = "select";
        el.dataset.tool = "select";
        latest.current.onToolChange("select");
        latest.current.onChanges([{ kind: "add", object: table }]);
        latest.current.onSelectionChange([table.id], { quiet: true });
        setTableEdit(table.id);
        return;
      }
      if (drawing?.id === e.pointerId) {
        const { start, startScreen } = drawing;
        drawing = null;
        if (e.type !== "pointerup") {
          cancelDrawing.current();
          return;
        }
        const end = onGrid(toScene(s.view, vp.local(at.x, at.y)), e.altKey);
        if (moved(startScreen, at) || lineStart) finishShape(start, end, e.shiftKey);
        else if (isLineTool(s.tool)) {
          // One tap: the line starts here, and the next tap ends it.
          lineStart = start;
        } else finishShape(start, null);
        return;
      }
      if (groupDrag?.id === e.pointerId) {
        // The whole drag is one batch of changes: one undo step ("Resized 3 objects").
        const done = groupDrag;
        groupDrag = null;
        handleDragged.current = false;
        setLiveGroup(null);
        if (e.type === "pointerup" && done.changes?.length) latest.current.onChanges(done.changes);
        return;
      }
      if (handle?.id === e.pointerId) {
        const done = handle;
        handle = null;
        handleDragged.current = false;
        const obj = objectOf(latest.current.document, done.object);
        let change: CanvasChange | null = null;
        if (obj && e.type === "pointerup") {
          if (done.kind === "point" && done.line && obj.type === "shape" && done.point !== undefined) {
            // An end let go on an attachment point is joined to that object there; anywhere else, it isn't
            // (the document lets go of an end that moved off what it was joined to: bindings.ts).
            const line = done.line;
            const joined = done.end && done.attach ? done.attach : null;
            change = {
              kind: "update",
              id: obj.id,
              patch: {
                position: line.position,
                points: line.points,
                size: line.size,
                rotation: line.rotation,
                ...(done.end && joined ? { [done.end]: joined.id, [`${done.end}Anchor`]: joined.anchor } : {}),
              },
            };
          } else if (done.kind === "rotate" && done.rotation !== undefined && done.rotation !== obj.rotation) {
            change = { kind: "update", id: obj.id, patch: { rotation: done.rotation } };
          } else if (done.resize) change = resizeChange(obj, done.resize);
        }
        // One change for the whole drag, one undo step ("Resized Oval", "Rotated Oval"); the document then
        // draws what the live object showed.
        setLive(null);
        setAttach(null);
        if (change) latest.current.onChanges([change]);
        return;
      }
      if (press?.id === e.pointerId) {
        const move = press.moving;
        if (move) {
          // The whole drag is one change, so one undo step ("Moved Rectangle 1").
          delete el.dataset.moving;
          setGuides([]);
          press = null;
          const changes =
            e.type === "pointerup" ? moveChanges(latest.current.document, move.ids, move.dx, move.dy) : [];
          if (changes.length) {
            latest.current.onChanges(changes);
            // Cleared when the moved document draws; this catches a change the app didn't take.
            setTimeout(() => {
              preview.current.clear();
              setFollowing(null);
            }, 500);
          } else {
            preview.current.clear();
            setFollowing(null);
          }
          return;
        }
        // A click (not a drag) on an object in a larger selection makes it the only one.
        if (!moved(press.start, at) && press.deferred) {
          // A tap by finger: the selection it waited for (nothing, if the touch was cancelled).
          if (e.type === "pointerup") latest.current.onSelectionChange(press.deferred);
        } else if (!moved(press.start, at)) {
          const { selection } = latest.current;
          const next = clickSelection(selection, press.object, press.shift, true);
          if ((!press.shift || press.takeOut) && next.join() !== selection.join())
            latest.current.onSelectionChange(next);
          // Already the one selected: the object under it there, if any, is picked instead.
          if (!press.shift && press.alone) {
            const front = press.object;
            const under = objectsAtPoint(at.x, at.y);
            const behind = under[under.indexOf(front) + 1];
            if (under.includes(front) && behind) {
              cancelPickBehind();
              pickBehind = setTimeout(() => {
                pickBehind = null;
                const now = latest.current.selection;
                if (now.length === 1 && now[0] === front && latest.current.document.objects[behind])
                  latest.current.onSelectionChange([behind]);
              }, PICK_BEHIND_MS);
            }
          }
        }
        press = null;
        return;
      }
      if (box?.id === e.pointerId) {
        drawBox(null, null);
        if (moved(box.start, at)) {
          const a = vp.local(box.start.x, box.start.y);
          const b = vp.local(at.x, at.y);
          const doc = latest.current.document;
          const picked = objectsInBox(doc, boxBetween(toScene(s.view, a), toScene(s.view, b))).filter(
            (id) => !objectOf(doc, id)?.locked,
          );
          const { selection } = latest.current;
          const next = box.shift ? addToSelection(selection, picked) : picked;
          if (next.join() !== selection.join()) latest.current.onSelectionChange(next);
        } else if (e.type === "pointerup" && !box.shift && latest.current.selection.length) {
          if (e.pointerType === "touch") touchClearedAt = performance.now();
          latest.current.onSelectionChange([]);
        }
        box = null;
        return;
      }
      if (drag?.id === e.pointerId) {
        // A click on the empty board with Select (no drag) clears the selection, as on the Excalidraw board.
        if (
          s.tool === "select" &&
          e.type === "pointerup" &&
          !moved(drag.start, at) &&
          latest.current.selection.length
        ) {
          if (e.pointerType === "touch") touchClearedAt = performance.now();
          latest.current.onSelectionChange([]);
        }
        drag = null;
        setPanning(false);
      }
    };

    const wheel = (e: WheelEvent) => {
      // Over a graph being edited, the wheel zooms its plane, not the board.
      if (inLiveMath(e.target)) return;
      e.preventDefault();
      vp.wheel(e);
    };

    // Enter, Escape and Delete on a focused object (docs/canvas-plan.md, section 4).
    const objectKey = (e: KeyboardEvent, id: ObjectId) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const { document: doc, selection } = latest.current;
      // Arrow keys move the focused object (and the selection, if it's in it) 10 units, Shift 1, and
      // a run of presses is one undo step (step 9).
      const step = arrowDelta(e.key, e.shiftKey);
      if (step) {
        e.preventDefault();
        const ids = movingIds(doc, selection.includes(id) ? selection : [id]);
        const changes = nudgeChanges(doc, ids, step.dx, step.dy, gridOn(), e.shiftKey ? BIG_GRID_STEPS : 1);
        if (changes.length) latest.current.onChanges(changes, { coalesce: `arrow-move:${ids.join(",")}` });
        announce(`Moved ${step.dx < 0 ? "left" : step.dx > 0 ? "right" : step.dy < 0 ? "up" : "down"}`);
        return;
      }
      // A pen-stroke group is one stop; Enter opens it so each stroke is a stop, and Escape closes it again.
      const strokes = strokeGroupOf(doc, id);
      const lead = strokes ? leadOf(strokes) : null;
      const open = useOpenStrokeGroups.getState().open;
      if (strokes && lead && e.key === "Enter" && !e.shiftKey && lead === id && !open.has(lead)) {
        e.preventDefault();
        setStrokeGroupOpen(lead, true);
        announce(
          `${groupName(strokes)} opened. Tab goes through each of its ${strokes.ids.length} strokes. Escape closes it.`,
        );
        return;
      }
      if (strokes && lead && e.key === "Escape" && open.has(lead)) {
        e.preventDefault();
        setStrokeGroupOpen(lead, false);
        // The focus goes to the group's stop; once drawn again as one, the board takes it from there.
        requestAnimationFrame(() =>
          el.querySelector<HTMLElement>(`[data-object-id="${CSS.escape(lead)}"]`)?.focus({ preventScroll: true }),
        );
        announce(`${groupName(strokes)} closed.`);
        return;
      }
      if (e.key === "Enter" && !e.shiftKey) {
        // Text and a shape's text are edited in place (step 13); anything else as Enter in the outline does
        // (equations, graphs and geometry open in place in step 14).
        e.preventDefault();
        if (!startTextEdit.current(id)) latest.current.onEditRequest?.(id);
      } else if (e.key === "Escape") {
        // Clears the selection first; with nothing selected, goes back to the board.
        e.preventDefault();
        if (selection.length) latest.current.onSelectionChange([]);
        else el.focus({ preventScroll: true });
      } else if (e.key === "Delete" || e.key === "Backspace") {
        // Removes the selection (or the focused object, if it isn't selected). The focus goes back to the
        // board, and nothing else is selected (the owner's report: landing on the next object selected it).
        e.preventDefault();
        const targets = unlockedIds(doc, selection.includes(id) ? selection : [id]);
        if (!targets.length) {
          announce("It's locked. Unlock it first (Ctrl + Shift + L).");
          return;
        }
        el.focus({ preventScroll: true });
        latest.current.onChanges(targets.map((t) => ({ kind: "delete", id: t })));
      }
    };

    // Arrow keys pan when the board itself has the focus (not an object on it: they move it in step 9).
    const key = (e: KeyboardEvent) => {
      const onBoard =
        e.target === el || (e.target instanceof Element && e.target.closest(".mc-objects > [data-object-id]"));
      // Shift + Alt + C copies as a PNG; Shift + F10 or the Menu key opens the right-click menu where the
      // focus is (1.8's board-only part).
      if (onBoard && e.code === "KeyC" && e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        copyPicture.current("png");
        return;
      }
      // Excalidraw's shortcuts for the right-click menu's actions (the owner's request, 30 November 2026).
      if (onBoard && (e.ctrlKey || e.metaKey)) {
        const action = menuShortcut(e);
        if (action) {
          e.preventDefault();
          boardAction.current(action);
          return;
        }
      }
      // Ctrl + C copies the selection, Ctrl + X cuts it; Ctrl + V (the paste event) puts copies back.
      const copyKey = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey ? e.key.toLowerCase() : "";
      if (onBoard && (copyKey === "c" || copyKey === "x")) {
        const { document: doc, selection } = latest.current;
        const chosen = selection.filter((id) => doc.objects[id]);
        if (!chosen.length) return;
        e.preventDefault();
        const objects = copiedObjects(doc, chosen);
        void navigator.clipboard?.writeText(clipboardText(objects)).catch((error: unknown) => console.warn(error));
        if (copyKey === "x") {
          const cut = unlockedIds(doc, chosen);
          if (cut.length) latest.current.onChanges(cut.map((id) => ({ kind: "delete", id })));
        } else announce(`Copied ${objects.length === 1 ? "1 object" : `${objects.length} objects`}`);
        return;
      }
      if (onBoard && ((e.key === "F10" && e.shiftKey) || e.key === "ContextMenu")) {
        e.preventDefault();
        const from = e.target as HTMLElement | SVGElement;
        const r = from.getBoundingClientRect();
        const b = el.getBoundingClientRect();
        const x = Math.max(b.left, Math.min(r.left + Math.min(r.width, 40), b.right));
        const y = Math.max(b.top, Math.min(r.top + Math.min(r.height, 40), b.bottom));
        setMenu({ x, y, from, region: el.closest("#canvas-region") ?? el.parentElement });
        return;
      }
      const own = e.target instanceof Element ? e.target.closest(".mc-objects > [data-object-id]") : null;
      if (own && e.target === own) {
        objectKey(e, own.getAttribute("data-object-id")!);
        return;
      }
      if (e.target !== el || e.altKey) return;
      const { document: doc, selection } = latest.current;
      // The Grid math tool: Enter starts a block in the middle of the view (the way in without a pointer), Escape
      // goes back to Select.
      if (state.current.tool === "gridMath" && !e.ctrlKey && !e.metaKey) {
        if (e.key === "Enter" && !e.shiftKey) {
          const size = vp.size();
          e.preventDefault();
          startGridEdit.current({ at: toScene(state.current.view, { x: size.width / 2, y: size.height / 2 }) });
          return;
        }
        if (e.key === "Escape") {
          e.preventDefault();
          state.current.tool = "select";
          el.dataset.tool = "select";
          latest.current.onToolChange("select");
          return;
        }
      }
      // Enter with one text or shape selected edits its text in place (step 13); math is the app's.
      if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey && !e.metaKey && selection.length === 1) {
        const only = objectOf(doc, selection[0]!);
        if (
          (only?.type === "text" || only?.type === "note" || only?.type === "shape" || only?.type === "gridMath") &&
          startTextEdit.current(only.id)
        ) {
          e.preventDefault();
          return;
        }
      }
      // Ctrl + A selects everything; Escape clears the selection; Delete removes it (step 8).
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a" && !e.shiftKey) {
        e.preventDefault();
        // Everything that isn't locked, as Excalidraw's Select all, with the Select tool.
        boardAction.current("selectAll");
        return;
      }
      if (e.ctrlKey || e.metaKey) return;
      // Escape drops a shape being drawn (a line waiting for its second tap).
      if (e.key === "Escape") cancelDrawing.current();
      if (e.key === "Escape" && selection.length) {
        e.preventDefault();
        latest.current.onSelectionChange([]);
        return;
      }
      if ((e.key === "Delete" || e.key === "Backspace") && selection.length) {
        e.preventDefault();
        const targets = unlockedIds(doc, selection);
        if (targets.length) latest.current.onChanges(targets.map((id) => ({ kind: "delete", id })));
        else announce("It's locked. Unlock it first (Ctrl + Shift + L).");
        return;
      }
      // With something selected, the arrow keys nudge it (Shift further) instead of panning the view: Escape
      // clears the selection, and they pan again. A key that is a switch for switch scanning stays the scanner's.
      const nudge = arrowDelta(e.key, e.shiftKey);
      if (nudge && selection.length && !isSwitchKey(e)) {
        e.preventDefault();
        const ids = movingIds(doc, selection);
        if (!ids.length) {
          announce("It's locked. Unlock it first (Ctrl + Shift + L).");
          return;
        }
        const changes = nudgeChanges(doc, ids, nudge.dx, nudge.dy, gridOn(), e.shiftKey ? BIG_GRID_STEPS : 1);
        if (changes.length) latest.current.onChanges(changes, { coalesce: `arrow-move:${ids.join(",")}` });
        announce(`Moved ${nudge.dx < 0 ? "left" : nudge.dx > 0 ? "right" : nudge.dy < 0 ? "up" : "down"}`);
        return;
      }
      const delta = PAN_KEYS[e.key];
      if (!delta) return;
      e.preventDefault();
      const times = e.shiftKey ? 4 : 1;
      vp.set(panBy(s.view, delta[0] * times, delta[1] * times));
    };

    // Focus selects (quietly when it's already the selection), shows the ring and brings the object
    // into view, instantly, so Reduce motion has nothing to stop.
    const focusIn = (e: FocusEvent) => {
      // The board's own ring shows only when Tab, Enter (the skip link) or F6 brought the focus to it.
      // Decided once the key's own handlers have run: one that moves the focus on keydown (F6) can run first.
      if (e.target === el) {
        delete el.dataset.keyboardFocus;
        setTimeout(() => {
          if (document.activeElement === el && (lastKey === "Tab" || lastKey === "Enter" || lastKey === "F6"))
            el.dataset.keyboardFocus = "";
        });
      }
      const part = e.target instanceof Element ? e.target.closest("[data-object-id]") : null;
      const id = part?.getAttribute("data-object-id") ?? null;
      const { document: doc, selection } = latest.current;
      s.focused = id && doc.objects[id] ? id : null;
      drawRing.current();
      if (!s.focused) return;
      const obj = doc.objects[s.focused]!;
      const { width, height } = vp.size();
      const box = boundsOfObjects([obj])!;
      if (!isInView(s.view, box, width, height)) vp.set(centeredOn(s.view, box, width, height));
      if (!lastKey && performance.now() - touchClearedAt < 1000) return;
      // A pen-stroke group's stop selects all its strokes, as its line in the list does.
      const chosen = selectionFor(doc, s.focused, useOpenStrokeGroups.getState().open);
      if (selection.length !== chosen.length || chosen.some((c, i) => selection[i] !== c)) {
        latest.current.onSelectionChange(chosen, s.quietFocus ? { quiet: true } : undefined);
      }
    };
    const focusOut = (e: FocusEvent) => {
      if (e.target === el) delete el.dataset.keyboardFocus;
      const to = e.relatedTarget instanceof Element ? e.relatedTarget : null;
      if (to && el.contains(to)) return; // focusIn sets the next one
      const left = e.target instanceof Element ? e.target : null;
      s.focused = null;
      drawRing.current();
      // An object removed while it had the focus (undo, the outline, another device): the focus stays on
      // the board rather than falling back to the page.
      if (left?.closest("[data-object-id]")) {
        requestAnimationFrame(() => {
          if (!left.isConnected && (!document.activeElement || document.activeElement === document.body)) {
            el.focus({ preventScroll: true });
          }
        });
      }
    };

    // Tab and Shift + Tab walk the objects in reading order, each followed by what's inside it, and then
    // leave the board; Tab into the board lands on the first object, Shift + Tab on the last stop.
    // Caught for the whole page, as the prototype does, since the objects are in stacking order in the DOM.
    const tab = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      const active = document.activeElement;
      if (!active || active === document.body || document.querySelector("dialog[open]")) return;
      const back = e.shiftKey;
      const inBoard = el.contains(active);
      if (!inBoard && !el.isConnected) return;
      let stops: Stop[] | null = null;
      let i: number;
      if (active === el) {
        if (back) return; // the browser goes on to what's before the board
        i = -1;
      } else if (inBoard) {
        stops = boardStops(el, latest.current.document);
        i = stops.findIndex((stop) => stop.el === active);
        if (i < 0) return;
      } else if (!back && active === besideBoard(el, false)) i = -1;
      else if (back && active === besideBoard(el, true)) i = Number.POSITIVE_INFINITY;
      else return;
      stops ??= boardStops(el, latest.current.document);
      if (i === Number.POSITIVE_INFINITY) i = stops.length;
      const target = stops[i + (back ? -1 : 1)]?.el ?? besideBoard(el, !back);
      if (!target) return;
      e.preventDefault();
      target.focus({ preventScroll: el.contains(target) });
    };

    // The last key pressed anywhere, until the pointer is used: what brought the focus to the board.
    let lastKey: string | null = null;
    let lastPointerType = "mouse";
    const noteKey = (e: KeyboardEvent) => {
      // Enter counts only on a link (the "Skip to canvas" link): Enter finishing an edit that hands the focus
      // back to the board isn't the keyboard bringing someone there (the owner's report).
      lastKey = e.key === "Enter" && !(e.target instanceof HTMLAnchorElement) ? "Enter (not a link)" : e.key;
    };
    const notePointer = (e: PointerEvent) => {
      lastKey = null;
      lastPointerType = e.pointerType;
      // A press on the board takes its keyboard outline away, also when it already had the focus.
      if (e.target instanceof Node && el.contains(e.target)) delete el.dataset.keyboardFocus;
    };
    window.addEventListener("keydown", noteKey, true);
    window.addEventListener("pointerdown", notePointer, true);
    el.addEventListener("focusin", focusIn);
    el.addEventListener("focusout", focusOut);
    document.addEventListener("keydown", tab, true);
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    const leave = () => showEraser(null);
    el.addEventListener("pointerleave", leave);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("keydown", key);
    // A double-click on text or a shape edits its text in place (step 13).
    const doubleClick = (e: MouseEvent) => {
      // Found by where it is: the press before it captured the pointer, so the event lands on the board.
      const id = pickableAt(e.target, e.clientX, e.clientY);
      // A formula in text double-clicked: editing starts in it (the owner's request), found by its place among
      // the text's formulas.
      // The math layer doesn't take the pointer, so it's found by where it's drawn.
      const formulas = id
        ? [...el.querySelectorAll(`.mc-board-html > .mc-text-math[data-object-id="${CSS.escape(id)}"] .mc-inline-math`)]
        : [];
      const index = formulas.findIndex((f) => {
        const r = f.getBoundingClientRect();
        return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      });
      // Only Select and Move edit what's double-clicked; any other tool draws or places there instead (its
      // first press may have drawn a shape and gone back to Select: that's not editing either).
      if (id && doubleClickEdits() && startTextEdit.current(id, undefined, undefined, index >= 0 ? index : undefined))
        e.preventDefault();
    };
    el.addEventListener("dblclick", doubleClick);
    // Each press's tool, before anything on the board (the math layer's objects too) handles it.
    const notePress = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      pressTools.current = [...pressTools.current.slice(-1), { tool: s.tool, at: performance.now() }];
    };
    el.addEventListener("pointerdown", notePress, { capture: true });
    // The right-click menu: on an object, it's selected first (unless it's already in the selection); on
    // the empty board, what's selected stays selected and the menu is for it (the owner's request, 1 December
    // 2026), and with nothing selected it's the board's own.
    const contextMenu = (e: MouseEvent) => {
      if (e.target instanceof Element && e.target.closest(".mc-board-html textarea, .mc-embed-live")) return;
      e.preventDefault();
      // A stylus or finger held still (a dot drawn with the pen) is a "right click" to the system: with a
      // drawing tool in hand it's part of the drawing, not a menu (the owner's report).
      if (lastPointerType !== "mouse" && state.current.tool !== "select") return;
      const id = objectUnder(e.target) ?? objectAtPoint(e.clientX, e.clientY);
      const { selection } = latest.current;
      if (id && !selection.includes(id)) latest.current.onSelectionChange([id]);
      setMenu({ x: e.clientX, y: e.clientY, from: el, region: el.closest("#canvas-region") ?? el.parentElement });
    };
    el.addEventListener("contextmenu", contextMenu);
    // A right-click's press doesn't move the focus: focusing an object selects it alone, which would undo a
    // selection of several before the menu opens for it.
    const rightPress = (e: MouseEvent) => {
      if (e.button === 2) e.preventDefault();
    };
    el.addEventListener("mousedown", rightPress);
    // Pictures pasted onto the board or dropped on it (1.8's board-only part): each read as Add object
    // reads one (made smaller if it's big), put in the middle of the view or where it was dropped, and
    // selected. Text and math pasted go to whatever has the focus, as before.
    const addPictures = (files: readonly File[], at: ScreenPoint | null) => {
      const pictures = files.filter((f) => f.type.startsWith("image/"));
      if (!pictures.length) return false;
      const r = el.getBoundingClientRect();
      const centre = toScene(s.view, at ? { x: at.x - r.left, y: at.y - r.top } : { x: r.width / 2, y: r.height / 2 });
      void Promise.all(pictures.map((f) => readPicture(f).catch(() => null))).then((read) => {
        const objects = read.flatMap((p, i) => {
          if (!p) return [];
          const size = boardSize(p.width, p.height);
          const offset = i * PICTURE_STEP;
          return [
            createPicture({
              position: { x: centre.x - size.width / 2 + offset, y: centre.y - size.height / 2 + offset },
              src: p.src,
              size,
            }),
          ];
        });
        if (!objects.length) {
          announce("That file isn't a picture this browser can show.");
          return;
        }
        latest.current.onChanges(objects.map((object) => ({ kind: "add", object })));
        latest.current.onSelectionChange(
          objects.map((o) => o.id),
          { quiet: true },
        );
      });
      return true;
    };
    const paste = (e: ClipboardEvent) => {
      if (e.target instanceof Element && e.target.closest(".mc-board-html")) return;
      if (addPictures([...(e.clipboardData?.files ?? [])], null)) {
        e.preventDefault();
        return;
      }
      // Objects copied on the board: copies of them, a little way off, selected.
      const copied = readClipboard(e.clipboardData?.getData("text/plain") ?? "");
      if (!copied.length) return;
      e.preventDefault();
      const copies = pasteCopies(copied);
      latest.current.onChanges(copies.map((object) => ({ kind: "add", object })));
      latest.current.onSelectionChange(
        copies.map((o) => o.id),
        { quiet: true },
      );
    };
    const hasFiles = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].includes("Files");
    const dragOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      addPictures([...(e.dataTransfer?.files ?? [])], { x: e.clientX, y: e.clientY });
    };
    el.addEventListener("paste", paste);
    el.addEventListener("dragenter", dragOver);
    el.addEventListener("dragover", dragOver);
    el.addEventListener("drop", drop);
    return () => {
      el.removeEventListener("paste", paste);
      el.removeEventListener("dragenter", dragOver);
      el.removeEventListener("dragover", dragOver);
      el.removeEventListener("drop", drop);
      el.removeEventListener("contextmenu", contextMenu);
      el.removeEventListener("mousedown", rightPress);
      window.removeEventListener("keydown", noteKey, true);
      window.removeEventListener("pointerdown", notePointer, true);
      el.removeEventListener("focusin", focusIn);
      el.removeEventListener("focusout", focusOut);
      document.removeEventListener("keydown", tab, true);
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerleave", leave);
      if (edgeFrame) cancelAnimationFrame(edgeFrame);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("keydown", key);
      el.removeEventListener("dblclick", doubleClick);
      if (pinchFrame) cancelAnimationFrame(pinchFrame);
      el.removeEventListener("pointerdown", notePress, { capture: true });
      setPanning(false);
    };
  }, []);

  // The focused object moved, changed or went: the ring follows it.
  useEffect(() => {
    if (state.current.focused) drawRing.current();
  }, [props.document]);

  // A move's preview ends when the moved document is drawn (and the lines that followed it are dropped then).
  useEffect(() => {
    preview.current.clear();
  }, [props.document]);

  // The selection's outline follows the selection and the objects in it.
  useEffect(() => {
    shownDoc.current = shown;
    drawSelection.current();
    if (state.current.focused) drawRing.current();
  }, [shown, props.selection, textEdit]);

  // The handles are as big as the Button size's target: redrawn when that setting (data-targets) changes.
  useEffect(() => {
    if (typeof MutationObserver === "undefined") return;
    const observer = new MutationObserver(() => drawSelection.current());
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-targets"] });
    return () => observer.disconnect();
  }, []);

  useImperativeHandle(ref, (): CanvasController => {
    const s = state.current;
    const vp = () => viewport.current;
    const zoomTo = (zoom: number, around?: ScreenPoint, shift?: ScreenPoint) => {
      const v = vp();
      if (!v) return;
      const { width, height } = v.size();
      const at = around ? v.local(around.x, around.y) : { x: width / 2, y: height / 2 };
      v.set(zoomAround(s.view, zoom, at, shift));
    };
    const origin = () => vp()?.local(0, 0) ?? { x: 0, y: 0 };
    /** Moves the view to `to`: eased over FOCUS_MS, or at once with Reduce motion. Any new move cancels it. */
    const animateTo = (to: Viewport) => {
      const v = vp();
      if (!v) return;
      cancelAnimationFrame(s.focusFrame);
      s.focusFrame = 0;
      if (latest.current.reducedMotion) {
        v.set(to);
        return;
      }
      const from = s.view;
      const start = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, (now - start) / FOCUS_MS);
        v.set(blendViews(from, to, t));
        s.focusFrame = t < 1 ? requestAnimationFrame(step) : 0;
      };
      s.focusFrame = requestAnimationFrame(step);
    };
    const objectsOf = (ids: readonly string[]) => {
      const { objects } = latest.current.document;
      return ids.flatMap((id) => (objects[id] ? [objects[id]] : []));
    };
    return {
      setTool: (tool) => {
        const changed = tool !== s.tool;
        s.tool = tool;
        if (board.current) board.current.dataset.tool = tool;
        cancelDrawing.current();
        // The board says which tool it's on, as the Excalidraw board does, so the toolbar follows.
        if (changed) latest.current.onToolChange(tool);
      },
      zoomIn: () => zoomTo(s.view.s * ZOOM_STEP),
      zoomOut: () => zoomTo(s.view.s / ZOOM_STEP),
      resetZoom: () => zoomTo(1),
      setZoom: zoomTo,
      pan: (dx, dy) => vp()?.set(panBy(s.view, dx, dy)),
      getViewportCenter: () => {
        const v = vp();
        if (!v) return { x: 0, y: 0 };
        const { width, height } = v.size();
        return viewportCenter(s.view, width, height);
      },
      focus: () => board.current?.focus({ preventScroll: true }),
      toScene: (clientX, clientY) => {
        const v = vp();
        return toScene(s.view, v ? v.local(clientX, clientY) : { x: clientX, y: clientY });
      },
      toClient: (point) => {
        const at = toScreen(s.view, point);
        // local(0, 0) is minus the board's corner, so subtracting it adds the corner back.
        const o = origin();
        return { x: at.x - o.x, y: at.y - o.y };
      },
      getZoom: () => s.view.s,
      forwardWheel: (event) => vp()?.wheel(event),
      // Nothing animates yet, so Reduce motion has nothing to stop: fitting and scrolling are instant.
      fitToContent: () => {
        const v = vp();
        const { document: doc } = latest.current;
        const box = boundsOfObjects(objectsOf(doc.order));
        if (!v || !box) return;
        const { width, height } = v.size();
        v.set(fitView(box, width, height));
      },
      scrollToObjects: (ids) => {
        const v = vp();
        const box = boundsOfObjects(objectsOf(ids));
        if (!v || !box) return;
        const { width, height } = v.size();
        if (!isInView(s.view, box, width, height)) v.set(centeredOn(s.view, box, width, height));
      },
      // Step 8, with hit areas and selection: until then no object is found under the pointer.
      // The topmost object whose hit area (objects.tsx) is under the point; the math layer ignores the pointer.
      doubleClickEdits,
      objectAt: (clientX, clientY) => {
        let hits: Element[];
        try {
          hits = document.elementsFromPoint(clientX, clientY);
        } catch {
          return null; // jsdom has no layout
        }
        if (!board.current) return null;
        for (const hit of hits) {
          if (!board.current.contains(hit)) continue;
          const group = hit.closest(".mc-objects > [data-object-id]");
          if (group) return group.getAttribute("data-object-id");
        }
        return null;
      },
      screenBounds: (id) => {
        // As drawn: resized or turned live, or moved by a drag not yet let go (so what follows it, like the
        // link icon, moves with it).
        const obj = objectOf(shownDoc.current, id);
        if (!obj) return null;
        // The object's box unrotated, as the Excalidraw board reports it.
        const box = placedBox(obj);
        const moving = preview.current.ids.includes(id);
        const o = origin();
        const a = toScreen(s.view, {
          x: box.minX + (moving ? preview.current.dx : 0),
          y: box.minY + (moving ? preview.current.dy : 0),
        });
        return {
          left: a.x - o.x,
          top: a.y - o.y,
          width: (box.maxX - box.minX) * s.view.s,
          height: (box.maxY - box.minY) * s.view.s,
        };
      },
      boundsOf: (ids) => boundsOfObjects(objectsOf(ids)),
      // New shapes (step 11) and, in step 12, pen strokes take it.
      setDrawingStyle: (style) => {
        s.drawingStyle = { ...s.drawingStyle, ...style };
      },
      zoomToObject: (id, options) => {
        const v = vp();
        const box = boundsOfObjects(objectsOf([id]));
        if (!v || !box) return;
        const { width, height } = v.size();
        if (!s.focusFrom) s.focusFrom = s.view;
        animateTo(focusView(box, width, height, options));
      },
      bringIntoView: (box, area, options) => {
        const v = vp();
        if (!v) return false;
        const a = v.local(box.left, box.top);
        const b = v.local(box.right, box.bottom);
        const c = v.local(area.left, area.top);
        const d = v.local(area.right, area.bottom);
        const to = bringIntoView(
          s.view,
          { left: a.x, top: a.y, right: b.x, bottom: b.y },
          { left: c.x, top: c.y, right: d.x, bottom: d.y },
          16,
          options?.zoom !== false,
        );
        if (to === s.view) return false;
        animateTo(to);
        return true;
      },
      restoreView: () => {
        const back = s.focusFrom;
        s.focusFrom = null;
        if (back) animateTo(back);
      },
      runAction: (action) => boardAction.current(action),
      pagePicture: async (options) => {
        const el = board.current;
        const svg = el?.querySelector<SVGSVGElement>(".mc-board-svg");
        if (!el || !svg) return null;
        const { document: doc, backdrop } = latest.current;
        const all = [
          ...(backdrop?.order ?? []).map((id) => backdrop!.objects[id]),
          ...doc.order.map((id) => doc.objects[id]),
        ];
        return boardPicture(
          all.filter((o): o is DocObject => Boolean(o) && !(options?.withoutStudents && o!.byStudent)),
          svg,
          el,
        );
      },
      edit: (id) => startTextEdit.current(id) !== false,
      moveTerm: (id) => gridMovesRef.current?.startMove(id, undefined, false) ?? false,
    };
  }, []);

  return (
    <div
      ref={board}
      className="mc-board"
      tabIndex={-1}
      data-tool="select"
      data-theme={props.theme}
      data-grid={props.grid ? "" : undefined}
    >
      {boxGrid ? (
        // While writing in boxes the board's grid is box-sized, so each box is one square of it (Track P, decision 5).
        <svg className="mc-board-grid" aria-hidden="true">
          <g className="mc-grid" data-testid="box-grid">
            <defs>
              <pattern
                id={boxGridId}
                ref={boxPattern}
                patternUnits="userSpaceOnUse"
                width={boxGrid.width}
                height={boxGrid.height}
              >
                <path d={`M ${boxGrid.width} 0 L 0 0 0 ${boxGrid.height}`} />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill={`url(#${boxGridId})`} />
          </g>
        </svg>
      ) : props.grid ? (
        <svg className="mc-board-grid" aria-hidden="true">
          <g className="mc-grid" data-testid="board-grid">
            <defs>
              <pattern id={gridId} ref={gridPattern} patternUnits="userSpaceOnUse" width={GRID_STEP} height={GRID_STEP}>
                <path d={`M ${GRID_STEP} 0 L 0 0 0 ${GRID_STEP}`} />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill={`url(#${gridId})`} />
          </g>
        </svg>
      ) : null}
      {/* Wires are behind every object (the owner's request); their points and letters are in the top layer. */}
      <div className="mc-board-wires" ref={wireLayer}>
        <WireLines doc={props.document} />
      </div>
      <svg className="mc-board-svg" role="group" aria-label="Board">
        <g className="mc-view" ref={viewLayer} transform={viewTransform(INITIAL_VIEWPORT)}>
          <g className="mc-objects">
            <Objects doc={drawn} except={aboveMath} inert={backdropIds} />
          </g>
        </g>
      </svg>
      <div className="mc-board-html" ref={htmlLayer}>
        <MathLayer doc={drawn} inert={backdropIds} {...mathCallbacks} />
      </div>
      {/* What was put on the board after the topmost equation, graph or text with a formula (all drawn in the
          HTML layer) is drawn above that layer, so a newer drawing is on top of them (the owner's request);
          and the selection, its handles and anything being drawn are above everything. */}
      <svg className="mc-board-svg mc-board-top">
        <g className="mc-view-top" ref={topViewLayer} transform={viewTransform(INITIAL_VIEWPORT)}>
          <g className="mc-objects">
            <Objects doc={drawn} only={aboveMath} inert={backdropIds} />
          </g>
          {draft ? (
            <g className="mc-draft" aria-hidden="true" transform={`translate(${draft.position.x} ${draft.position.y})`}>
              {drawObject(draft)}
            </g>
          ) : null}
        </g>
      </svg>
      {/* What isn't the student's drawing (alignment guides, attach points, the selection and its handles) is in
          its own layer, so the dark theme's inversion of the drawing, which is on the layers above, leaves
          it alone. */}
      <svg className="mc-board-chrome" aria-hidden="true">
        <g className="mc-view-chrome" ref={chromeViewLayer} transform={viewTransform(INITIAL_VIEWPORT)}>
          {guides.length ? (
            <g className="mc-align-guides" aria-hidden="true">
              {guides.map((g) => (
                <line
                  key={`${g.axis}${g.at}`}
                  className="mc-align-guide"
                  x1={g.axis === "x" ? g.at : g.from}
                  y1={g.axis === "x" ? g.from : g.at}
                  x2={g.axis === "x" ? g.at : g.to}
                  y2={g.axis === "x" ? g.to : g.at}
                />
              ))}
            </g>
          ) : null}
          {attach ? <AttachPoints doc={shown} ids={attach.ids} hot={attach.hot} zoom={attach.zoom} /> : null}
          {gridEdit && gridBlock && !gridMoves.carry ? (
            <GridMathChrome obj={gridBlock} row={gridEdit.row} index={gridEdit.index} />
          ) : null}
          {gridMoves.carry && carryBlock ? (
            <>
              <GridMathSource obj={carryBlock} from={gridMoves.carry.from} />
              {gridMoves.carry.phase === "place" && gridMoves.carry.spots[gridMoves.carry.at] ? (
                <GridMathSpot obj={carryBlock} spot={gridMoves.carry.spots[gridMoves.carry.at]!} />
              ) : null}
            </>
          ) : null}
          {gridMoves.drag && dragBlock?.type === "gridMath" ? (
            <>
              <GridMathSource obj={dragBlock} from={gridMoves.drag.from} />
              {gridMoves.drag.spot ? <GridMathSpot obj={dragBlock} spot={gridMoves.drag.spot} /> : null}
            </>
          ) : null}
          {readBlock && gridReading ? <GridMathReading obj={readBlock} cellId={gridReading.cellId} /> : null}
        </g>
        <g className="mc-selection" aria-hidden="true">
          <g ref={outlines} />
          <polygon
            ref={groupOutline}
            className="mc-selection-group"
            data-testid="selection-group"
            visibility="hidden"
          />
          <g ref={handles} className="mc-handles" />
          <rect ref={selectBox} className="mc-select-box" visibility="hidden" />
          <polygon ref={ring} className="mc-focus-ring" visibility="hidden" />
          <circle ref={eraserRing} className="mc-eraser-ring" r={ERASER_RADIUS_PX} visibility="hidden" />
        </g>
      </svg>
      {tableEdit ? (
        // The table being edited draws its own "not plotted" icons, so the board's are hidden: never two.
        <style>{`.mc-board [data-part="skipped"][data-table="${CSS.escape(tableEdit)}"] { display: none; }`}</style>
      ) : null}
      <div className="mc-board-html mc-board-html-top" ref={htmlTopLayer}>
        <ConnectionPoints
          doc={props.document}
          selection={props.selection}
          editing={tableEdit ?? gridEdit?.id ?? carried?.id ?? dragBlock?.id ?? null}
          onConnect={props.onConnect}
          onDisconnectPoint={props.onDisconnectPoint}
          onMoveLabel={props.onMoveLabel}
        />
        {tableEdit && objectOf(props.document, tableEdit)?.type === "table" ? (
          <TableEditor
            key={tableEdit}
            table={effectiveTable(props.document, objectOf(props.document, tableEdit) as Table)}
            yFilled={isFilled(props.document, objectOf(props.document, tableEdit) as Table)}
            onChange={(cells, coalesce) => changeTable(tableEdit, cells, coalesce)}
            onFinish={() => finishTableEdit(tableEdit)}
            onDetails={() => latest.current.onEditRequest?.(tableEdit)}
          />
        ) : null}
        {gridEdit && gridBlock && !gridMoves.carry ? (
          <GridMathEditor
            key={gridEdit.n}
            block={gridBlock}
            at={{ row: gridEdit.row, index: gridEdit.index }}
            onChange={changeGrid}
            onMove={moveGridAt}
            onFinish={(byKeyboard) => finishGridEdit(gridEdit.n, byKeyboard)}
            onPickUp={() => gridMoves.startMove(gridEdit.id, { row: gridEdit.row, index: gridEdit.index })}
          />
        ) : null}
        {gridMoves.carry && carryBlock ? (
          <GridMathTools
            block={carryBlock}
            mode={gridMoves.carry.phase}
            status={carryStatus(carryBlock, gridMoves.carry)}
            onPickUp={gridMoves.pickChosen}
            onPreviousTerm={() => gridMoves.stepTerm(-1)}
            onNextTerm={() => gridMoves.stepTerm(1)}
            onPreviousSpot={() => gridMoves.stepSpot(-1)}
            onNextSpot={() => gridMoves.stepSpot(1)}
            onPlace={gridMoves.place}
            onCancel={() => gridMoves.cancel()}
          />
        ) : gridEdit && gridBlock ? (
          <GridMathTools
            block={gridBlock}
            mode="writing"
            empty={!cellOf(gridBlock, gridEdit.row, gridEdit.index)?.content.trim()}
            onPickUp={() => gridMoves.startMove(gridEdit.id, { row: gridEdit.row, index: gridEdit.index })}
            onDeleteBox={() => gridMoves.deleteBox(gridEdit.id, { row: gridEdit.row, index: gridEdit.index })}
          />
        ) : null}
        {gridMoves.drag && dragBlock?.type === "gridMath" ? (
          <GridMathGhost block={dragBlock} from={gridMoves.drag.from} at={gridMoves.drag.scene} />
        ) : null}
        {textEdit ? (
          <TextEditor
            key={textEdit.id ?? "new"}
            edit={textEdit}
            onFinish={(v) => finishTextEdit.current(v)}
            onStyle={(key) => styleTextEdit.current(key)}
          />
        ) : null}
      </div>
      {menu ? (
        <ContextMenu
          at={menu}
          label="Board"
          title={(() => {
            // What it's for, as the design titles it: the one thing selected, or how many, or the board.
            const picked = props.selection.map((id) => props.document.objects[id]).filter(Boolean);
            if (picked.length === 1) return typeName(picked[0]!);
            return picked.length > 1 ? `${picked.length} objects` : "Board";
          })()}
          container={menu.region}
          items={menuItems(props.document, props.selection, copiedStyle !== null, {
            wrap: Boolean(props.onWrapInFrame),
            empty: Boolean(props.onEmptyFrame),
            link: Boolean(props.onEditLink),
            graphLink: Boolean(props.onLinkGraph),
            grid: props.onGridChange ? Boolean(props.grid) : undefined,
            snap: props.onSnapToGridChange ? Boolean(props.snapToGrid) : undefined,
          }).map(([action, label, extra]) => ({
            label,
            onSelect: () => boardAction.current(action),
            shortcut: SHORTCUTS[action],
            ...extra,
          }))}
          onClose={(returnFocus) => {
            const from = menu.from;
            setMenu(null);
            if (returnFocus && from?.isConnected) from.focus({ preventScroll: true });
          }}
        />
      ) : null}
      {notice ? (
        <div className="mc-board-notice" aria-hidden="true" data-testid="board-notice">
          {notice}
        </div>
      ) : null}
    </div>
  );
}
