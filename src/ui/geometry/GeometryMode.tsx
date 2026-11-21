import { Check, Redo2, Square, Undo2, Volume2 } from "lucide-react";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { announce } from "../../a11y/announcer";
import type { WorkspaceActions } from "../../doc/actions";
import { newId, nextFigureStyle } from "../../doc/factories";
import { displayName } from "../../doc/naming";
import type { Figure, FigureStyle, Geometry, Point } from "../../doc/types";
import { POLYGON_MAX, POLYGON_MIN } from "../../doc/types";
import {
  addedLabel,
  describeFigure,
  describeGeometry,
  describeSide,
  describeVertex,
  figuresWith,
  groupName,
  movedFigureLabel,
  movedSideLabel,
  movedVertexLabel,
  removedLabel,
  restyledLabel,
  selectedLabel,
} from "../../math/geoDescribe";
import {
  addPolygon,
  duplicateFigures,
  movePoints,
  nextPointNames,
  nudgedValue,
  nudgeOffset,
  pointsOfFigures,
  removeFigures,
  restyleFigures,
  roundTo,
  sameContent,
  shiftPoints,
  sideEnds,
  tidyPoint,
  type GeoContent,
} from "../../math/geoEdits";
import { centroid, figureName, figurePoints, formatCoords, pointsById } from "../../math/geoMeasure";
import { geoGridStep, shapeCorners, type ShapeTool } from "../../math/geoShapes";
import { useMediaQuery, useSettings } from "../../settings/settings";
import { geometryCommand } from "../../voice/geometryCommands";
import { setModeCommands, type ModeCommands } from "../../voice/voice";
import { Button } from "../Button";
import { spotAt, type Spot } from "../floatingMenu";
import { Island } from "../Island";
import { ReadingStrip } from "../ReadingStrip";
import { VoiceIsland, VoiceStrip } from "../VoiceControls";
import { FigureMenu } from "./FigureMenu";
import { GEOMETRY_TOOLS, isShapeTool, type GeometryTool } from "./geometryTools";
import { geoFrame } from "./geoFrame";
import { GeometryView, type PolygonDraft } from "./GeometryView";

/** A press that moves less than this (screen pixels) is a tap. */
const TAP_SLOP = 6;
/** How big each grab spot is on screen, in pixels (a comfortable touch target). */
const HANDLE = 44;
/** Room around the enlarged geometry, in pixels. */
const MARGIN = 16;
/** How close (screen pixels) a polygon's corner must be put to a gridline crossing to land on it. */
const CAPTURE = 14;
/** How far in and out the view zooms: board units per unit. */
const MIN_UNIT = 4;
const MAX_UNIT = 400;

type View = Pick<Geometry, "center" | "unit">;

/** What a press holds: a corner, the middle of a side, or a whole shape. */
type Target =
  | { readonly kind: "vertex"; readonly pointId: string }
  | { readonly kind: "side"; readonly figureId: string; readonly index: number }
  | { readonly kind: "body"; readonly figureId: string };

const targetKey = (t: Target) =>
  t.kind === "vertex"
    ? `vertex:${t.pointId}`
    : t.kind === "side"
      ? `side:${t.figureId}:${t.index}`
      : `body:${t.figureId}`;

function parseTarget(key: string | undefined): Target | null {
  const [kind, id, index] = (key ?? "").split(":");
  if (kind === "vertex" && id) return { kind, pointId: id };
  if (kind === "side" && id && index !== undefined) return { kind, figureId: id, index: Number(index) };
  if (kind === "body" && id) return { kind, figureId: id };
  return null;
}

type Client = { readonly x: number; readonly y: number };

/** A press under way. */
type Drag =
  | {
      /** A shape from the sidebar (or the canvas with its tool chosen), where it would go now. */
      readonly kind: "new";
      readonly tool: ShapeTool;
      readonly pointerId: number;
      readonly at: Point | null;
      readonly client: Client;
      readonly from: Client;
      readonly moved: boolean;
    }
  | {
      readonly kind: "move";
      readonly pointerId: number;
      readonly target: Target;
      readonly start: Point;
      readonly original: GeoContent;
      readonly current: GeoContent;
      readonly client: Client;
      readonly from: Client;
      readonly moved: boolean;
      /** A whole shape over the sidebar: letting go deletes it. */
      readonly overSidebar: boolean;
      /** Shift held: a tap adds the shape to what's selected, or takes it out. */
      readonly adding: boolean;
    }
  | {
      /** A box dragged across an empty part: the shapes wholly inside it are selected. */
      readonly kind: "box";
      readonly pointerId: number;
      readonly client: Client;
      readonly from: Client;
      readonly moved: boolean;
      readonly adding: boolean;
      readonly boxed: readonly string[];
    };

/** A polygon being drawn corner by corner. `cursor`: the keyboard's crosshair, where the next corner goes. */
interface Poly {
  readonly corners: readonly Point[];
  readonly hover: Point | null;
  readonly cursor: Point | null;
}

/** One grab spot. */
interface Handle {
  readonly target: Target;
  readonly at: Point;
  readonly label: string;
}

export interface GeometryModeProps {
  geometry: Geometry;
  actions: WorkspaceActions;
  /** The board is dark: the shapes are drawn inverted, as on the board. */
  dark: boolean;
  onClose(): void;
  read: { supported: boolean; speaking: boolean; read(text: string): void; stop(): void };
  history: { canUndo: boolean; canRedo: boolean; undoLabel?: string; redoLabel?: string };
}

/** The grab spots for these shapes: each one's middle, each corner (once), and the middle of each side. */
function handlesOf(content: GeoContent): Handle[] {
  const byId = pointsById(content);
  const out: Handle[] = [];
  const seen = new Set<string>();
  for (const figure of content.figures) {
    const corners = figurePoints(figure, byId);
    const name = figureName(figure, byId);
    out.push({
      target: { kind: "body", figureId: figure.id },
      at: centroid(corners),
      label: `${name}, the whole shape. ${describeFigure(figure, byId)}`,
    });
    corners.forEach((p, i) => {
      if (!seen.has(p.id)) {
        seen.add(p.id);
        out.push({ target: { kind: "vertex", pointId: p.id }, at: p, label: describeVertex(content, p.id) });
      }
      if (figure.type !== "polygon") return;
      const q = corners[(i + 1) % corners.length]!;
      out.push({
        target: { kind: "side", figureId: figure.id, index: i },
        at: { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 },
        label: describeSide(content, figure, i),
      });
    });
  }
  return out;
}

/** The shapes a press on `target` is about: a corner's shapes, or the one shape. */
function figuresOf(content: GeoContent, target: Target): Figure[] {
  if (target.kind === "vertex") return figuresWith(content, target.pointId);
  return content.figures.filter((f) => f.id === target.figureId);
}

/**
 * What's in the geometry once `target`, pressed at `start`, is dragged to `at`.
 * Free, to a hundredth of a grid step (`precision`): a corner's new place, or
 * how far a side or shape moved (so its lengths stay exactly as they were).
 */
function dragged(original: GeoContent, target: Target, start: Point, at: Point, precision: number): GeoContent {
  const dx = roundTo(at.x - start.x, precision);
  const dy = roundTo(at.y - start.y, precision);
  if (target.kind === "vertex") {
    const p = original.geoPoints.find((g) => g.id === target.pointId);
    if (!p) return original;
    const to = { x: roundTo(p.x + (at.x - start.x), precision), y: roundTo(p.y + (at.y - start.y), precision) };
    return movePoints(original, new Map([[p.id, to]]));
  }
  const figure = original.figures.find((f) => f.id === target.figureId);
  if (!figure) return original;
  if (target.kind === "side") return shiftPoints(original, sideEnds(figure, target.index) ?? [], dx, dy);
  return shiftPoints(original, pointsOfFigures(original, [figure.id]), dx, dy);
}

/** What a finished drag did, in words (`after` is the geometry as it is now). */
function movedLabel(after: GeoContent, target: Target): string {
  if (target.kind === "vertex") return movedVertexLabel(after, target.pointId);
  const figure = after.figures.find((f) => f.id === target.figureId);
  if (!figure) return "Moved a shape";
  return target.kind === "side" ? movedSideLabel(after, figure, target.index) : movedFigureLabel(after, figure);
}

/**
 * Geometry mode: a geometry object enlarged to fill most of the screen, with a
 * sidebar of shapes to drag onto it (or tap, then tap where it goes), and a
 * Polygon tool that draws one corner at a time. Select drags a corner to
 * reshape a shape (only that corner moves), the middle of a side to slide it,
 * and the shape itself to move it; a tap opens its options beside it. Move and
 * zoom is the only tool that moves the view. Every change is saved straight away
 * as its own undo step.
 *
 * Every corner, side and shape also has a grab spot that takes keyboard focus:
 * arrow keys move it a gridline, Enter opens its options, Delete removes the shape.
 */
export function GeometryMode({ geometry, actions, dark, onClose, read, history }: GeometryModeProps) {
  const titleId = useId();
  const keysId = useId();
  const phone = useMediaQuery("(width < 48rem)");
  const letters = useSettings((s) => s.letterShortcuts);
  const [tool, setTool] = useState<GeometryTool>("select");
  const [drag, setDrag] = useState<Drag | null>(null);
  const [menu, setMenu] = useState<{ ids: readonly string[]; anchor: Spot; byKeyboard: boolean } | null>(null);
  const [liveView, setLiveView] = useState<View | null>(null);
  const [poly, setPoly] = useState<Poly | null>(null);
  const [focusRequest, setFocusRequest] = useState<string | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const plot = useRef<HTMLDivElement>(null);
  const sidebar = useRef<HTMLDivElement>(null);
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 });
  const name = displayName(geometry);
  const view: View = liveView ?? { center: geometry.center, unit: geometry.unit };
  const content: GeoContent = useMemo(
    () => ({ geoPoints: geometry.geoPoints, figures: geometry.figures }),
    [geometry.geoPoints, geometry.figures],
  );
  const { width: W, height: H } = geometry.size;
  const step = geoGridStep(view.unit);
  const span = { width: W / view.unit, height: H / view.unit };
  const frame = geoFrame({ size: geometry.size, ...view });

  // ------------------------------------------------------------ layout

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const measure = () => setStageSize({ width: el.offsetWidth, height: el.offsetHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // The geometry as it is on the board, scaled up to fit: the same view and shape.
  const scale = Math.max(0.1, Math.min((stageSize.width - 2 * MARGIN) / W, (stageSize.height - 2 * MARGIN) / H));

  // ------------------------------------------------------------ where things are

  /** Where a place on screen is in the geometry's units, and whether it's inside its box. */
  const toUnits = (clientX: number, clientY: number): { at: Point; inside: boolean } => {
    const box = plot.current?.getBoundingClientRect();
    if (!box?.width || !box.height) return { at: { x: 0, y: 0 }, inside: false };
    const inside = clientX >= box.left && clientX <= box.right && clientY >= box.top && clientY <= box.bottom;
    const local = { x: ((clientX - box.left) / box.width) * W, y: ((clientY - box.top) / box.height) * H };
    return { at: frame.fromBox(local), inside };
  };
  /** Where a point (in the geometry's units) is on screen. */
  const toClient = (p: Point): Client => {
    const box = plot.current?.getBoundingClientRect();
    if (!box?.width) return { x: 0, y: 0 };
    const k = box.width / W;
    const local = frame.toBox(p);
    return { x: box.left + local.x * k, y: box.top + local.y * k };
  };
  /** A polygon's corner where the pointer is: on a gridline crossing within 14 pixels of one (see tidyPoint). */
  const tidy = (at: Point) => tidyPoint(at, step, view.unit * scale, CAPTURE);
  const overSidebar = (x: number, y: number) => {
    const box = sidebar.current?.getBoundingClientRect();
    return Boolean(box && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom);
  };
  const middle = (): Point => view.center;
  const byId = pointsById(content);

  // ------------------------------------------------------------ changes

  const save = (next: GeoContent, label: string, coalesce?: string) =>
    actions.setGeometryContent(geometry.id, next, label, coalesce);

  const place = (shape: ShapeTool, at: Point, focus: boolean) => {
    const corners = shapeCorners(shape, at, span, step);
    const added = addPolygon(content, corners, nextFigureStyle(content.figures.length), newId);
    save(added.content, addedLabel(added.figure, added.content, name));
    setTool("select");
    if (focus) setFocusRequest(`body:${added.figure.id}`);
  };

  const remove = (ids: readonly string[]) => {
    const figures = content.figures.filter((f) => ids.includes(f.id));
    if (!figures.length) return;
    save(removeFigures(content, ids), removedLabel(figures, byId));
    setMenu(null);
  };

  /**
   * Shapes selected, with their options beside them: beside the whole of them
   * (shapes are big, so beside where one was tapped would be over it).
   */
  const select = (ids: readonly string[], at: Client, byKeyboard: boolean) => {
    if (!ids.length) {
      setMenu(null);
      return;
    }
    const anchor = onScreen(ids) ?? spotAt(at);
    setMenu({ ids, anchor, byKeyboard });
    if (ids.length > 1) {
      const figures = content.figures.filter((f) => ids.includes(f.id));
      announce(`${selectedLabel(figures, byId)}. Delete removes them.`);
    }
  };

  /**
   * Where shapes are on screen: around all their points, with room for their
   * grab spots, as far as they're in view (so the options open beside what can be seen).
   */
  const onScreen = (ids: readonly string[]): Spot | null => {
    const box = plot.current?.getBoundingClientRect();
    const points = pointsOfFigures(content, ids)
      .map((id) => byId.get(id))
      .filter((p): p is NonNullable<typeof p> => Boolean(p))
      .map(toClient);
    if (!points.length || !box) return null;
    const pad = HANDLE / 2;
    const clampX = (x: number) => Math.min(box.right, Math.max(box.left, x));
    const clampY = (y: number) => Math.min(box.bottom, Math.max(box.top, y));
    return {
      left: clampX(Math.min(...points.map((p) => p.x)) - pad),
      right: clampX(Math.max(...points.map((p) => p.x)) + pad),
      top: clampY(Math.min(...points.map((p) => p.y)) - pad),
      bottom: clampY(Math.max(...points.map((p) => p.y)) + pad),
    };
  };
  const selected = menu ? content.figures.filter((f) => menu.ids.includes(f.id)) : [];

  /** The shapes wholly inside a box on screen, from one corner to the other. */
  const inBox = (a: Client, b: Client): string[] => {
    const [left, right] = [Math.min(a.x, b.x), Math.max(a.x, b.x)];
    const [top, bottom] = [Math.min(a.y, b.y), Math.max(a.y, b.y)];
    return content.figures
      .filter((f) =>
        figurePoints(f, byId).every((p) => {
          const c = toClient(p);
          return c.x >= left && c.x <= right && c.y >= top && c.y <= bottom;
        }),
      )
      .map((f) => f.id);
  };

  // ------------------------------------------------------------ drawing a polygon

  /** Ends the polygon being drawn: kept if it has enough corners. */
  const finishPolygon = (corners: readonly Point[], byKeyboard: boolean) => {
    setPoly(null);
    setTool("select");
    if (corners.length < POLYGON_MIN) {
      announce("A polygon needs at least 3 corners. Stopped drawing it.");
      return;
    }
    const added = addPolygon(content, corners, nextFigureStyle(content.figures.length), newId);
    save(added.content, addedLabel(added.figure, added.content, name));
    if (byKeyboard) setFocusRequest(`body:${added.figure.id}`);
  };

  /** A corner added where the pointer or the keyboard's cursor is, or the shape closed if that's the first corner. */
  const addCorner = (now: Poly, at: Point, closing: boolean, byKeyboard: boolean) => {
    if (closing && now.corners.length >= POLYGON_MIN) {
      finishPolygon(now.corners, byKeyboard);
      return;
    }
    const last = now.corners[now.corners.length - 1];
    if (last && Math.hypot(last.x - at.x, last.y - at.y) < 1e-6) return;
    const corners = [...now.corners, at];
    if (corners.length >= POLYGON_MAX) {
      finishPolygon(corners, byKeyboard);
      return;
    }
    setPoly({ ...now, corners });
    const names = nextPointNames(content.geoPoints, corners.length);
    const more =
      corners.length >= POLYGON_MIN
        ? byKeyboard
          ? `Enter on corner ${names[0]} closes the shape.`
          : `Tap corner ${names[0]} again, or press Enter, to close the shape.`
        : "";
    announce(`Corner ${names[corners.length - 1]} at ${formatCoords(at)}. ${corners.length} corners. ${more}`.trim());
  };

  /**
   * Is `at` on the first corner (close enough to close the shape)? From the
   * keyboard, exactly on it; with the pointer, within half a grab spot of it.
   */
  const onFirstCorner = (now: Poly, at: Point, byKeyboard: boolean) => {
    const first = now.corners[0];
    if (!first || now.corners.length < POLYGON_MIN) return false;
    if (byKeyboard) return Math.hypot(first.x - at.x, first.y - at.y) < 1e-6;
    const a = frame.toBox(first);
    const b = frame.toBox(at);
    return Math.hypot(a.x - b.x, a.y - b.y) * scale <= HANDLE / 2;
  };

  const startKeyboardPolygon = () => {
    const c = view.center;
    const cursor = { x: Math.round(c.x / step) * step, y: Math.round(c.y / step) * step };
    setTool("polygon");
    setPoly({ corners: [], hover: null, cursor });
    requestAnimationFrame(() => plot.current?.focus());
    announce(
      `Polygon. The cursor is at ${formatCoords(cursor)}. Arrow keys move it, Enter puts a corner there. Enter on the first corner closes the shape; Backspace takes back the last corner; Escape stops.`,
    );
  };

  // ------------------------------------------------------------ tools

  const chooseTool = (next: GeometryTool, byKeyboard: boolean) => {
    setMenu(null);
    setPoly(null);
    if (byKeyboard && isShapeTool(next)) {
      // From the keyboard, a shape goes straight in the middle, ready to move with the arrow keys.
      place(next, middle(), true);
      return;
    }
    if (byKeyboard && next === "polygon") {
      startKeyboardPolygon();
      return;
    }
    const chosen = tool === next && next !== "select" && next !== "pan" ? "select" : next;
    setTool(chosen);
    if (chosen === "polygon") setPoly({ corners: [], hover: null, cursor: null });
    const info = GEOMETRY_TOOLS.find((t) => t.tool === chosen)!;
    announce(
      isShapeTool(chosen)
        ? `${info.label}. Tap where it goes.`
        : chosen === "polygon"
          ? "Polygon. Tap each corner; tap the first corner again, or press Enter, to close it."
          : chosen === "pan"
            ? "Move and zoom. Drag to move the view, pinch or scroll to zoom."
            : "Select. Drag a corner to reshape a shape, its middle to move it, or the middle of a side to slide it. Tap a shape for its options.",
    );
  };

  // ------------------------------------------------------------ pointer

  // Listeners outlive the render that made them: they read state, and call
  // these, through here, so a change never starts from the shapes as they were.
  const latest = useRef({
    tool,
    toUnits,
    content,
    drag,
    poly,
    place,
    remove,
    save,
    select,
    selected,
    inBox,
    view,
    saved: { center: geometry.center, unit: geometry.unit },
    size: geometry.size,
    step,
    tidy,
    addCorner,
    onFirstCorner,
  });
  useEffect(() => {
    latest.current = {
      tool,
      toUnits,
      content,
      drag,
      poly,
      place,
      remove,
      save,
      select,
      selected,
      inBox,
      view,
      saved: { center: geometry.center, unit: geometry.unit },
      size: geometry.size,
      step,
      tidy,
      addCorner,
      onFirstCorner,
    };
  });

  const dragTo = (now: Drag, client: Client): Drag => {
    const moved = now.moved || Math.hypot(client.x - now.from.x, client.y - now.from.y) > TAP_SLOP;
    const { at, inside } = latest.current.toUnits(client.x, client.y);
    if (now.kind === "new") return { ...now, client, moved, at: inside ? at : null };
    if (now.kind === "box")
      return { ...now, client, moved, boxed: moved ? latest.current.inBox(now.from, client) : [] };
    return {
      ...now,
      client,
      moved,
      current: moved ? dragged(now.original, now.target, now.start, at, latest.current.step / 100) : now.original,
      overSidebar: now.target.kind === "body" && overSidebar(client.x, client.y),
    };
  };

  /** Follows a press until it's let go, wherever the pointer goes. */
  const follow = (pointerId: number) => {
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      const now = latest.current.drag;
      if (now) setDrag(dragTo(now, { x: e.clientX, y: e.clientY }));
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
      const last = latest.current.drag;
      setDrag(null);
      if (!last || e.type === "pointercancel") return;
      const now = dragTo(last, { x: e.clientX, y: e.clientY });
      const { content: all, place: placeNow, remove: removeNow, save: saveNow, select: selectNow } = latest.current;
      if (now.kind === "new") {
        if (now.at) placeNow(now.tool, now.at, false);
        return;
      }
      const before = now.adding ? latest.current.selected.map((f) => f.id) : [];
      if (now.kind === "box") {
        if (!now.moved) return;
        selectNow([...before, ...now.boxed.filter((id) => !before.includes(id))], now.client, false);
        return;
      }
      if (!now.moved) {
        // A tap: its shape's options, beside it. With Shift, it joins what's selected, or leaves it.
        const ids = figuresOf(all, now.target).map((f) => f.id);
        const id = ids[0];
        if (!id) return;
        if (!now.adding) selectNow([id], now.client, false);
        else if (before.includes(id))
          selectNow(
            before.filter((b) => b !== id),
            now.client,
            false,
          );
        else selectNow([...before, id], now.client, false);
        return;
      }
      if (now.overSidebar && now.target.kind === "body") {
        removeNow([now.target.figureId]);
        return;
      }
      if (!sameContent(now.current, all)) saveNow(now.current, movedLabel(now.current, now.target));
    };
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
  };

  // Move and zoom: one finger or the mouse moves the view, two fingers pinch it.
  // The view changes live, and is saved as one undo step once every finger is up.
  const fingers = useRef(new Map<number, Client>());
  const gesture = useRef<{ view: View; mid: Client; spread: number } | null>(null);
  const startGesture = () => {
    const pts = [...fingers.current.values()];
    const mid = { x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length };
    const spread = pts.length > 1 ? Math.hypot(pts[0]!.x - pts[1]!.x, pts[0]!.y - pts[1]!.y) : 0;
    gesture.current = { view: liveViewRef.current ?? latest.current.view, mid, spread };
  };
  const liveViewRef = useRef<View | null>(null);
  const showView = (next: View | null) => {
    liveViewRef.current = next;
    setLiveView(next);
  };
  const commitView = () => {
    const live = liveViewRef.current;
    showView(null);
    if (!live) return;
    const { center, unit } = latest.current.saved;
    if (Math.abs(live.unit - unit) > 1e-9 || Math.hypot(live.center.x - center.x, live.center.y - center.y) > 1e-9)
      actions.setGeometryView(geometry.id, live);
  };
  /** The view with the unit point under `mid` (on screen) at `nowMid`, zoomed to `unit`. */
  const viewAround = (from: View, mid: Client, nowMid: Client, unit: number): View => {
    const box = plot.current?.getBoundingClientRect();
    const size = latest.current.size;
    if (!box?.width) return from;
    const k = box.width / size.width;
    const local = (c: Client) => ({ x: (c.x - box.left) / k, y: (c.y - box.top) / k });
    const held = geoFrame({ size, ...from }).fromBox(local(mid));
    const there = local(nowMid);
    return {
      unit,
      center: { x: held.x - (there.x - size.width / 2) / unit, y: held.y + (there.y - size.height / 2) / unit },
    };
  };
  const clampUnit = (u: number) => Math.min(MAX_UNIT, Math.max(MIN_UNIT, u));

  const panDown = (e: PointerEvent) => {
    e.preventDefault();
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    startGesture();
    if (fingers.current.size > 1) return;
    const move = (ev: PointerEvent) => {
      if (!fingers.current.has(ev.pointerId)) return;
      fingers.current.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      const g = gesture.current;
      if (!g) return;
      const pts = [...fingers.current.values()];
      const mid = {
        x: pts.reduce((s, p) => s + p.x, 0) / pts.length,
        y: pts.reduce((s, p) => s + p.y, 0) / pts.length,
      };
      const spread = pts.length > 1 ? Math.hypot(pts[0]!.x - pts[1]!.x, pts[0]!.y - pts[1]!.y) : 0;
      const unit = g.spread > 0 && spread > 0 ? clampUnit((g.view.unit * spread) / g.spread) : g.view.unit;
      showView(viewAround(g.view, g.mid, mid, unit));
    };
    const up = (ev: PointerEvent) => {
      if (!fingers.current.delete(ev.pointerId)) return;
      if (fingers.current.size) {
        startGesture();
        return;
      }
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
      gesture.current = null;
      commitView();
    };
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
  };

  // Presses on the geometry, seen before anything in it.
  useEffect(() => {
    const el = plot.current;
    if (!el) return;
    const down = (e: PointerEvent) => {
      const { tool: current, toUnits: where, content: all } = latest.current;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (current === "pan") {
        panDown(e);
        return;
      }
      if (latest.current.drag) return;
      e.preventDefault();
      e.stopPropagation();
      const adding = e.shiftKey;
      if (!adding) setMenu(null);
      const client = { x: e.clientX, y: e.clientY };
      const { at } = where(client.x, client.y);
      if (isShapeTool(current)) {
        setDrag({ kind: "new", tool: current, pointerId: e.pointerId, at, client, from: client, moved: false });
        follow(e.pointerId);
        return;
      }
      if (current === "polygon") {
        const now = latest.current.poly ?? { corners: [], hover: null, cursor: null };
        const corner = latest.current.tidy(at);
        latest.current.addCorner({ ...now, cursor: null }, corner, latest.current.onFirstCorner(now, at, false), false);
        return;
      }
      const spot =
        e.target instanceof Element ? e.target.closest<HTMLElement | SVGElement>("[data-target], [data-figure]") : null;
      const target =
        parseTarget(spot?.dataset.target) ??
        (spot?.dataset.figure ? ({ kind: "body", figureId: spot.dataset.figure } as const) : null);
      if (!target) {
        setDrag({ kind: "box", pointerId: e.pointerId, client, from: client, moved: false, adding, boxed: [] });
        follow(e.pointerId);
        return;
      }
      setDrag({
        kind: "move",
        pointerId: e.pointerId,
        target,
        start: at,
        original: all,
        current: all,
        client,
        from: client,
        moved: false,
        overSidebar: false,
        adding,
      });
      follow(e.pointerId);
    };
    // Where the next corner of a polygon would go, as the pointer moves over the shapes.
    const hover = (e: PointerEvent) => {
      const now = latest.current.poly;
      if (latest.current.tool !== "polygon" || !now || e.pointerType === "touch") return;
      const { at, inside } = latest.current.toUnits(e.clientX, e.clientY);
      setPoly({ ...now, hover: inside ? latest.current.tidy(at) : null, cursor: null });
    };
    // Scrolling zooms with Move and zoom, around the pointer; the view is saved once the wheel stops.
    let wheelTimer = 0;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      if (latest.current.tool !== "pan") return;
      const from = liveViewRef.current ?? latest.current.view;
      const unit = clampUnit(from.unit * Math.exp(-e.deltaY * 0.0015));
      const at = { x: e.clientX, y: e.clientY };
      showView(viewAround(from, at, at, unit));
      window.clearTimeout(wheelTimer);
      wheelTimer = window.setTimeout(commitView, 300);
    };
    // Ctrl + click is a right-click on a Mac: no menu over the shapes.
    const contextMenu = (e: MouseEvent) => {
      if (e.ctrlKey) e.preventDefault();
    };
    el.addEventListener("pointerdown", down, true);
    el.addEventListener("pointermove", hover);
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("contextmenu", contextMenu);
    return () => {
      window.clearTimeout(wheelTimer);
      el.removeEventListener("pointerdown", down, true);
      el.removeEventListener("pointermove", hover);
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("contextmenu", contextMenu);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reads the latest state through `latest`
  }, []);

  /** A press on a sidebar item: a tap chooses it; a drag brings a shape out onto the geometry. */
  const sidebarPress = useRef<{ tool: GeometryTool; pointerId: number; dragged: boolean } | null>(null);
  const onToolPointerDown = (e: React.PointerEvent, item: GeometryTool) => {
    if (!isShapeTool(item) || (e.pointerType === "mouse" && e.button !== 0)) return;
    const from = { x: e.clientX, y: e.clientY };
    const pointerId = e.pointerId;
    sidebarPress.current = { tool: item, pointerId, dragged: false };
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId || sidebarPress.current?.dragged) return;
      if (Math.hypot(ev.clientX - from.x, ev.clientY - from.y) <= TAP_SLOP) return;
      sidebarPress.current = { tool: item, pointerId, dragged: true };
      window.removeEventListener("pointermove", move, true);
      setMenu(null);
      setPoly(null);
      const client = { x: ev.clientX, y: ev.clientY };
      const { at, inside } = latest.current.toUnits(client.x, client.y);
      setDrag({ kind: "new", tool: item, pointerId, at: inside ? at : null, client, from, moved: true });
      follow(pointerId);
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", up, true);
    };
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", up, true);
  };

  // ------------------------------------------------------------ keyboard

  const ARROWS: Record<string, [-1 | 0 | 1, -1 | 0 | 1]> = {
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    ArrowUp: [0, 1],
    ArrowDown: [0, -1],
  };

  const onHandleKey = (e: ReactKeyboardEvent, handle: Handle) => {
    const arrow = ARROWS[e.key];
    const target = handle.target;
    if (arrow) {
      e.preventDefault();
      const count = e.shiftKey ? 5 : 1;
      let next: GeoContent;
      if (target.kind === "vertex") {
        const p = byId.get(target.pointId);
        if (!p) return;
        const d = nudgeOffset(p, arrow[0], arrow[1], step, count);
        next = movePoints(content, new Map([[p.id, { x: p.x + d.x, y: p.y + d.y }]]));
      } else {
        const figure = content.figures.find((f) => f.id === target.figureId);
        if (!figure) return;
        const ids =
          target.kind === "side" ? (sideEnds(figure, target.index) ?? []) : pointsOfFigures(content, [figure.id]);
        // The first corner goes to the next gridline; the rest move with it.
        const first = byId.get(ids[0] ?? "");
        if (!first) return;
        const d = nudgeOffset(first, arrow[0], arrow[1], step, count);
        next = shiftPoints(content, ids, d.x, d.y);
      }
      save(next, movedLabel(next, target), `geo:${geometry.id}:${targetKey(target)}`);
      return;
    }
    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      e.stopPropagation();
      remove(
        figuresOf(content, target)
          .map((f) => f.id)
          .slice(0, 1),
      );
      requestAnimationFrame(() => sidebar.current?.querySelector<HTMLElement>("[aria-pressed=true]")?.focus());
    }
  };

  /**
   * Arrow keys and Enter on the geometry itself: the keyboard's polygon, moving
   * the view, or a shape in the middle. True when the key was used.
   */
  const onPlotKey = (e: KeyboardEvent): boolean => {
    const arrow = ARROWS[e.key];
    if (tool === "polygon" && poly) {
      const cursor = poly.cursor ?? {
        x: Math.round(view.center.x / step) * step,
        y: Math.round(view.center.y / step) * step,
      };
      if (arrow) {
        e.preventDefault();
        const count = e.shiftKey ? 5 : 1;
        const next = {
          x: nudgedValue(cursor.x, arrow[0], step, count),
          y: nudgedValue(cursor.y, arrow[1], step, count),
        };
        setPoly({ ...poly, cursor: next, hover: null });
        const closing = onFirstCorner(poly, next, true);
        announce(`${formatCoords(next)}${closing ? `, on corner ${nextPointNames(content.geoPoints, 1)[0]}` : ""}`);
        return true;
      }
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        if (!poly.cursor) {
          // Enter with a polygon drawn by pointer closes it.
          if (poly.corners.length >= POLYGON_MIN) finishPolygon(poly.corners, true);
          else setPoly({ ...poly, cursor });
          return true;
        }
        addCorner(poly, cursor, onFirstCorner(poly, cursor, true), true);
        return true;
      }
    }
    if (tool === "pan" && (arrow || e.key === "+" || e.key === "=" || e.key === "-")) {
      e.preventDefault();
      const from = view;
      const next: View = arrow
        ? {
            unit: from.unit,
            center: {
              x: from.center.x + (arrow[0] * span.width) / 10,
              y: from.center.y + (arrow[1] * span.height) / 10,
            },
          }
        : { center: from.center, unit: clampUnit(from.unit * (e.key === "-" ? 1 / 1.25 : 1.25)) };
      actions.setGeometryView(geometry.id, next, undefined, `geo-view:${geometry.id}`);
      return true;
    }
    if (e.key === "Enter" && isShapeTool(tool)) {
      e.preventDefault();
      place(tool, middle(), true);
      return true;
    }
    return false;
  };

  const closeMenu = () => {
    const open = menu;
    setMenu(null);
    if (open?.byKeyboard && open.ids[0]) setFocusRequest(`body:${open.ids[0]}`);
  };

  // Tool keys, Enter and Backspace for a polygon, Delete for what's selected, Ctrl + A,
  // and Escape: stops a polygon or a drag, closes the options, puts the tool back to Select, then leaves.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target instanceof HTMLElement ? e.target : null;
      const typing = Boolean(target?.closest("input, textarea, select, math-field, [contenteditable=true]"));
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        if (latest.current.drag) setDrag(null);
        else if (poly && (poly.corners.length || poly.cursor)) {
          setPoly(null);
          setTool("select");
          announce("Stopped drawing the polygon");
        } else if (menu) closeMenu();
        else if (latest.current.tool !== "select") chooseTool("select", false);
        else onClose();
        return;
      }
      if (target === plot.current && !e.ctrlKey && !e.metaKey && !e.altKey && onPlotKey(e)) {
        e.stopPropagation();
        return;
      }
      // A polygon drawn with the pointer: Enter closes it, Backspace takes back its last corner.
      if (poly && !typing) {
        if (e.key === "Backspace" && poly.corners.length) {
          e.preventDefault();
          e.stopPropagation();
          setPoly({ ...poly, corners: poly.corners.slice(0, -1) });
          announce(`Took back the last corner. ${poly.corners.length - 1} corners.`);
          return;
        }
        if (e.key === "Enter" && !poly.cursor && target !== plot.current && poly.corners.length >= POLYGON_MIN) {
          e.preventDefault();
          finishPolygon(poly.corners, false);
          return;
        }
      }
      if ((e.key === "Delete" || e.key === "Backspace") && selected.length && !typing && !latest.current.drag) {
        e.preventDefault();
        e.stopPropagation();
        const byKeyboard = menu?.byKeyboard;
        remove(selected.map((f) => f.id));
        requestAnimationFrame(() =>
          (byKeyboard ? sidebar.current?.querySelector<HTMLElement>("[aria-pressed=true]") : plot.current)?.focus(),
        );
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "a" && !typing) {
        e.preventDefault();
        e.stopPropagation();
        const everything = latest.current.content.figures.map((f) => f.id);
        if (!everything.length) {
          announce("There are no shapes yet");
          return;
        }
        setTool("select");
        setPoly(null);
        const box = plot.current?.getBoundingClientRect();
        select(everything, box ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : { x: 0, y: 0 }, true);
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1 || typing) return;
      if (target?.closest("[data-testid=figure-menu]") || !letters) return;
      const item = GEOMETRY_TOOLS.find((t) => t.key === e.key.toUpperCase());
      if (!item) return;
      e.preventDefault();
      e.stopPropagation();
      chooseTool(item.tool, false);
      plot.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  });

  // Starts on Select, and gives focus back where it was when it closes.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    sidebar.current?.querySelector<HTMLElement>("[aria-pressed=true]")?.focus();
    announce(
      `Geometry mode for ${name}. Drag a shape from the sidebar onto the grid, or tap one and then tap where it goes. Press Escape when you're done.`,
    );
    return () => {
      if (before?.isConnected) before.focus();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when it opens
  }, []);

  // A shape placed from the keyboard is focused, ready for the arrow keys.
  useLayoutEffect(() => {
    if (!focusRequest) return;
    const spot = plot.current?.querySelector<HTMLElement>(`[data-handle][data-target="${CSS.escape(focusRequest)}"]`);
    if (spot) {
      spot.focus();
      setFocusRequest(null);
    }
  }, [focusRequest, geometry]);

  // ------------------------------------------------------------ reading and voice

  const readText = () =>
    selected.length
      ? selected.map((f) => describeFigure(f, byId)).join(". ")
      : `${name}. ${describeGeometry(geometry)}.`;

  const voice = useRef<ModeCommands>(() => null);
  const runVoice: ModeCommands = (alternatives) => {
    const resolved = geometryCommand(alternatives);
    if (!resolved) return null;
    const { heard } = resolved;
    if (resolved.kind === "error") return { ok: false, message: resolved.message, heard };
    const said = (message: string) => ({ ok: true as const, message, announce: false, heard });
    const command = resolved.command;
    switch (command.kind) {
      case "done":
        onClose();
        return { ...said(`Closed Geometry mode for ${name}`), announce: true };
      case "undo":
        return actions.undo() ? said("Undid the last change") : { ok: false, message: "Nothing to undo", heard };
      case "redo":
        return actions.redo() ? said("Redid the last change") : { ok: false, message: "Nothing to redo", heard };
      case "read":
        if (!read.supported) return { ok: false, message: "This browser can't read aloud.", heard };
        read.read(readText());
        return said("Reading the shapes");
      case "stop":
        read.stop();
        return said("Stopped");
      case "tool":
        if (command.tool === "polygon") {
          startKeyboardPolygon();
          return said("Polygon tool");
        }
        chooseTool(command.tool, false);
        return said(command.tool === "pan" ? "Move and zoom tool" : "Select tool");
      case "shape": {
        const corners = shapeCorners(command.shape, middle(), span, step);
        const added = addPolygon(content, corners, nextFigureStyle(content.figures.length), newId);
        const label = addedLabel(added.figure, added.content, name);
        save(added.content, label);
        return said(label);
      }
    }
  };
  useEffect(() => {
    voice.current = runVoice;
  });
  useEffect(() => {
    setModeCommands((alternatives) => voice.current(alternatives));
    return () => setModeCommands(null);
  }, []);

  // ------------------------------------------------------------ drawing

  const newcomer =
    drag?.kind === "new" && drag.at
      ? (() => {
          let n = 0;
          return addPolygon(
            content,
            shapeCorners(drag.tool, drag.at, span, step),
            nextFigureStyle(content.figures.length),
            () => `new-shape-${n++}`,
          );
        })()
      : null;
  const draft: GeoContent = drag?.kind === "move" && drag.moved ? drag.current : newcomer ? newcomer.content : content;
  const handles = tool === "select" || tool === "pan" ? handlesOf(draft) : [];
  const highlight =
    drag?.kind === "move"
      ? figuresOf(draft, drag.target).map((f) => f.id)
      : drag?.kind === "new" && newcomer
        ? [newcomer.figure.id]
        : drag?.kind === "box"
          ? [...(drag.adding ? selected.map((f) => f.id) : []), ...drag.boxed]
          : selected.map((f) => f.id);
  const polygonDraft: PolygonDraft | null =
    tool === "polygon" && poly
      ? {
          corners: poly.corners,
          next: poly.cursor ?? poly.hover,
          closing: Boolean(
            (poly.cursor ?? poly.hover) && onFirstCorner(poly, (poly.cursor ?? poly.hover)!, Boolean(poly.cursor)),
          ),
          cursor: Boolean(poly.cursor),
        }
      : null;
  const removing = drag?.kind === "move" && drag.moved && drag.overSidebar;
  const holdingShape = drag?.kind === "move" && drag.moved && drag.target.kind === "body";
  const shapeLabel = (t: GeometryTool) => GEOMETRY_TOOLS.find((i) => i.tool === t)!.label.toLowerCase();
  const hint = removing
    ? "Let go to delete it."
    : drag?.kind === "move" && drag.moved
      ? drag.target.kind === "body"
        ? "Drop it on the sidebar to delete it."
        : "Only this corner or side moves; the rest of the shape stays put."
      : tool === "pan"
        ? "Drag to move the view. Pinch or scroll to zoom. Arrow keys move it too, and + and − zoom."
        : tool === "polygon" && poly?.cursor
          ? "Arrow keys move the cursor; Enter puts a corner there. Enter on the first corner closes the shape; Backspace takes back the last corner."
          : tool === "polygon"
            ? poly?.corners.length
              ? poly.corners.length >= POLYGON_MIN
                ? "Tap the next corner, or tap the first corner (or press Enter) to close the shape. Backspace takes back the last corner."
                : "Tap the next corner. Backspace takes back the last one."
              : "Tap where the first corner goes."
            : isShapeTool(tool)
              ? `Tap where the ${shapeLabel(tool)} goes, or drag it from the sidebar.`
              : "Drag a shape from the sidebar. Drag a corner to reshape a shape, its middle to move it, or a side's middle to slide it; tap a shape for its options.";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-testid="geometry-mode"
      data-keeps-editing=""
      className="fixed inset-0 z-[30] flex flex-col bg-bg text-fg"
    >
      <header className="flex flex-wrap items-center gap-2 border-b-2 border-border p-2">
        <h2 id={titleId} className="mr-auto px-1 text-lg font-bold">
          Geometry: {name}
        </h2>
        <Island role="group" aria-label="History" className="shadow-none">
          <Button
            variant="ghost"
            iconOnly
            icon={<Undo2 size={22} />}
            disabled={!history.canUndo}
            title={history.undoLabel ? `Undo: ${history.undoLabel}` : "Undo"}
            onClick={() => actions.undo()}
          >
            Undo
          </Button>
          <Button
            variant="ghost"
            iconOnly
            icon={<Redo2 size={22} />}
            disabled={!history.canRedo}
            title={history.redoLabel ? `Redo: ${history.redoLabel}` : "Redo"}
            onClick={() => actions.redo()}
          >
            Redo
          </Button>
        </Island>
        <VoiceIsland />
        {read.supported ? (
          <Island role="group" aria-label="Read aloud" className="shadow-none">
            {read.speaking ? (
              <Button variant="ghost" icon={<Square size={18} />} onClick={read.stop}>
                Stop
              </Button>
            ) : (
              <Button variant="ghost" icon={<Volume2 size={20} />} onClick={() => read.read(readText())}>
                {selected.length ? "Read shape" : "Read shapes"}
              </Button>
            )}
          </Island>
        ) : null}
        <Button variant="primary" icon={<Check size={20} />} onClick={onClose} data-geometry-done="">
          Done
        </Button>
      </header>
      <div className="flex flex-col gap-1 empty:hidden">
        <ReadingStrip />
      </div>

      <div className={`flex min-h-0 flex-1 ${phone ? "flex-col-reverse" : "flex-row"}`}>
        <div
          ref={sidebar}
          role="toolbar"
          aria-label="Shapes"
          aria-orientation={phone ? "horizontal" : "vertical"}
          data-testid="geometry-sidebar"
          className={`flex shrink-0 gap-1 border-border bg-surface p-2 ${
            phone ? "flex-row flex-wrap justify-center border-t-2" : "w-52 flex-col overflow-y-auto border-r-2"
          } ${holdingShape ? "outline-4 -outline-offset-4 outline-danger outline-dashed" : ""}`}
        >
          {holdingShape ? (
            <p className="p-1 text-center text-sm font-semibold text-danger">Drop here to delete</p>
          ) : null}
          {GEOMETRY_TOOLS.map((t, i) => (
            <div key={t.tool} className="contents">
              {i === 2 ? <hr aria-hidden="true" className={phone ? "hidden" : "my-1 border-border"} /> : null}
              <Button
                variant="tool"
                aria-pressed={tool === t.tool}
                aria-keyshortcuts={letters ? t.key : undefined}
                title={`${t.label}: ${t.hint}${letters ? ` (${t.key})` : ""}`}
                data-geometry-tool={t.tool}
                icon={t.icon}
                className={`touch-none select-none ${phone ? "flex-col gap-0 px-1.5 text-xs" : "justify-start whitespace-nowrap"}`}
                onPointerDown={(e) => onToolPointerDown(e, t.tool)}
                onClick={(e) => {
                  if (sidebarPress.current?.dragged) {
                    sidebarPress.current = null;
                    return;
                  }
                  sidebarPress.current = null;
                  chooseTool(t.tool, e.detail === 0);
                }}
              >
                {t.label}
              </Button>
            </div>
          ))}
        </div>

        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-surface-2">
          <p className="px-2 pt-1 text-center text-sm text-muted" aria-hidden="true" data-testid="geometry-hint">
            {hint}
          </p>
          <VoiceStrip className="absolute inset-x-0 bottom-0 z-10 pb-2" />
          <div ref={stage} className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
            <div
              className="absolute"
              style={{
                width: W * scale,
                height: H * scale,
                left: Math.max(MARGIN, (stageSize.width - W * scale) / 2),
                top: Math.max(MARGIN, (stageSize.height - H * scale) / 2),
              }}
            >
              <div
                ref={plot}
                tabIndex={-1}
                role="group"
                data-testid="geometry-plot"
                aria-label={`${name}. ${
                  isShapeTool(tool)
                    ? "Press Enter to place one in the middle."
                    : tool === "polygon"
                      ? "Arrow keys move the cursor; Enter puts a corner there."
                      : tool === "pan"
                        ? "Arrow keys move the view; plus and minus zoom."
                        : ""
                }`}
                className={`relative rounded-md bg-white shadow-md outline-none focus-visible:ring-4 focus-visible:ring-focus ${dark ? "mc-embed-dark" : ""} ${
                  tool === "pan" ? "cursor-grab" : tool === "select" ? "" : "cursor-crosshair"
                }`}
                style={{
                  width: W,
                  height: H,
                  transform: `scale(${scale})`,
                  transformOrigin: "0 0",
                  touchAction: "none",
                  color: "#1e1e1e",
                  ["--mc-handle-ring" as string]: `${3 / scale}px`,
                }}
              >
                <GeometryView
                  geometry={{ ...geometry, ...draft, ...view }}
                  highlight={highlight}
                  pressable={tool === "select"}
                  draft={polygonDraft}
                />
                <div
                  className="absolute inset-0 overflow-hidden"
                  style={{ pointerEvents: "none" }}
                  data-testid="geometry-handles"
                >
                  {handles.map((h) => {
                    const local = frame.toBox(h.at);
                    const size = (h.target.kind === "body" ? HANDLE * 1.2 : HANDLE) / scale;
                    const key = targetKey(h.target);
                    return (
                      <button
                        key={key}
                        type="button"
                        data-handle=""
                        data-target={key}
                        aria-label={h.label}
                        aria-describedby={keysId}
                        className="mc-graphing-handle absolute flex items-center justify-center rounded-full"
                        style={{
                          left: local.x - size / 2,
                          top: local.y - size / 2,
                          width: size,
                          height: size,
                          pointerEvents: tool === "select" ? "auto" : "none",
                          cursor: tool === "select" ? (h.target.kind === "body" ? "move" : "grab") : undefined,
                          touchAction: "none",
                        }}
                        onKeyDown={(e) => onHandleKey(e, h)}
                        onClick={(e) => {
                          // A tap was handled as it was pressed; Enter or Space opens the options here.
                          if (e.detail !== 0) return;
                          const ids = figuresOf(content, h.target).map((f) => f.id);
                          if (!ids[0]) return;
                          const box = e.currentTarget.getBoundingClientRect();
                          setMenu({
                            ids: [ids[0]],
                            anchor: onScreen([ids[0]]) ?? {
                              left: box.left,
                              top: box.top,
                              right: box.right,
                              bottom: box.bottom,
                            },
                            byKeyboard: true,
                          });
                        }}
                      />
                    );
                  })}
                </div>
              </div>
            </div>
            {drag?.kind === "box" && drag.moved ? (
              <div
                aria-hidden="true"
                data-testid="geometry-box"
                className="pointer-events-none fixed z-[35] rounded-sm border-2 border-dashed border-accent bg-accent/10"
                style={{
                  left: Math.min(drag.from.x, drag.client.x),
                  top: Math.min(drag.from.y, drag.client.y),
                  width: Math.abs(drag.client.x - drag.from.x),
                  height: Math.abs(drag.client.y - drag.from.y),
                }}
              />
            ) : null}
          </div>
        </div>
      </div>
      <p id={keysId} className="sr-only">
        Arrow keys move it one gridline, Shift with an arrow key 5 gridlines. Moving a corner reshapes the shape; moving
        a side slides it. Enter opens the shape's options. Delete removes the shape. Control A selects every shape.
      </p>
      {menu && selected.length ? (
        <FigureMenu
          selected={selected}
          byId={byId}
          anchor={menu.anchor}
          onChange={(change: Partial<FigureStyle>) =>
            save(
              restyleFigures(
                content,
                selected.map((f) => f.id),
                change,
              ),
              restyledLabel(selected, byId, change),
            )
          }
          onDuplicate={() => {
            const copied = duplicateFigures(
              content,
              selected.map((f) => f.id),
              { x: step, y: -step },
              newId,
            );
            const copies = copied.content.figures.filter((f) => copied.ids.includes(f.id));
            save(
              copied.content,
              `Duplicated ${groupName(selected, byId)} as ${groupName(copies, pointsById(copied.content))}`,
            );
            setMenu(null);
            if (menu.byKeyboard && copied.ids[0]) setFocusRequest(`body:${copied.ids[0]}`);
          }}
          onDelete={() => {
            const byKeyboard = menu.byKeyboard;
            remove(selected.map((f) => f.id));
            if (byKeyboard)
              requestAnimationFrame(() => sidebar.current?.querySelector<HTMLElement>("[aria-pressed=true]")?.focus());
          }}
          onClose={closeMenu}
        />
      ) : null}
    </div>
  );
}
