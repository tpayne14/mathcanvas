import { useEffect, useImperativeHandle, useRef, useState } from "react";
import { announce } from "../../a11y/announcer";
import { ContextMenu } from "../../ui/base/ContextMenu";
import type { MenuItem } from "../../ui/base/Menu";
import { boardPicture, copyToClipboard, type PictureKind } from "./boardPicture";
import { clipboardText, copiedObjects, pasteCopies, readClipboard } from "../../doc/clipboard";
import { createPicture } from "../../doc/factories";
import { boardSize, readPicture } from "../../ui/pictures";
import { createText, DEFAULT_FONT_SIZE, DEFAULT_STYLE } from "../../doc/factories";
import { displayName } from "../../doc/naming";
import { snapEnds } from "../../doc/bindings";
import {
  isLineKind,
  objectOf,
  type DocObject,
  type ObjectId,
  type ObjectPatch,
  type ObjectStyle,
  type Point,
  type WorkspaceDocument,
} from "../../doc/types";
import { fingerDistance, Pinch } from "../../ui/pinch";
import type { CanvasChange, CanvasController, CanvasTool, CanvasViewProps } from "../types";
import "./board.css";
import {
  boundsOfObjects,
  LABEL_FONT_SIZE,
  localBox,
  midpointAlong,
  placedBox,
  rotatePoint,
  rotationCenter,
} from "./drawing";
import { besideBoard, boardStops, cachedReadingOrder, focusRingCorners, pixels, type Stop } from "./focus";
import { arrowDelta, moveChanges, movingIds } from "./moving";
import { addPoint, fingerPans, strokeFrom } from "./pen";
import { isLineTool, shapeFromDrag, shapeKindFor } from "./shapes";
import { handleLayout, resizeBy, resizeChange, rotationTo, type Corner, type Resize } from "./resizing";
import { addToSelection, boxBetween, clickSelection, objectsInBox } from "./selection";
import { MathLayer } from "./MathLayer";
import { TextEditor, type TextEdit } from "./TextEditor";
import { Objects } from "./ObjectView";
import { drawObject, FRAME_NAME_GAP, FRAME_NAME_SIZE, labelWidth } from "./objects";
import {
  applyWheel,
  centeredOn,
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

/** The object as a resize would leave it, for drawing its handles during the drag. */
function resizedPreview(obj: DocObject, r: Resize): DocObject {
  const change = resizeChange(obj, r);
  return change?.kind === "update" ? ({ ...obj, ...change.patch } as DocObject) : obj;
}

/**
 * The right-click menu's frame items, as on the Excalidraw board: "Wrap selection in frame" for a selection
 * that isn't all frames, and "Remove all elements from frame" for one frame with things in it.
 */
function frameMenuItems(
  doc: WorkspaceDocument,
  selection: readonly ObjectId[],
  wrap: ((ids: readonly ObjectId[]) => void) | undefined,
  empty: ((frameId: ObjectId) => void) | undefined,
): MenuItem[] {
  const items: MenuItem[] = [];
  const chosen = selection.map((id) => objectOf(doc, id)).filter((o): o is DocObject => Boolean(o));
  const loose = chosen.filter((o) => o.type !== "frame");
  if (wrap && loose.length)
    items.push({ label: "Wrap selection in frame", onSelect: () => wrap(loose.map((o) => o.id)) });
  const frame = chosen.length === 1 && chosen[0]!.type === "frame" ? chosen[0]! : null;
  if (empty && frame && doc.order.some((id) => doc.objects[id]?.frameId === frame.id))
    items.push({ label: "Remove all elements from frame", onSelect: () => empty(frame.id) });
  return items;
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

export default function SvgCanvas(props: CanvasViewProps) {
  const { ref } = props;
  const board = useRef<HTMLDivElement>(null);
  const viewLayer = useRef<SVGGElement>(null);
  const htmlLayer = useRef<HTMLDivElement>(null);
  const ring = useRef<SVGPolygonElement>(null);
  const outlines = useRef<SVGGElement>(null);
  const handles = useRef<SVGGElement>(null);
  /** Puts back a resize or turn's preview once the changed document draws (set by the gesture effect). */
  const clearHandlePreview = useRef<(restoreHandles?: boolean, drawn?: boolean) => void>(() => {});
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
  // Text being edited in place (step 13), and the object it's for.
  const [textEdit, setTextEdit] = useState<TextEdit | null>(null);
  const editing = useRef<TextEdit | null>(null);
  /** Starts editing a text object's text or a shape's, in place (Enter, a double-click), or new text at a point. */
  const startTextEdit = useRef((id: ObjectId | null, at?: Point) => {
    const { document: doc } = latest.current;
    let edit: TextEdit | null = null;
    const obj = id ? objectOf(doc, id) : undefined;
    if (!id && at) {
      const style = state.current.drawingStyle;
      edit = {
        id: null,
        kind: "text",
        at,
        fontSize: DEFAULT_FONT_SIZE,
        color: style.stroke ?? DEFAULT_STYLE.stroke,
        rotation: 0,
        value: "",
        name: "New text",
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
      };
    } else if (obj?.type === "shape") {
      const line = obj.kind === "line" || obj.kind === "arrow";
      const local = line ? midpointAlong(obj.points) : { x: obj.size.width / 2, y: obj.size.height / 2 };
      const turned = rotatePoint(local, rotationCenter(obj), obj.rotation);
      edit = {
        id: obj.id,
        kind: "label",
        at: { x: obj.position.x + turned.x, y: obj.position.y + turned.y },
        fontSize: LABEL_FONT_SIZE,
        color: obj.style.stroke,
        width: line ? Math.max(120, obj.size.width) : labelWidth(obj.kind, obj.size.width),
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
          ...createText({ text: value, position: edit.at }),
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
    // Back to the board, on what was edited, so its keys go on working.
    requestAnimationFrame(() => {
      const root = board.current;
      if (
        !root ||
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
    const obj = s.focused ? latest.current.document.objects[s.focused] : undefined;
    if (!el) return;
    if (!obj || !board.current) {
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
    const { document: doc, selection } = latest.current;
    const view = state.current.view;
    const ids = selection.filter((id) => objectOf(doc, id));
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
    drawHandles.current(ids.length === 1 ? objectOf(doc, ids[0]!)! : null);
  });

  /**
   * The resize and rotation handles of the one selected object (step 10), in screen pixels: a target of
   * `--mc-size-target` (the Button size's) round a small visible dot, at its corners or, when it's too
   * small on screen for them to sit 8 px apart, one below it; and one above it to turn it.
   */
  const drawHandles = useRef((obj: DocObject | null) => {
    const group = handles.current;
    if (!group) return;
    if (!obj || !board.current) {
      group.replaceChildren();
      return;
    }
    const target = targetSize(board.current);
    const layout = handleLayout(obj, state.current.view, target);
    const wanted: [string, ScreenPoint][] = [
      ...(layout.corners ?? []).map((at, i): [string, ScreenPoint] => [String(i), at]),
      ...(layout.single ? [["single", layout.single] as [string, ScreenPoint]] : []),
      ...(layout.rotate ? [["rotate", layout.rotate] as [string, ScreenPoint]] : []),
    ];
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
      const dot = document.createElementNS(SVG_NS, "circle");
      dot.setAttribute("class", name === "rotate" ? "mc-handle-dot mc-handle-rotate" : "mc-handle-dot");
      const title = document.createElementNS(SVG_NS, "title");
      title.textContent = label;
      g.append(title, hit, dot);
      group.append(g);
    };
    layout.corners?.forEach((at, i) => add(String(i), at, "Drag to resize"));
    if (layout.single) add("single", layout.single, "Drag to resize");
    if (layout.rotate) add("rotate", layout.rotate, "Drag to turn");
  });

  /**
   * A move's live preview (step 9): the moving objects' groups, their HTML in the math layer and their
   * outlines and ring shifted by (dx, dy) canvas units, without touching the document; cleared when the
   * moved document is drawn (or straight away if nothing changed).
   */
  const preview = useRef({
    ids: [] as ObjectId[],
    show(ids: readonly ObjectId[], dx: number, dy: number) {
      const root = board.current;
      if (!root) return;
      this.ids = [...ids];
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
      for (const id of this.ids) {
        const sel = `[data-object-id="${CSS.escape(id)}"]`;
        root.querySelector(`.mc-objects > ${sel}`)?.removeAttribute("transform");
        const html = root.querySelector<HTMLElement>(`.mc-board-html > ${sel}`);
        if (html) html.style.translate = "";
      }
      outlines.current?.removeAttribute("transform");
      ring.current?.removeAttribute("transform");
      this.ids = [];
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
        if (htmlLayer.current) {
          htmlLayer.current.style.transform = `translate(${view.tx}px, ${view.ty}px) scale(${view.s})`;
        }
        s.drawn = view;
        if (s.focused) drawRing.current();
        drawSelection.current();
      }
      if (view.s !== s.reportedZoom) {
        s.reportedZoom = view.s;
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
    // A press on an object with Select (step 8), or a Shift + drag box on the empty board, until the pointer comes up.
    let press: {
      id: number;
      object: ObjectId;
      shift: boolean;
      start: ScreenPoint;
      /** It was already the one selected object when pressed (a click then picks what's behind it). */
      alone?: boolean;
      /** Once it's past 4 px with the object selected: what moves, and by how much so far (canvas units). */
      moving?: { ids: ObjectId[]; dx: number; dy: number };
    } | null = null;
    let box: { id: number; start: ScreenPoint } | null = null;
    // A shape being drawn (step 11): where it started, and a line's start after one tap (the second ends it).
    let drawing: { id: number; start: Point; startScreen: ScreenPoint } | null = null;
    let lineStart: Point | null = null;
    // A pen stroke being drawn (step 12), and whether a stylus has drawn on this board yet.
    let stroke: { id: number; origin: Point; points: readonly Point[] } | null = null;
    let stylusSeen = false;
    const drawingStyle = () => s.drawingStyle;
    /** Adds the drawn shape, selected, and goes back to Select, as the Excalidraw board does. */
    const finishShape = (start: Point, end: Point | null) => {
      const kind = shapeKindFor(s.tool);
      setDraft(null);
      lineStart = null;
      if (!kind) return;
      let shape = shapeFromDrag(kind, start, end, drawingStyle());
      // A line or arrow drawn from or to a shape is joined to it, its end put on the shape's edge (bindings.ts).
      if (isLineTool(s.tool) && end) {
        const doc = latest.current.document;
        const joinAt = (p: Point) => {
          const r = el.getBoundingClientRect();
          const on = toScreen(s.view, p);
          const id = objectAtPoint(r.left + on.x, r.top + on.y);
          const target = id ? objectOf(doc, id) : undefined;
          return target && !(target.type === "shape" && isLineKind(target.kind)) ? target.id : undefined;
        };
        const from = joinAt(start);
        const to = joinAt(end);
        if ((from || to) && from !== to)
          shape = snapEnds(doc, { ...shape, ...(from ? { from } : {}), ...(to ? { to } : {}) });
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
      setDraft(null);
    };
    // A drag on a resize or rotation handle (step 10), with what it shows so far.
    let handle: {
      id: number;
      object: ObjectId;
      kind: "resize" | "rotate";
      corner: Corner;
      resize?: Resize;
      rotation?: number;
    } | null = null;
    // What a handle drag's preview changed, to put back unless the drawing changed it since.
    let undo: {
      el: Element;
      attr?: string;
      style?: keyof CSSStyleDeclaration & string;
      set: string;
      was: string | null;
    }[] = [];
    const showAttr = (el: Element | null, attr: string, value: string) => {
      if (!el) return;
      undo.push({ el, attr, set: value, was: el.getAttribute(attr) });
      el.setAttribute(attr, value);
    };
    const showStyle = (
      el: HTMLElement | null,
      style: "left" | "top" | "width" | "height" | "transform",
      value: string,
    ) => {
      if (!el) return;
      undo.push({ el, style, set: value, was: el.style[style] });
      el.style[style] = value;
    };
    /**
     * Puts back what the preview changed, unless the board has drawn something new there since. With
     * `drawn`, the document has just drawn the change: what's there now is right, even where it reads the
     * same as the preview did (a turn's angle), so nothing is put back.
     */
    const clearPreview = (restoreHandles = true, drawn = false) => {
      const was = el.dataset.handling !== undefined;
      if (drawn) undo = [];
      for (const u of undo.reverse()) {
        if (u.attr) {
          if (u.el.getAttribute(u.attr) !== u.set) continue;
          if (u.was === null) u.el.removeAttribute(u.attr);
          else u.el.setAttribute(u.attr, u.was);
        } else if (u.style) {
          const st = (u.el as HTMLElement).style;
          if (st[u.style as "left"] !== u.set) continue;
          st[u.style as "left"] = u.was ?? "";
        }
      }
      undo = [];
      delete el.dataset.handling;
      // The handles followed the preview; back where the object is.
      if (was && restoreHandles) drawSelection.current();
    };
    clearHandlePreview.current = clearPreview;
    /** Shows a resize or turn on the object's drawing and its HTML, without touching the document. */
    const previewHandle = (
      obj: DocObject,
      transform: string,
      html: Partial<Record<"left" | "top" | "width" | "height" | "transform", string>> | undefined,
      shown: DocObject,
    ) => {
      clearPreview(false);
      el.dataset.handling = "";
      // The handles stay visible, at the object's corners as it's being resized or turned (the owner's request).
      drawHandles.current(shown);
      const sel = `[data-object-id="${CSS.escape(obj.id)}"]`;
      showAttr(el.querySelector(`.mc-objects > ${sel} > g[transform]`), "transform", transform);
      const box = el.querySelector<HTMLElement>(`.mc-board-html > ${sel}`);
      for (const [k, v] of Object.entries(html ?? {})) showStyle(box, k as "left", v!);
    };
    let pinch: { zoom: number; scale: Pinch; anchor: { x: number; y: number } } | null = null;

    const setPanning = (on: boolean) => {
      if (on) el.dataset.panning = "";
      else delete el.dataset.panning;
    };
    const twoFingers = () => {
      const [a, b] = [...touches.values()];
      return { middle: { x: (a!.x + b!.x) / 2, y: (a!.y + b!.y) / 2 }, distance: fingerDistance(a!, b!) };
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
    const eraseAt = (at: ScreenPoint) => {
      if (!erasing) return;
      const id = objectAtPoint(at.x, at.y);
      if (!id || erasing.ids.has(id)) return;
      erasing.ids.add(id);
      el.querySelector(`.mc-objects > [data-object-id="${CSS.escape(id)}"]`)?.setAttribute("data-erasing", "");
    };
    const down = (e: PointerEvent) => {
      // Another press (the second of a double-click) keeps the object in front.
      cancelPickBehind();
      const middleButton = e.pointerType === "mouse" && e.button === 1;
      if (e.pointerType === "mouse" && e.button !== 0 && !middleButton) return;
      // A graph's slider or its typed value (the math layer) takes its own pointer, as on the Excalidraw board.
      if (!middleButton && e.target instanceof Element && e.target.closest(".mc-board-html :is(input, textarea)"))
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
          clearPreview();
          // A second finger landing cancels the stroke and pinches instead.
          if (stroke) {
            stroke = null;
            setDraft(null);
          }
          const { middle, distance } = twoFingers();
          const m = vp.local(middle.x, middle.y);
          pinch = { zoom: s.view.s, scale: new Pinch(distance), anchor: toScene(s.view, m) };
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
      if (!middleButton && s.tool === "text") {
        // The Text tool: a tap places a text box there to type into (step 13).
        drawing = { id: e.pointerId, start: toScene(s.view, vp.local(at.x, at.y)), startScreen: at };
        capture();
        return;
      }
      if (!middleButton && s.tool === "eraser") {
        // The Eraser (1.8): what it touches, as a drag goes over it, is shown faded, and goes when it lifts.
        erasing = { id: e.pointerId, ids: new Set() };
        eraseAt(at);
        capture();
        return;
      }
      if (!middleButton && s.tool === "freehand") {
        if (e.pointerType === "pen") stylusSeen = true;
        if (fingerPans(e.pointerType, Boolean(latest.current.stylusOnly), stylusSeen)) {
          // Once a stylus has drawn, with "Only a stylus draws" on, a finger moves the board.
          capture();
          startDrag(e.pointerId, at);
          return;
        }
        const origin = toScene(s.view, vp.local(at.x, at.y));
        stroke = { id: e.pointerId, origin, points: [{ x: 0, y: 0 }] };
        setDraft(strokeFrom(origin, stroke.points, s.drawingStyle, "draft"));
        capture();
        return;
      }
      if (!middleButton && shapeKindFor(s.tool)) {
        // A shape tool draws wherever it's pressed, over objects too.
        drawing = { id: e.pointerId, start: lineStart ?? toScene(s.view, vp.local(at.x, at.y)), startScreen: at };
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
        if (grip) {
          const name = grip.dataset.boardHandle!;
          handle = {
            id: e.pointerId,
            object: grip.dataset.objectHandle!,
            kind: name === "rotate" ? "rotate" : "resize",
            corner: (name === "single" ? 2 : Number(name) || 0) as Corner,
          };
          capture();
          return;
        }
        // Select picks what's under the pointer (its hit area, objects.tsx), topmost first.
        const object = named ?? objectUnder(e.target);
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
          const next = clickSelection(selection, object, e.shiftKey);
          if (next !== selection) latest.current.onSelectionChange(next);
          press = { id: e.pointerId, object, shift: e.shiftKey, start: at, alone };
          capture();
          return;
        }
        if (e.shiftKey) {
          // Shift + drag on the empty board draws a selection box.
          box = { id: e.pointerId, start: at };
          capture();
          return;
        }
      }
      if (!middleButton && !PANNING_TOOLS.has(s.tool)) return;
      capture();
      startDrag(e.pointerId, at);
    };

    const move = (e: PointerEvent) => {
      if (e.pointerType === "touch" && touches.has(e.pointerId)) {
        touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pinch && touches.size >= 2) {
          const { middle, distance } = twoFingers();
          vp.set(pinchView(pinch.zoom, pinch.anchor, vp.local(middle.x, middle.y), pinch.scale.scale(distance)));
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
          setDraft(strokeFrom(stroke.origin, points, s.drawingStyle, "draft"));
        }
        return;
      }
      if (drawing && e.pointerId === drawing.id) {
        const kind = shapeKindFor(s.tool);
        if (!kind || (!lineStart && !moved(drawing.startScreen, { x: e.clientX, y: e.clientY }))) return;
        setDraft(
          shapeFromDrag(kind, drawing.start, toScene(s.view, vp.local(e.clientX, e.clientY)), drawingStyle(), "draft"),
        );
        return;
      }
      if (lineStart && !drawing && isLineTool(s.tool)) {
        // After a line's first tap it follows the pointer to where the second tap will end it.
        const kind = shapeKindFor(s.tool)!;
        setDraft(
          shapeFromDrag(kind, lineStart, toScene(s.view, vp.local(e.clientX, e.clientY)), drawingStyle(), "draft"),
        );
        return;
      }
      if (handle && e.pointerId === handle.id) {
        const obj = objectOf(latest.current.document, handle.object);
        if (!obj) return;
        const scene = toScene(s.view, vp.local(e.clientX, e.clientY));
        const fmt = (n: number) => Number(n.toFixed(3));
        if (handle.kind === "rotate") {
          handle.rotation = rotationTo(obj, scene, e.altKey);
          const c = rotationCenter(obj);
          previewHandle(
            obj,
            `translate(${fmt(obj.position.x)} ${fmt(obj.position.y)}) rotate(${handle.rotation} ${fmt(c.x)} ${fmt(c.y)})`,
            { transform: `rotate(${handle.rotation}deg)` },
            { ...obj, rotation: handle.rotation },
          );
        } else {
          const r = resizeBy(obj, handle.corner, scene, e.shiftKey);
          handle.resize = r;
          const b = localBox(obj);
          previewHandle(
            obj,
            `translate(${fmt(r.position.x)} ${fmt(r.position.y)}) rotate(${obj.rotation} ${fmt(r.center.x)} ${fmt(r.center.y)}) scale(${fmt(r.sx)} ${fmt(r.sy)})`,
            {
              left: `${r.position.x + b.minX * r.sx}px`,
              top: `${r.position.y + b.minY * r.sy}px`,
              width: `${(b.maxX - b.minX) * r.sx}px`,
              height: `${(b.maxY - b.minY) * r.sy}px`,
            },
            resizedPreview(obj, r),
          );
        }
        return;
      }
      if (press && e.pointerId === press.id) {
        // Dragging a selected object moves the selection (and what's in any frame in it), previewed live.
        const at = { x: e.clientX, y: e.clientY };
        const { document: doc, selection } = latest.current;
        if (!press.moving) {
          if (!moved(press.start, at) || !selection.includes(press.object)) return;
          press.moving = { ids: movingIds(doc, selection), dx: 0, dy: 0 };
          el.dataset.moving = "";
        }
        press.moving.dx = (at.x - press.start.x) / s.view.s;
        press.moving.dy = (at.y - press.start.y) / s.view.s;
        preview.current.show(press.moving.ids, press.moving.dx, press.moving.dy);
        return;
      }
      if (!drag || e.pointerId !== drag.id) return;
      vp.set(dragBy(s.view, e.clientX - drag.last.x, e.clientY - drag.last.y));
      drag.last = { x: e.clientX, y: e.clientY };
    };

    const up = (e: PointerEvent) => {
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
          latest.current.onChanges([{ kind: "add", object: strokeFrom(done.origin, done.points, s.drawingStyle) }]);
        }
        return;
      }
      if (drawing?.id === e.pointerId && s.tool === "text") {
        const { start } = drawing;
        drawing = null;
        if (e.type === "pointerup") startTextEdit.current(null, start);
        return;
      }
      if (drawing?.id === e.pointerId) {
        const { start, startScreen } = drawing;
        drawing = null;
        if (e.type !== "pointerup") {
          cancelDrawing.current();
          return;
        }
        const end = toScene(s.view, vp.local(at.x, at.y));
        if (moved(startScreen, at) || lineStart) finishShape(start, end);
        else if (isLineTool(s.tool)) {
          // One tap: the line starts here, and the next tap ends it.
          lineStart = start;
        } else finishShape(start, null);
        return;
      }
      if (handle?.id === e.pointerId) {
        const done = handle;
        handle = null;
        const obj = objectOf(latest.current.document, done.object);
        let change: CanvasChange | null = null;
        if (obj && e.type === "pointerup") {
          if (done.kind === "rotate" && done.rotation !== undefined && done.rotation !== obj.rotation) {
            change = { kind: "update", id: obj.id, patch: { rotation: done.rotation } };
          } else if (done.resize) change = resizeChange(obj, done.resize);
        }
        // One change for the whole drag, one undo step ("Resized Oval", "Rotated Oval").
        if (change) {
          latest.current.onChanges([change]);
          // Cleared when the changed document draws; this catches a change the app didn't take.
          setTimeout(clearPreview, 500);
        } else clearPreview();
        return;
      }
      if (press?.id === e.pointerId) {
        const move = press.moving;
        if (move) {
          // The whole drag is one change, so one undo step ("Moved Rectangle 1").
          delete el.dataset.moving;
          press = null;
          const changes =
            e.type === "pointerup" ? moveChanges(latest.current.document, move.ids, move.dx, move.dy) : [];
          if (changes.length) {
            latest.current.onChanges(changes);
            // Cleared when the moved document draws; this catches a change the app didn't take.
            setTimeout(() => preview.current.clear(), 500);
          } else preview.current.clear();
          return;
        }
        // A click (not a drag) on an object in a larger selection makes it the only one.
        if (!moved(press.start, at)) {
          const { selection } = latest.current;
          const next = clickSelection(selection, press.object, press.shift, true);
          if (!press.shift && next.join() !== selection.join()) latest.current.onSelectionChange(next);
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
          const picked = objectsInBox(latest.current.document, boxBetween(toScene(s.view, a), toScene(s.view, b)));
          const { selection } = latest.current;
          const next = addToSelection(selection, picked);
          if (next !== selection) latest.current.onSelectionChange(next);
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
        const changes = moveChanges(doc, ids, step.dx, step.dy);
        if (changes.length) latest.current.onChanges(changes, { coalesce: `arrow-move:${ids.join(",")}` });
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
        // Removes the selection (or the focused object, if it isn't selected), then lands on the next
        // object in reading order (or the one before), quietly, so the deletion is what's said.
        e.preventDefault();
        const targets = selection.includes(id) ? selection.filter((t) => doc.objects[t]) : [id];
        const doomed = new Set(targets);
        const order = cachedReadingOrder(doc);
        const at = order.indexOf(id);
        const next =
          order.slice(at + 1).find((o) => !doomed.has(o)) ??
          order
            .slice(0, at)
            .reverse()
            .find((o) => !doomed.has(o));
        const nextEl = next
          ? el.querySelector<SVGGElement>(`.mc-objects > [data-object-id="${CSS.escape(next)}"]`)
          : null;
        if (nextEl) {
          s.quietFocus = true;
          nextEl.focus({ preventScroll: true });
          s.quietFocus = false;
        } else el.focus({ preventScroll: true });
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
      // Ctrl + C copies the selection, Ctrl + X cuts it; Ctrl + V (the paste event) puts copies back.
      const copyKey = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey ? e.key.toLowerCase() : "";
      if (onBoard && (copyKey === "c" || copyKey === "x")) {
        const { document: doc, selection } = latest.current;
        const chosen = selection.filter((id) => doc.objects[id]);
        if (!chosen.length) return;
        e.preventDefault();
        const objects = copiedObjects(doc, chosen);
        void navigator.clipboard?.writeText(clipboardText(objects)).catch((error: unknown) => console.warn(error));
        if (copyKey === "x") latest.current.onChanges(objects.map((o) => ({ kind: "delete", id: o.id })));
        else announce(`Copied ${objects.length === 1 ? "1 object" : `${objects.length} objects`}`);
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
      // Enter with one text or shape selected edits its text in place (step 13); math is the app's.
      if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey && !e.metaKey && selection.length === 1) {
        const only = objectOf(doc, selection[0]!);
        if ((only?.type === "text" || only?.type === "shape") && startTextEdit.current(only.id)) {
          e.preventDefault();
          return;
        }
      }
      // Ctrl + A selects everything; Escape clears the selection; Delete removes it (step 8).
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a" && !e.shiftKey) {
        e.preventDefault();
        if (doc.order.length) latest.current.onSelectionChange([...doc.order]);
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
        latest.current.onChanges(selection.filter((id) => doc.objects[id]).map((id) => ({ kind: "delete", id })));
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
      if (selection.length !== 1 || selection[0] !== s.focused) {
        latest.current.onSelectionChange([s.focused], s.quietFocus ? { quiet: true } : undefined);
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
    const noteKey = (e: KeyboardEvent) => {
      lastKey = e.key;
    };
    const notePointer = () => {
      lastKey = null;
    };
    window.addEventListener("keydown", noteKey, true);
    window.addEventListener("pointerdown", notePointer, true);
    el.addEventListener("focusin", focusIn);
    el.addEventListener("focusout", focusOut);
    document.addEventListener("keydown", tab, true);
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("keydown", key);
    // A double-click on text or a shape edits its text in place (step 13).
    const doubleClick = (e: MouseEvent) => {
      // Found by where it is: the press before it captured the pointer, so the event lands on the board.
      const id = objectUnder(e.target) ?? objectAtPoint(e.clientX, e.clientY);
      if (id && s.tool === "select" && startTextEdit.current(id)) e.preventDefault();
    };
    el.addEventListener("dblclick", doubleClick);
    // The right-click menu: on an object, it's selected first (unless it's already in the selection); on
    // the empty board, the selection is cleared, so a copy takes the whole board.
    const contextMenu = (e: MouseEvent) => {
      if (e.target instanceof Element && e.target.closest(".mc-board-html textarea, .mc-embed-live")) return;
      e.preventDefault();
      const id = objectUnder(e.target) ?? objectAtPoint(e.clientX, e.clientY);
      const { selection } = latest.current;
      if (id && !selection.includes(id)) latest.current.onSelectionChange([id]);
      else if (!id && selection.length) latest.current.onSelectionChange([]);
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
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("keydown", key);
      el.removeEventListener("dblclick", doubleClick);
      setPanning(false);
    };
  }, []);

  // The focused object moved, changed or went: the ring follows it.
  useEffect(() => {
    if (state.current.focused) drawRing.current();
  }, [props.document]);

  // The selection's outline follows the selection and the objects in it.
  useEffect(() => {
    preview.current.clear();
    // The document drew: a resize or turn shows as the document now says.
    clearHandlePreview.current(true, true);
    drawSelection.current();
  }, [props.document, props.selection]);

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
        const [obj] = objectsOf([id]);
        if (!obj) return null;
        // The object's box unrotated, as the Excalidraw board reports it.
        const box = placedBox(obj);
        const o = origin();
        const a = toScreen(s.view, { x: box.minX, y: box.minY });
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
    };
  }, []);

  return (
    <div ref={board} className="mc-board" tabIndex={-1} data-tool="select" data-theme={props.theme}>
      <svg className="mc-board-svg" role="group" aria-label="Board">
        <g className="mc-view" ref={viewLayer} transform={viewTransform(INITIAL_VIEWPORT)}>
          <g className="mc-objects">
            <Objects doc={props.document} />
          </g>
          {draft ? (
            <g className="mc-draft" aria-hidden="true" transform={`translate(${draft.position.x} ${draft.position.y})`}>
              {drawObject(draft)}
            </g>
          ) : null}
        </g>
        <g className="mc-selection" aria-hidden="true">
          <g ref={outlines} />
          <g ref={handles} className="mc-handles" />
          <rect ref={selectBox} className="mc-select-box" visibility="hidden" />
          <polygon ref={ring} className="mc-focus-ring" visibility="hidden" />
        </g>
      </svg>
      <div className="mc-board-html" ref={htmlLayer}>
        <MathLayer doc={props.document} {...mathCallbacks} />
        {textEdit ? (
          <TextEditor key={textEdit.id ?? "new"} edit={textEdit} onFinish={(v) => finishTextEdit.current(v)} />
        ) : null}
      </div>
      {menu ? (
        <ContextMenu
          at={menu}
          label="Board"
          container={menu.region}
          items={[
            { label: "Copy to clipboard as PNG", onSelect: () => copyPicture.current("png") },
            { label: "Copy to clipboard as SVG", onSelect: () => copyPicture.current("svg") },
            ...frameMenuItems(props.document, props.selection, props.onWrapInFrame, props.onEmptyFrame),
          ]}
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
