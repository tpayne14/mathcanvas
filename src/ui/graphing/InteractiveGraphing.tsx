import { SlidersHorizontal, Square, Volume2 } from "lucide-react";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
} from "react";
import { announce } from "../../a11y/announcer";
import type { CanvasController } from "../../canvas";
import { FOCUS_MS } from "../../canvas/svg/viewport";
import type { WorkspaceActions } from "../../doc/actions";
import { graphLineWidth, graphTextSize, newId, numberLineRow } from "../../doc/factories";
import { displayName } from "../../doc/naming";
import type { Graph, Point, Viewport } from "../../doc/types";
import type { Grid } from "../../math/pieces";
import { showsNumberLine } from "../../math/numberLine";
import { useMediaQuery, useSettings } from "../../settings/settings";
import { Button } from "../base";
import { ModeCorners } from "../shell/ModeCorners";
import { ModeDock, type ModeDockItem, type ModeTool } from "../shell/ModeDock";
import { ModePanel } from "../shell/ModePanel";
import { ModeTop } from "../shell/ModeTop";
import { useDrawerInset } from "../shell/useDrawerInset";
import { FocusFrame } from "../shell/FocusFrame";
import { KeyHint } from "../shell/KeyHint";
import { SliderRow } from "../math/SliderRow";
import { GraphView } from "../math/GraphView";
import { gridSpacing } from "../math/gridSteps";
import { numberLineGeometry, numberLineRowsFor, numberLineSteps } from "../math/numberLineGeometry";
import { NumberLineView } from "../math/NumberLineView";
import { ReadingStrip } from "../ReadingStrip";
import { VoiceButton, VoiceStrip } from "../VoiceControls";
import { placeHeldReadout, placeReadout, readoutText, type Held, type ReadoutPlace } from "./dragReadout";
import { graphingTools, isPieceTool } from "./graphingTools";
import {
  addedLabel,
  allPieces,
  anchorsOf,
  findPiece,
  movedLabel,
  movedPiece,
  newPiece,
  nudgedPiece,
  partLabel,
  partPoint,
  piecesOf,
  removedManyLabel,
  restyled,
  restyleManyLabel,
  selectedLabel,
  spokenPiece,
  whereIs,
  withoutPieces,
  withPiece,
  withPieces,
  type GraphingTool,
  type Part,
  type Piece,
  type PieceTool,
  type Pieces,
} from "./pieceEdits";
import { PieceMenu, type Spot } from "./PieceMenu";
import { takesText } from "../keys";
import { graphingCommand } from "../../voice/graphingCommands";
import { setModeCommands, type ModeCommands } from "../../voice/voice";

/** A press that moves less than this (screen pixels) is a tap. */
const TAP_SLOP = 6;
/** How big each piece's grab spot is on screen, in pixels (a comfortable touch target). */
const HANDLE = 44;
/** Room around the enlarged graph, in pixels. */
const MARGIN = 16;
/** Room kept clear around the pointer or finger for the coordinates shown while dragging, in pixels. */
const POINTER_ROOM = 22;

export interface InteractiveGraphingProps {
  graph: Graph;
  actions: WorkspaceActions;
  /** The board is dark: the graph is drawn inverted, as on the board. */
  dark: boolean;
  onClose(): void;
  /** The board it's open over: it zooms to this graph, dims the rest and goes back when closed. */
  canvas: RefObject<CanvasController | null>;
  read: { supported: boolean; speaking: boolean; read(): void; stop(): void };
  history: { canUndo: boolean; canRedo: boolean; undoLabel?: string; redoLabel?: string };
}

/** A press under way: a new piece being dragged out, or one being moved. */
type Drag =
  | {
      readonly kind: "new";
      readonly tool: PieceTool;
      readonly pointerId: number;
      /** Where it would go now (graph units), or null while it's off the graph. */
      readonly at: Point | null;
      readonly client: { x: number; y: number };
      readonly from: { x: number; y: number };
      readonly moved: boolean;
      /** Ctrl (or ⌘) is held: snapping is off. */
      readonly free: boolean;
      /**
       * A ray pressed onto a number line: where it starts, held there while the drag says which way it points
       * (the owner's request, 1 December 2026). Dragged in from the sidebar, it has none and follows the pointer.
       */
      readonly start?: Point;
    }
  | {
      readonly kind: "move";
      readonly pointerId: number;
      readonly part: Part;
      readonly start: Point;
      readonly original: Piece;
      readonly current: Piece;
      readonly client: { x: number; y: number };
      readonly from: { x: number; y: number };
      readonly moved: boolean;
      /** Ctrl (or ⌘) is held: snapping is off. */
      readonly free: boolean;
      /** Over the sidebar: letting go removes it. */
      readonly overSidebar: boolean;
      /** Shift held: a tap adds it to what's selected, or takes it out. */
      readonly adding: boolean;
    }
  | {
      /** A box dragged across the graph with Select: what's inside it is selected. */
      readonly kind: "box";
      readonly pointerId: number;
      readonly client: { x: number; y: number };
      readonly from: { x: number; y: number };
      readonly moved: boolean;
      readonly free: boolean;
      /** Shift held: what's in the box is added to what's already selected. */
      readonly adding: boolean;
      /** What's in the box so far (ids). */
      readonly boxed: readonly string[];
    };

/** A single place on screen, as a spot for the options to open beside. */
const spotAt = (p: { x: number; y: number }): Spot => ({ left: p.x, right: p.x, top: p.y, bottom: p.y });

/** One grab spot: a point, a line's end, the middle of a line, or a region's point. */
interface Handle {
  readonly piece: Piece;
  readonly part: Part;
  readonly at: Point;
}

function handlesOf(pieces: Pieces, numberLine: boolean): Handle[] {
  const out: Handle[] = [];
  if (numberLine) {
    for (const value of pieces.numberLinePieces) {
      const piece: Piece = { list: "numberLinePieces", value };
      if (value.kind === "segment") {
        out.push({ piece, part: "body", at: partPoint(piece, "body") });
        out.push({ piece, part: "from", at: partPoint(piece, "from") });
        out.push({ piece, part: "to", at: partPoint(piece, "to") });
      } else out.push({ piece, part: value.kind === "ray" ? "at" : "point", at: partPoint(piece, "at") });
    }
    return out;
  }
  for (const value of pieces.shadedRegions) {
    const piece: Piece = { list: "shadedRegions", value };
    out.push({ piece, part: "body", at: value.at });
  }
  for (const value of pieces.plotLines) {
    const piece: Piece = { list: "plotLines", value };
    out.push({ piece, part: "body", at: partPoint(piece, "body") });
    out.push({ piece, part: "a", at: value.a });
    out.push({ piece, part: "b", at: value.b });
  }
  for (const value of pieces.plotPoints) {
    const piece: Piece = { list: "plotPoints", value };
    out.push({ piece, part: "point", at: { x: value.x, y: value.y } });
  }
  return out;
}

/**
 * A ray pressed onto a number line and dragged: pointing the way the drag went, left or right (right for a
 * tap). Any other piece as it is.
 */
function pointedRay(piece: Piece, drag: Drag | undefined | null): Piece {
  if (!drag || drag.kind !== "new" || !drag.start) return piece;
  if (piece.list !== "numberLinePieces" || piece.value.kind !== "ray") return piece;
  const toward = drag.moved && drag.client.x < drag.from.x ? "left" : "right";
  return { ...piece, value: { ...piece.value, toward } };
}

/**
 * Interactive graphing: the graph enlarged to fill most of the screen, with a
 * sidebar of points, lines, segments and shading (dots, segments and rays on a
 * number line) to drag onto it, or to tap and then tap the graph. Everything
 * snaps to the gridlines the graph shows (whole numbers, until it's zoomed;
 * a number line's ticks). Select moves what's placed (a tap opens its options,
 * dragging it back onto the sidebar removes it); Move and zoom moves the view.
 * Every change is saved straight away as its own undo step.
 *
 * Every piece also has a grab spot that takes keyboard focus: arrow keys move
 * it a gridline, Enter opens its options, Delete removes it.
 */
export function InteractiveGraphing({
  graph,
  actions,
  dark,
  onClose,
  canvas,
  read,
  history,
}: InteractiveGraphingProps) {
  const titleId = useId();
  // An open List or Details drawer covers the board's edge: the mode keeps clear of it.
  const drawerInset = useDrawerInset();
  const keysId = useId();
  const phone = useMediaQuery("(width < 48rem)");
  const letters = useSettings((s) => s.letterShortcuts);
  const numberLine = showsNumberLine(graph.display, graph.functions);
  const tools = useMemo(() => graphingTools(numberLine), [numberLine]);
  const [tool, setTool] = useState<GraphingTool>("select");
  const [drag, setDragState] = useState<Drag | null>(null);
  // The drag as it is now, for the pointer and key listeners: set with it, not after the next render, which a
  // busy device can hold back past the pointer being let go (the piece would land where the pointer was before).
  const dragNow = useRef<Drag | null>(null);
  const setDrag = (next: Drag | null) => {
    dragNow.current = next;
    setDragState(next);
  };
  // What's selected (a piece tapped, or several in a box), with its options open beside it.
  const [menu, setMenu] = useState<{
    ids: readonly string[];
    /** Where the selection is on screen: its options open beside it. */
    anchor: Spot;
    byKeyboard: boolean;
  } | null>(null);
  const [liveView, setLiveView] = useState<Viewport | null>(null);
  const [focusRequest, setFocusRequest] = useState<{ id: string; part?: Part } | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const plot = useRef<HTMLDivElement>(null);
  const sidebar = useRef<HTMLElement | null>(null);
  const slidersButton = useRef<HTMLElement | null>(null);
  const [slidersOpen, setSlidersOpen] = useState(true);
  // The graph on the board is what zooms in (the owner's request): this bigger copy of it, drawn over it, waits
  // until the zoom is done, so there is only ever one graph to see moving.
  const [settled, setSettled] = useState(() => document.documentElement.dataset.motion === "reduce");
  useEffect(() => {
    const timer = setTimeout(() => setSettled(true), FOCUS_MS + 60);
    return () => clearTimeout(timer);
  }, []);
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 });
  const [plotSize, setPlotSize] = useState({ width: 0, height: 0 });
  const name = displayName(graph);
  const view = liveView ?? graph.viewport;
  const pieces = useMemo(() => piecesOf(graph), [graph]);

  // ------------------------------------------------------------ layout

  useEffect(() => {
    const observe = (el: HTMLElement | null, set: (s: { width: number; height: number }) => void) => {
      if (!el) return () => {};
      const measure = () => set({ width: el.offsetWidth, height: el.offsetHeight });
      measure();
      const observer = new ResizeObserver(measure);
      observer.observe(el);
      return () => observer.disconnect();
    };
    const a = observe(stage.current, setStageSize);
    const b = observe(plot.current, setPlotSize);
    return () => {
      a();
      b();
    };
  }, []);

  // The board zooms to this graph so it lies under its card (the stage's size fits it the same way), and goes
  // back to where it was when this closes.
  useEffect(() => {
    const board = document.getElementById("canvas-region")?.getBoundingClientRect();
    const area = stage.current?.getBoundingClientRect();
    if (!board || !area || !stageSize.width) return;
    canvas.current?.zoomToObject(graph.id, {
      margin: {
        left: area.left - board.left + MARGIN,
        right: board.right - area.right + MARGIN,
        top: area.top - board.top + MARGIN,
        bottom: board.bottom - area.bottom + MARGIN,
      },
    });
  }, [canvas, graph.id, stageSize.width, stageSize.height]);
  useEffect(
    () => () => {
      canvas.current?.restoreView();
    },
    [canvas],
  );

  // The graph as it is on the board, scaled up to fit: the same view and shape.
  // A number line with typed rows gets a row for placed pieces, if it hasn't one yet.
  const extraRow =
    numberLine && graph.functions.length > 0 && pieces.numberLinePieces.length === 0
      ? numberLineRow(graphTextSize(graph))
      : 0;
  const content = { width: graph.size.width, height: graph.size.height + extraRow };
  const scale = Math.max(
    0.1,
    Math.min((stageSize.width - 2 * MARGIN) / content.width, (stageSize.height - 2 * MARGIN) / content.height),
  );

  // ------------------------------------------------------------ where things are

  // A number line always has a row for placed pieces here, so its rows don't change as one is dragged out.
  const rows = numberLineRowsFor(graph.functions.length, pieces.numberLinePieces.length, true);
  const geometry = numberLine ? numberLineGeometry(graph, view, plotSize, rows.count) : null;
  /**
   * The gridlines the graph shows as it's enlarged here (a number line's
   * ticks): what pieces snap to, and how far an arrow key moves one.
   */
  const grid: Grid = geometry
    ? { x: numberLineSteps(geometry.perUnit, geometry.labelGap).tick, y: 1 }
    : gridSpacing(view, plotSize, graphTextSize(graph));

  /** A new piece being dragged out, where it would go now. */
  const newcomer =
    drag?.kind === "new" && (drag.start ?? drag.at)
      ? pointedRay(
          newPiece(drag.tool, drag.start ?? drag.at!, graph, view, "new-piece", numberLine, !drag.free, grid),
          drag,
        )
      : null;
  /** The draft: what's placed, with what's being dragged where it is now. */
  const draft =
    drag?.kind === "move" && drag.moved
      ? withPiece(pieces, drag.current).pieces
      : newcomer
        ? withPiece(pieces, newcomer).pieces
        : pieces;

  /** Where a point (graph units) is drawn in the plot, in board units from its corner. */
  const toLocal = (p: Point) =>
    geometry
      ? { left: geometry.x(p.x), top: geometry.rowY(rows.pieces) }
      : {
          left: ((p.x - view.xMin) / (view.xMax - view.xMin)) * plotSize.width,
          top: ((view.yMax - p.y) / (view.yMax - view.yMin)) * plotSize.height,
        };

  /** Where a place on screen is on the graph, and whether it's on the graph at all. */
  const toGraph = (clientX: number, clientY: number): { at: Point; inside: boolean } => {
    const box = plot.current?.getBoundingClientRect();
    if (!box || !box.width || !box.height) return { at: { x: 0, y: 0 }, inside: false };
    const inside = clientX >= box.left && clientX <= box.right && clientY >= box.top && clientY <= box.bottom;
    if (geometry) {
      const local = ((clientX - box.left) / box.width) * plotSize.width;
      return { at: { x: geometry.value(local), y: 0 }, inside };
    }
    return {
      at: {
        x: view.xMin + ((clientX - box.left) / box.width) * (view.xMax - view.xMin),
        y: view.yMax - ((clientY - box.top) / box.height) * (view.yMax - view.yMin),
      },
      inside,
    };
  };
  const overSidebar = (x: number, y: number) => {
    const box = sidebar.current?.getBoundingClientRect();
    return Boolean(box && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom);
  };

  // ------------------------------------------------------------ changes

  const save = (change: ReturnType<typeof withPiece>["change"], label: string, coalesce?: string) =>
    actions.setPieces(graph.id, change, label, coalesce);

  const place = (placedTool: PieceTool, at: Point, focus: boolean, snap = true, drag?: Drag) => {
    const piece = pointedRay(newPiece(placedTool, at, graph, view, newId(), numberLine, snap, grid), drag);
    save(withPiece(pieces, piece).change, addedLabel(piece, name));
    setTool("select");
    if (focus) setFocusRequest({ id: piece.value.id });
  };
  const middle = (): Point => ({ x: (view.xMin + view.xMax) / 2, y: (view.yMin + view.yMax) / 2 });

  const remove = (list: readonly Piece[]) => {
    if (!list.length) return;
    save(withoutPieces(pieces, list).change, removedManyLabel(pieces, list));
    setMenu(null);
  };

  /**
   * The pieces selected, with their options open beside them: one beside where
   * it was tapped (`at`), several beside all of them. Several are announced by name.
   */
  const select = (list: readonly Piece[], at: { x: number; y: number }, byKeyboard: boolean) => {
    if (!list.length) {
      setMenu(null);
      return;
    }
    const anchor = list.length > 1 ? (onScreen(list) ?? spotAt(at)) : spotAt(at);
    setMenu({ ids: list.map((p) => p.value.id), anchor, byKeyboard });
    if (list.length > 1) announce(`${selectedLabel(pieces, list)}. Delete removes them.`);
  };

  /** Where pieces are on screen: around all their points and ends, with room for their grab spots. */
  const onScreen = (list: readonly Piece[]): Spot | null => {
    const box = plot.current?.getBoundingClientRect();
    if (!box?.width || !plotSize.width || !list.length) return null;
    const k = box.width / plotSize.width;
    const points = list.flatMap(anchorsOf).map((p) => {
      const local = toLocal(p);
      return { x: box.left + local.left * k, y: box.top + local.top * k };
    });
    const pad = HANDLE / 2;
    return {
      left: Math.min(...points.map((p) => p.x)) - pad,
      right: Math.max(...points.map((p) => p.x)) + pad,
      top: Math.min(...points.map((p) => p.y)) - pad,
      bottom: Math.max(...points.map((p) => p.y)) + pad,
    };
  };
  const selected = menu ? menu.ids.map((id) => findPiece(pieces, id)).filter((p): p is Piece => p !== null) : [];

  /** The pieces wholly inside a box on screen, from one corner to the other: all their points and ends. */
  const inBox = (a: { x: number; y: number }, b: { x: number; y: number }): Piece[] => {
    const box = plot.current?.getBoundingClientRect();
    if (!box?.width || !plotSize.width) return [];
    const k = box.width / plotSize.width;
    const [left, right] = [Math.min(a.x, b.x), Math.max(a.x, b.x)];
    const [top, bottom] = [Math.min(a.y, b.y), Math.max(a.y, b.y)];
    return allPieces(pieces).filter((piece) =>
      anchorsOf(piece).every((p) => {
        const local = toLocal(p);
        const x = box.left + local.left * k;
        const y = box.top + local.top * k;
        return x >= left && x <= right && y >= top && y <= bottom;
      }),
    );
  };

  const chooseTool = (next: GraphingTool, byKeyboard: boolean) => {
    setMenu(null);
    if (byKeyboard && isPieceTool(next)) {
      // From the keyboard, a piece goes straight in the middle, ready to move with the arrow keys.
      place(next, middle(), true);
      return;
    }
    const chosen = tool === next && isPieceTool(next) ? "select" : next;
    setTool(chosen);
    const info = tools.find((t) => t.tool === chosen)!;
    announce(
      isPieceTool(chosen)
        ? `${info.label}. Tap the graph to place one.`
        : chosen === "pan"
          ? "Move and zoom. Drag the graph to move its view, pinch or scroll to zoom."
          : "Select. Drag what's placed to move it, or tap it for its options. Drag a box around several to change them together.",
    );
  };

  // ------------------------------------------------------------ pointer

  // Listeners outlive the render that made them: they read state, and call
  // these, through here, so a change never starts from pieces as they were.
  const latest = useRef({ tool, toGraph, pieces, view, grid, place, remove, save, select, selected, inBox });
  useEffect(() => {
    latest.current = { tool, toGraph, pieces, view, grid, place, remove, save, select, selected, inBox };
  });

  /**
   * The drag with the pointer at `client`. It snaps unless it's `free`: holding
   * Ctrl (or ⌘) turns snapping off for as long as it's held.
   */
  const dragTo = (now: Drag, client: { x: number; y: number }, free: boolean): Drag => {
    const moved = now.moved || Math.hypot(client.x - now.from.x, client.y - now.from.y) > TAP_SLOP;
    const { at, inside } = latest.current.toGraph(client.x, client.y);
    if (now.kind === "new") return { ...now, client, moved, free, at: inside ? at : null };
    if (now.kind === "box") {
      const boxed = moved ? latest.current.inBox(now.from, client).map((p) => p.value.id) : [];
      return { ...now, client, moved, free, boxed };
    }
    return {
      ...now,
      client,
      moved,
      free,
      current: movedPiece(now.original, now.part, now.start, at, latest.current.view, !free, latest.current.grid),
      overSidebar: overSidebar(client.x, client.y),
    };
  };

  /** Follows a press until it's let go, wherever the pointer goes. */
  const follow = (pointerId: number) => {
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      const now = dragNow.current;
      if (!now) return;
      setDrag(dragTo(now, { x: e.clientX, y: e.clientY }, e.ctrlKey || e.metaKey));
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
      const last = dragNow.current;
      setDrag(null);
      if (!last || e.type === "pointercancel") return;
      // Ctrl pressed or let go at the last moment counts too.
      const free = e.ctrlKey || e.metaKey;
      const now = last.free === free ? last : dragTo(last, last.client, free);
      const { pieces: all, place: placeNow, remove: removeNow, save: saveNow, select: selectNow } = latest.current;
      if (now.kind === "new") {
        const at = now.start ?? now.at;
        if (at) placeNow(now.tool, at, false, !now.free, now);
        return;
      }
      const before = now.adding ? latest.current.selected : [];
      if (now.kind === "box") {
        // A tap on an empty spot selects nothing; a box selects what's in it (added to what was, with Shift).
        if (!now.moved) return;
        const boxed = latest.current.inBox(now.from, now.client);
        const had = new Set(before.map((p) => p.value.id));
        selectNow([...before, ...boxed.filter((p) => !had.has(p.value.id))], now.client, false);
        return;
      }
      if (!now.moved) {
        // A tap: its options, beside it. With Shift, it joins what's selected, or leaves it.
        const id = now.original.value.id;
        if (!now.adding) selectNow([now.original], now.client, false);
        else if (before.some((p) => p.value.id === id))
          selectNow(
            before.filter((p) => p.value.id !== id),
            now.client,
            false,
          );
        else selectNow([...before, now.original], now.client, false);
        return;
      }
      if (now.overSidebar) {
        removeNow([now.original]);
        return;
      }
      const changed = JSON.stringify(now.current.value) !== JSON.stringify(now.original.value);
      if (changed) saveNow(withPiece(all, now.current).change, movedLabel(all, now.current));
    };
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
  };

  // Presses on the graph, seen before the graph itself (which only takes them for Move and zoom).
  useEffect(() => {
    const el = plot.current;
    if (!el) return;
    const down = (e: PointerEvent) => {
      const { tool: current, toGraph: where, pieces: all } = latest.current;
      if (current === "pan" || dragNow.current) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      // Shift adds to what's selected (or takes from it), so it stays selected for now.
      const adding = e.shiftKey;
      if (!adding) setMenu(null);
      const client = { x: e.clientX, y: e.clientY };
      const { at } = where(client.x, client.y);
      const free = e.ctrlKey || e.metaKey;
      if (isPieceTool(current)) {
        setDrag({
          kind: "new",
          tool: current,
          pointerId: e.pointerId,
          at,
          client,
          from: client,
          moved: false,
          free,
          // A ray starts where it's pressed and points the way it's dragged (the owner's request).
          ...(current === "ray" ? { start: at } : {}),
        });
        follow(e.pointerId);
        return;
      }
      const target = e.target instanceof Element ? e.target.closest<HTMLElement | SVGElement>("[data-piece]") : null;
      const piece = target ? findPiece(all, target.dataset.piece ?? "") : null;
      if (!piece) {
        // An empty spot: dragging from here draws a box to select what's in it.
        setDrag({ kind: "box", pointerId: e.pointerId, client, from: client, moved: false, free, adding, boxed: [] });
        follow(e.pointerId);
        return;
      }
      const part = (target?.dataset.part as Part | undefined) ?? "body";
      setDrag({
        kind: "move",
        pointerId: e.pointerId,
        part,
        start: at,
        original: piece,
        current: piece,
        client,
        from: client,
        moved: false,
        free,
        overSidebar: false,
        adding,
      });
      follow(e.pointerId);
    };
    // Ctrl + click is a right-click on a Mac: no menu over the graph, where Ctrl turns snapping off.
    const menu = (e: MouseEvent) => {
      if (e.ctrlKey) e.preventDefault();
    };
    el.addEventListener("pointerdown", down, true);
    el.addEventListener("contextmenu", menu);
    return () => {
      el.removeEventListener("pointerdown", down, true);
      el.removeEventListener("contextmenu", menu);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reads the latest state through `latest`
  }, []);

  /** A press on a sidebar item: a tap chooses it; a drag brings one out onto the graph. */
  const sidebarPress = useRef<{ tool: PieceTool; pointerId: number; dragged: boolean } | null>(null);
  const onToolPointerDown = (e: React.PointerEvent, item: GraphingTool) => {
    if (!isPieceTool(item) || (e.pointerType === "mouse" && e.button !== 0)) return;
    const from = { x: e.clientX, y: e.clientY };
    const pointerId = e.pointerId;
    sidebarPress.current = { tool: item, pointerId, dragged: false };
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId || sidebarPress.current?.dragged) return;
      if (Math.hypot(ev.clientX - from.x, ev.clientY - from.y) <= TAP_SLOP) return;
      sidebarPress.current = { tool: item, pointerId, dragged: true };
      window.removeEventListener("pointermove", move, true);
      setMenu(null);
      const client = { x: ev.clientX, y: ev.clientY };
      const { at, inside } = latest.current.toGraph(client.x, client.y);
      const free = ev.ctrlKey || ev.metaKey;
      setDrag({ kind: "new", tool: item, pointerId, at: inside ? at : null, client, from, moved: true, free });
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

  const onHandleKey = (e: ReactKeyboardEvent, handle: Handle) => {
    const steps: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: numberLine ? [1, 0] : [0, 1],
      ArrowDown: numberLine ? [-1, 0] : [0, -1],
    };
    const step = steps[e.key];
    if (step) {
      e.preventDefault();
      const far = e.shiftKey ? 5 : 1;
      const moved = nudgedPiece(handle.piece, handle.part, step[0] * far, step[1] * far, view, grid);
      if (JSON.stringify(moved.value) === JSON.stringify(handle.piece.value)) {
        announce(`Can't move ${whereIs(handle.piece)} any further that way`);
        return;
      }
      save(
        withPiece(pieces, moved).change,
        movedLabel(pieces, moved),
        `piece:${graph.id}:${moved.value.id}:${handle.part}`,
      );
      return;
    }
    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      remove([handle.piece]);
      requestAnimationFrame(() => sidebar.current?.querySelector<HTMLElement>("[aria-pressed=true]")?.focus());
    }
  };

  const closeMenu = () => {
    const open = menu;
    setMenu(null);
    if (open?.byKeyboard && open.ids[0]) setFocusRequest({ id: open.ids[0] });
  };

  // Tool keys, Enter to place in the middle, and Escape: closes the options, then
  // puts the tool back to Select, then leaves.
  useEffect(() => {
    // Ctrl (or ⌘) pressed or let go mid-drag turns snapping off or on there and then, without the pointer moving.
    const modifier = (e: KeyboardEvent) => {
      if (e.key !== "Control" && e.key !== "Meta") return false;
      const now = dragNow.current;
      const free = e.ctrlKey || e.metaKey;
      if (now && now.free !== free) setDrag(dragTo(now, now.client, free));
      return true;
    };
    const onKeyUp = (e: KeyboardEvent) => void modifier(e);
    const onKeyDown = (e: KeyboardEvent) => {
      if (modifier(e)) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        if (dragNow.current) setDrag(null);
        else if (menu) closeMenu();
        else if (latest.current.tool !== "select") chooseTool("select", false);
        else onClose();
        return;
      }
      const target = e.target instanceof HTMLElement ? e.target : null;
      const typing = Boolean(target?.closest("input, textarea, math-field, [contenteditable=true]"));
      // Delete or Backspace removes what's selected (its options are open), all of it.
      if ((e.key === "Delete" || e.key === "Backspace") && selected.length && !typing && !dragNow.current) {
        e.preventDefault();
        e.stopPropagation();
        const byKeyboard = menu?.byKeyboard;
        remove(selected);
        requestAnimationFrame(() =>
          (byKeyboard ? sidebar.current?.querySelector<HTMLElement>("[aria-pressed=true]") : plot.current)?.focus(),
        );
        return;
      }
      // Ctrl + A (⌘ + A) selects every piece, with their shared options.
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "a" && !typing) {
        e.preventDefault();
        e.stopPropagation();
        const everything = allPieces(latest.current.pieces);
        if (!everything.length) {
          announce("Nothing is placed on the graph yet");
          return;
        }
        setTool("select");
        const box = plot.current?.getBoundingClientRect();
        select(everything, box ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : { x: 0, y: 0 }, true);
        return;
      }
      // Enter on the graph itself puts the chosen piece in the middle.
      if (e.key === "Enter" && target === plot.current && isPieceTool(latest.current.tool)) {
        e.preventDefault();
        latest.current.place(latest.current.tool, middle(), true);
        return;
      }
      // Letter keys work wherever the focus is (a piece's options too: tapping a piece focuses them),
      // except where something is being typed.
      if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return;
      if (takesText(target)) return;
      if (!letters) return;
      const item = tools.find((t) => t.key === e.key.toUpperCase());
      if (!item) return;
      e.preventDefault();
      e.stopPropagation();
      chooseTool(item.tool, false);
      plot.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
    };
  });

  // Starts on the chosen tool, and gives focus back where it was when it closes.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    sidebar.current?.querySelector<HTMLElement>("[aria-pressed=true]")?.focus();
    announce(
      `Interactive graphing for ${name}. Drag a piece from the sidebar onto the graph, or tap one and then tap the graph. Press Escape when you're done.`,
    );
    return () => {
      if (before?.isConnected) before.focus();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when it opens
  }, []);

  // What's said while it's open is its own: "add a closed point at 2, 3", "done".
  const voice = useRef<ModeCommands>(() => null);
  const runVoice: ModeCommands = (alternatives) => {
    const resolved = graphingCommand(alternatives, numberLine, view);
    if (!resolved) return null;
    const { heard } = resolved;
    if (resolved.kind === "error") return { ok: false, message: resolved.message, heard };
    const said = (message: string, announced = false) => ({ ok: true as const, message, announce: announced, heard });
    const command = resolved.command;
    switch (command.kind) {
      case "done":
        onClose();
        return said(`Closed Interactive graphing for ${name}`, true);
      case "undo":
        return actions.undo() ? said("Undid the last change") : { ok: false, message: "Nothing to undo", heard };
      case "redo":
        return actions.redo() ? said("Redid the last change") : { ok: false, message: "Nothing to redo", heard };
      case "read":
        if (!read.supported) return { ok: false, message: "This browser can't read aloud.", heard };
        read.read();
        return said("Reading the graph");
      case "stop":
        read.stop();
        return said("Stopped");
      case "tool":
        chooseTool(command.tool, false);
        return said(command.tool === "pan" ? "Move and zoom tool" : "Select tool");
      default: {
        const piece = spokenPiece(command, graph, newId(), numberLine);
        if ("error" in piece) return { ok: false, message: piece.error, heard };
        const label = addedLabel(piece, name);
        save(withPiece(pieces, piece).change, label);
        // A line said by its slope or equation also says its equation, and one off the view says so.
        return command.kind === "line" && command.note ? said(`${label}. ${command.note}`, true) : said(label);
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

  // A piece placed from the keyboard is focused, ready for the arrow keys.
  useLayoutEffect(() => {
    if (!focusRequest) return;
    const spot = plot.current?.querySelector<HTMLElement>(
      `[data-handle][data-piece="${CSS.escape(focusRequest.id)}"]${focusRequest.part ? `[data-part="${focusRequest.part}"]` : ""}`,
    );
    if (spot) {
      spot.focus();
      setFocusRequest(null);
    }
  }, [focusRequest, graph]);

  // ------------------------------------------------------------ drawing

  const handles = handlesOf(draft, numberLine);
  const held = drag?.kind === "move" ? drag.original.value.id : drag?.kind === "new" ? "new-piece" : null;
  // Picked out: what's held, or what's selected, and what a box being dragged would select.
  const highlight = held
    ? [held]
    : drag?.kind === "box"
      ? [...(drag.adding ? selected.map((p) => p.value.id) : []), ...drag.boxed]
      : selected.map((p) => p.value.id);
  /** What's being dragged, for the coordinates shown beside it (not shading being moved, which has none). */
  const holding: Held | null = !drag?.moved
    ? null
    : drag.kind === "new"
      ? newcomer && { original: newcomer, current: newcomer, part: "body" }
      : drag.kind === "box" || drag.overSidebar || drag.current.list === "shadedRegions"
        ? null
        : { original: drag.original, current: drag.current, part: drag.part };
  const bubble =
    drag?.kind === "move" && drag.moved && drag.overSidebar ? "Let go to remove it" : holding && readoutText(holding);
  const hint = holding
    ? drag?.free
      ? "Snapping is off while Ctrl is held: it goes just where you let go."
      : "Hold Ctrl (⌘ on a Mac) while dragging to place it between gridlines."
    : tool === "pan"
      ? "Drag the graph to move its view. Pinch or scroll to zoom."
      : isPieceTool(tool)
        ? `Tap the graph to place a ${tools.find((t) => t.tool === tool)!.label.toLowerCase()}, or drag it from the tools below.`
        : "Drag a piece from the tools below onto the graph. Drag what's placed to move it; tap it for its options, or drag a box around several.";

  // The coordinates go beside what's held, never over it, nor under the pointer
  // (see dragReadout.ts): placed here, once their size is known, before they're painted.
  const readout = useRef<HTMLDivElement>(null);
  const readoutSide = useRef<number | undefined>(undefined);
  useLayoutEffect(() => {
    const el = readout.current;
    const box = plot.current?.getBoundingClientRect();
    const area = stage.current?.getBoundingClientRect();
    if (!el || !drag || !box?.width || !area || !plotSize.width) {
      readoutSide.current = undefined;
      return;
    }
    const size = { width: el.offsetWidth, height: el.offsetHeight };
    const pointer = { at: drag.client, r: POINTER_ROOM };
    const within = (b: { left: number; top: number; right: number; bottom: number }) => ({
      left: b.left + 4,
      top: b.top + 4,
      right: b.right - 4,
      bottom: b.bottom - 4,
    });
    let place: ReadoutPlace;
    if (holding) {
      const k = box.width / plotSize.width;
      const toScreen = (p: Point) => {
        const local = toLocal(p);
        return { x: box.left + local.left * k, y: box.top + local.top * k };
      };
      // The graph's own numbers are better left uncovered too, where there's room.
      const numbers = plot.current?.querySelectorAll("[data-axis-number], [data-testid=number-line] text") ?? [];
      const avoid = [...numbers].map((n) => n.getBoundingClientRect()).filter((r) => r.width && r.height);
      place = placeHeldReadout(
        holding,
        geometry
          ? {
              kind: "numberLine",
              dot: geometry.dot,
              answer: geometry.answer,
              text: geometry.text,
              ends: [geometry.value(1), geometry.value(plotSize.width - 1)],
            }
          : { kind: "plane", view, lineWidth: graphLineWidth(graph) },
        toScreen,
        k,
        pointer,
        // On the graph; a number line is short, so its coordinates can go above or below it.
        { size, bounds: within(geometry ? area : box), avoid, side: readoutSide.current },
      );
    } else {
      // Over the sidebar: by the pointer.
      place = placeReadout({
        size,
        anchor: drag.client,
        shapes: [{ kind: "circle", ...pointer }],
        bounds: within({ left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight }),
        side: readoutSide.current,
      });
    }
    readoutSide.current = place.side;
    el.style.left = `${place.left}px`;
    el.style.top = `${place.top}px`;
  });

  // The dock: Select and Move; Points and Lines as flyouts (the last one used shows); Shade; Sliders.
  const dockTool = (t: GraphingTool): ModeTool => {
    const info = tools.find((x) => x.tool === t)!;
    return {
      id: t,
      label: info.label,
      icon: info.icon,
      key: letters ? info.key : undefined,
      buttonProps: toolButtonProps(t, info.label, info.hint),
      onPress: ({ detail }) => {
        if (sidebarPress.current?.dragged) {
          sidebarPress.current = null;
          return;
        }
        sidebarPress.current = null;
        chooseTool(t, detail === 0);
      },
    };
  };
  const toolButtonProps = (t: GraphingTool, label: string, hint: string) => ({
    "data-graphing-tool": t,
    title: `${label}: ${hint}`,
    onPointerDown: (e: React.PointerEvent) => onToolPointerDown(e, t),
    onContextMenu: (e: React.MouseEvent) => {
      if (e.ctrlKey) e.preventDefault();
    },
  });
  const flyout = (name: string, members: readonly GraphingTool[]): ModeDockItem => ({
    flyout: name,
    members: members.map(dockTool),
    buttonProps: (chosen) => toolButtonProps(chosen.id as GraphingTool, chosen.label, ""),
    skipPress: () => {
      if (!sidebarPress.current?.dragged) return false;
      sidebarPress.current = null;
      return true;
    },
  });
  const pieceTools = tools.filter((t) => isPieceTool(t.tool)).map((t) => t.tool);
  const points = pieceTools.filter((t) => t === "closedPoint" || t === "openPoint");
  const lines = pieceTools.filter((t) => t !== "closedPoint" && t !== "openPoint" && t !== "shade");
  const groups: ModeDockItem[][] = [
    [dockTool("select"), dockTool("pan")],
    [flyout("Points", points), flyout("Lines", lines), ...(pieceTools.includes("shade") ? [dockTool("shade")] : [])],
  ];
  if (graph.parameters.length)
    // eslint-disable-next-line react-hooks/refs -- the dock's handlers read the refs only when pressed, never while rendering
    groups.push([
      {
        id: "sliders",
        label: "Sliders",
        icon: <SlidersHorizontal size={26} aria-hidden="true" />,
        pressed: slidersOpen,
        onPress: () => setSlidersOpen((o) => !o),
        buttonProps: { "data-graphing-sliders": "" },
      },
    ]);
  const percent = 20 / Math.max(1e-9, view.xMax - view.xMin);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-testid="interactive-graphing"
      data-keeps-editing=""
      className="absolute inset-y-0 start-0 z-(--mc-z-dialog) flex flex-col text-fg"
      style={{ right: drawerInset }}
    >
      {/* The rest of the board, dimmed. The zoom below puts this graph under its card. */}
      <FocusFrame id={graph.id} canvas={canvas} onDone={onClose} catchPresses={false} />
      <ModeTop
        titleId={titleId}
        heading={
          <>
            Interactive graphing: {name}
            <span> (Escape also goes back)</span>
          </>
        }
        name={name}
        onDone={onClose}
        doneProps={{ "data-graphing-done": "" }}
        phone={phone}
        hint={
          // Room for its longest wording, so choosing a tool never changes the graph's space (it would move).
          <KeyHint
            hint={[{ text: hint }]}
            className="min-h-[calc(3lh+0.25rem)] text-center md:min-h-[calc(2lh+0.25rem)]"
            testId="graphing-hint"
          />
        }
        actionsLabel="Read aloud and voice"
        actions={
          <>
            <VoiceButton compact />
            {read.supported ? (
              read.speaking ? (
                <Button iconOnly variant="quiet" icon={<Square size={18} />} aria-label="Stop" onClick={read.stop} />
              ) : (
                <Button
                  iconOnly
                  variant="quiet"
                  icon={<Volume2 size={20} />}
                  aria-label="Read graph"
                  tooltip="Read the graph aloud"
                  onClick={read.read}
                />
              )
            ) : null}
          </>
        }
      />
      <div className="flex flex-col gap-1 empty:hidden">
        <ReadingStrip />
      </div>

      <div
        className="relative flex min-h-0 min-w-0 flex-1 flex-col"
        onPointerDown={(e) => {
          // A press on the dimmed board, around the card, finishes.
          if (e.target === e.currentTarget) onClose();
        }}
      >
        {/* Voice input's pill floats at the bottom of the graph's area, so the graph never moves for it. */}
        <VoiceStrip className="absolute inset-x-0 bottom-0 z-10 pb-2" />
        {graph.parameters.length && slidersOpen ? (
          <div className={`pointer-events-none absolute z-[3] ${phone ? "inset-x-3 top-0" : "end-3 top-0 w-[300px]"}`}>
            <ModePanel
              title={
                <>
                  Sliders
                  {graph.functions[0]?.latex ? <> · {graph.functions[0].latex.replace(/\\/g, "")}</> : null}
                </>
              }
              testId="graph-sliders"
              onClose={() => setSlidersOpen(false)}
              returnFocus={slidersButton}
            >
              {graph.parameters.map((p) => (
                <SliderRow
                  key={p.name}
                  param={p}
                  onChange={(v) => actions.setParameter(graph.id, p.name, v)}
                  onType={(v) => actions.typeParameter(graph.id, p.name, v)}
                />
              ))}
            </ModePanel>
          </div>
        ) : null}
        <div
          ref={stage}
          // The Sliders panel takes the stage's right side while it is open, so it never covers the graph.
          style={{ marginRight: graph.parameters.length && slidersOpen && !phone ? 312 : 0 }}
          className="relative min-h-0 min-w-0 flex-1 overflow-hidden"
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <div
            className="absolute transition-opacity duration-300"
            style={{
              opacity: settled ? 1 : 0,
              width: content.width * scale,
              height: content.height * scale,
              left: Math.max(MARGIN, (stageSize.width - content.width * scale) / 2),
              top: Math.max(MARGIN, (stageSize.height - content.height * scale) / 2),
            }}
          >
            <div
              data-testid="graphing-card"
              className={`flex flex-col rounded-md bg-white shadow-md ${dark ? "mc-embed-dark" : ""}`}
              style={{
                width: content.width,
                height: content.height,
                transform: `scale(${scale})`,
                transformOrigin: "0 0",
                color: "#1e1e1e",
              }}
            >
              <div
                ref={plot}
                tabIndex={-1}
                role="group"
                data-testid="graphing-plot"
                aria-label={`${name}. ${isPieceTool(tool) ? "Press Enter to place one in the middle." : ""}`}
                className={`relative min-h-0 flex-1 outline-none ${tool === "pan" ? "cursor-grab" : isPieceTool(tool) ? "cursor-crosshair" : ""}`}
                style={{ touchAction: "none", ["--mc-handle-ring" as string]: `${3 / scale}px` }}
              >
                <div className="absolute inset-0">
                  {numberLine ? (
                    <NumberLineView
                      graph={graph}
                      interactive={tool === "pan"}
                      onViewChange={(viewport) => actions.setViewport(graph.id, viewport)}
                      onLiveView={setLiveView}
                      pieces={draft.numberLinePieces}
                      piecesRow
                      hitPieces={tool === "select"}
                      highlight={highlight}
                    />
                  ) : (
                    <GraphView
                      graph={graph}
                      id={graph.id}
                      interactive={tool === "pan"}
                      onViewChange={(viewport) => actions.setViewport(graph.id, viewport)}
                      onLiveView={setLiveView}
                      pieces={draft}
                      piecesHitWidth={tool === "select" ? HANDLE / scale / 1.5 : undefined}
                      highlight={highlight}
                    />
                  )}
                </div>
                <div
                  className="absolute inset-0 overflow-hidden"
                  style={{ pointerEvents: "none" }}
                  data-testid="graphing-handles"
                >
                  {handles.map((h) => {
                    const local = toLocal(h.at);
                    const size = HANDLE / scale;
                    const region = h.piece.list === "shadedRegions";
                    return (
                      <button
                        key={`${h.piece.value.id}-${h.part}`}
                        type="button"
                        data-handle=""
                        data-piece={h.piece.value.id}
                        data-part={h.part}
                        aria-label={partLabel(draft, h.piece, h.part)}
                        aria-describedby={keysId}
                        className="mc-graphing-handle absolute flex items-center justify-center rounded-full"
                        style={{
                          left: local.left - size / 2,
                          top: local.top - size / 2,
                          width: size,
                          height: size,
                          pointerEvents: tool === "pan" ? "none" : "auto",
                          cursor: tool === "select" ? "grab" : undefined,
                          touchAction: "none",
                        }}
                        onKeyDown={(e) => onHandleKey(e, h)}
                        onClick={(e) => {
                          // A tap was handled as it was pressed; Enter or Space opens the options here.
                          if (e.detail !== 0) return;
                          const box = e.currentTarget.getBoundingClientRect();
                          setMenu({
                            ids: [h.piece.value.id],
                            anchor: { left: box.left, top: box.top, right: box.right, bottom: box.bottom },
                            byKeyboard: true,
                          });
                        }}
                      >
                        {region && tool === "select" ? (
                          <span
                            aria-hidden="true"
                            className="block rounded-full border-2 bg-white"
                            style={{
                              width: size * 0.36,
                              height: size * 0.36,
                              borderColor: h.piece.value.color,
                            }}
                          />
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
          {drag?.kind === "box" && drag.moved ? (
            <div
              aria-hidden="true"
              data-testid="graphing-box"
              className="pointer-events-none fixed z-[35] rounded-sm border-2 border-dashed border-accent bg-accent/10"
              style={{
                left: Math.min(drag.from.x, drag.client.x),
                top: Math.min(drag.from.y, drag.client.y),
                width: Math.abs(drag.client.x - drag.from.x),
                height: Math.abs(drag.client.y - drag.from.y),
              }}
            />
          ) : null}
          {bubble && drag ? (
            <div
              ref={readout}
              aria-hidden="true"
              data-testid="graphing-bubble"
              className="mc-drag-readout pointer-events-none fixed z-[35] px-1 text-xl font-bold whitespace-nowrap"
            >
              {bubble}
            </div>
          ) : null}
        </div>
        {/* The dock sits under the graph, centered; the corners' buttons are at its sides (above it on a phone). */}
        <div className={`relative z-[1] flex justify-center px-3 ${phone ? "pb-[4.5rem]" : "pb-3"}`}>
          <ModeDock
            label="Graphing tools"
            testId="graphing-sidebar"
            groups={groups}
            active={tool}
            onSelect={(id, byKeyboard) => chooseTool(id as GraphingTool, byKeyboard)}
            navRef={sidebar}
            navProps={{ "data-removing": drag?.kind === "move" && drag.overSidebar ? "" : undefined }}
            className={
              drag?.kind === "move" && drag.moved ? "outline-4 -outline-offset-4 outline-danger outline-dashed" : ""
            }
          />
        </div>
        <ModeCorners
          zoom={{
            canvasReady: true,
            percent,
            onZoomIn: () => actions.zoomGraph(graph.id, 2),
            onZoomOut: () => actions.zoomGraph(graph.id, 0.5),
            onResetZoom: () => actions.resetGraphView(graph.id),
          }}
          history={{
            canUndo: history.canUndo,
            canRedo: history.canRedo,
            undoLabel: history.undoLabel,
            redoLabel: history.redoLabel,
            onUndo: () => actions.undo(),
            onRedo: () => actions.redo(),
          }}
        />
      </div>
      <p id={keysId} className="sr-only">
        Arrow keys move it one gridline, Shift with an arrow key 5 gridlines. Enter opens its options. Delete removes
        it. Control A selects every piece.
      </p>
      {menu && selected.length ? (
        <PieceMenu
          selected={selected}
          pieces={pieces}
          anchor={menu.anchor}
          onChange={(change) =>
            save(
              withPieces(
                pieces,
                selected.map((p) => restyled(p, change)),
              ).change,
              restyleManyLabel(pieces, selected, change),
            )
          }
          onDelete={() => {
            const byKeyboard = menu.byKeyboard;
            remove(selected);
            if (byKeyboard)
              requestAnimationFrame(() => sidebar.current?.querySelector<HTMLElement>("[aria-pressed=true]")?.focus());
          }}
          onClose={closeMenu}
        />
      ) : null}
    </div>
  );
}
