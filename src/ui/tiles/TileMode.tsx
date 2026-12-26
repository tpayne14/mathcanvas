import { CircleSlash2, FlipHorizontal2, RotateCw, Square, Trash2, Volume2, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type RefObject } from "react";
import { announce } from "../../a11y/announcer";
import type { CanvasController } from "../../canvas";
import { clipIdFor } from "../../canvas/svg/drawing";
import { MatArea, MatNotes, TileHatch, TilePieces, TileShape } from "../../canvas/svg/tileDrawing";
import { FOCUS_MS } from "../../canvas/svg/viewport";
import type { WorkspaceActions } from "../../doc/actions";
import { displayName } from "../../doc/naming";
import { matText } from "../../doc/tiles";
import { frameLine, frameState, layoutChange } from "../../doc/tileFrame";
import { isBalanced, PAUSED_MESSAGE, type TileLinkStatus } from "../../doc/tileLink";
import {
  addTileAt,
  addTiles,
  deleteTiles,
  flipTiles,
  nameOf,
  pieceList,
  pieceRect,
  takePairs,
  tileDims,
  touchingZeroPairs,
  type IdPiece,
  type TileResult,
} from "../../doc/tilePieces";
import {
  applySpot,
  describeSpot,
  moveNextTo,
  moveToSide,
  overlapping,
  pickUpSpots,
  placeAt,
  settleTiles,
  snapTiles,
  turnTilesClear,
  type PlaceSpot,
  type SnapEdge,
} from "../../doc/tileSnap";
import type { TileKind, TilePiece, TileSign, Tiles } from "../../doc/types";
import { useMediaQuery } from "../../settings/settings";
import { setModeCommands, type ModeCommands } from "../../voice/voice";
import { Button, Tooltip } from "../base";
import { FocusFrame } from "../shell/FocusFrame";
import { KeyHint } from "../shell/KeyHint";
import { ModeCorners } from "../shell/ModeCorners";
import { ModeTop } from "../shell/ModeTop";
import { useDrawerInset } from "../shell/useDrawerInset";
import { ReadingStrip } from "../ReadingStrip";
import { VoiceButton, VoiceStrip } from "../VoiceControls";
import { hintFor } from "../hints";
import { placeTileBar, type Box } from "./tileBarPlacement";
import { parseTileVoice, type TileWord } from "./tileVoice";

/** Room around the enlarged mat, in pixels. */
const MARGIN = 16;
/** Room kept beside the mat for the zoom, undo and redo corners when the board is wide enough for it (pixels). */
const SIDE = 64;
/** The corners' buttons stand in these strips at the board's bottom corners (pixels), which the small bar keeps clear of. */
const CORNER_LEFT = { width: 64, height: 190 };
const CORNER_RIGHT = { width: 64, height: 120 };
/** How far the pointer must move before a press is a drag (pixels). */
const DRAG_START = 5;
/** The small bar's size, for placing it (pixels). */
const BAR_SIZE = { width: 320, height: 60 };

/** The tray's six tiles, in the order they are offered. */
const BANK: readonly { kind: TileKind; sign: TileSign }[] = [
  { kind: "one", sign: "positive" },
  { kind: "one", sign: "negative" },
  { kind: "x", sign: "positive" },
  { kind: "x", sign: "negative" },
  { kind: "xx", sign: "positive" },
  { kind: "xx", sign: "negative" },
];
/** How big a tray tile is drawn: a 1 tile this many pixels across (so an x tile is 3.6 times as long). */
const TRAY_UNIT = 16;

export interface TileModeProps {
  mat: Tiles;
  /** What the mat is joined to: its equation, or that link paused. */
  link: TileLinkStatus;
  actions: WorkspaceActions;
  /** The board is dark: the mat is drawn inverted, as on the board. */
  dark: boolean;
  onClose(): void;
  /** The board it's open over: it zooms to this mat, dims the rest and goes back when closed. */
  canvas: RefObject<CanvasController | null>;
  read: { supported: boolean; speaking: boolean; read(): void; stop(): void };
  history: { canUndo: boolean; canRedo: boolean; undoLabel?: string; redoLabel?: string };
}

interface Point {
  x: number;
  y: number;
}
/** A press and drag in progress. */
type Drag =
  | {
      kind: "move";
      ids: string[];
      origin: Record<string, TilePiece>;
      start: Point;
      startClient: Point;
      moved: boolean;
      /** Where the pointer is over: the mat, or somewhere a tile is taken away (the tray, the trash, off the mat). */
      removing: boolean;
      pointer: Point;
      /** A plain press on a tile that was one of several selected, which then selects just it. */
      narrow: boolean;
      /** The tile pressed. */
      pressed: string;
    }
  | { kind: "box"; start: Point; now: Point; startClient: Point; moved: boolean; base: Set<string> }
  | {
      kind: "bank";
      tile: { kind: TileKind; sign: TileSign };
      startClient: Point;
      pointer: Point;
      moved: boolean;
      /** The pointer is over a place that takes the tile away (the tray, or off the mat): nothing is added. */
      removing: boolean;
    };

/** The strips at the board's bottom corners where the zoom, undo and redo buttons stand. */
function cornerBoxes(stage: Box): Box[] {
  return [
    { left: stage.left, top: stage.top + stage.height - CORNER_LEFT.height, ...CORNER_LEFT },
    {
      left: stage.left + stage.width - CORNER_RIGHT.width,
      top: stage.top + stage.height - CORNER_RIGHT.height,
      ...CORNER_RIGHT,
    },
  ];
}

/** A client point as tile units on the mat whose card is at `card`. */
function unitsAt(client: Point, card: Box | undefined, unitPx: number): Point {
  return card ? { x: (client.x - card.left) / unitPx, y: (client.y - card.top) / unitPx } : { x: 0, y: 0 };
}

/** The tiles of a move as dragged (the pointer at `now`, tile units), and where they would come to rest. */
function movedPieces(m: Tiles, d: Extract<Drag, { kind: "move" }>, now: Point) {
  const dx = now.x - d.start.x;
  const dy = now.y - d.start.y;
  const moving: IdPiece[] = d.ids.flatMap((id) => {
    const o = d.origin[id];
    return o ? [{ id, ...o, x: o.x + dx, y: o.y + dy }] : [];
  });
  const stationary = pieceList(m.pieces).filter((p) => !d.ids.includes(p.id));
  return { moving, stationary, snapped: snapTiles(stationary, moving) };
}

/** A tile dragged out of the tray as it would sit if let go with the pointer at `now`. */
function bankDrop(m: Tiles, tile: { kind: TileKind; sign: TileSign }, now: Point) {
  const dims = tileDims(tile.kind, false);
  const moving: IdPiece[] = [
    { id: "new", kind: tile.kind, sign: tile.sign, turned: false, x: now.x - dims.w / 2, y: now.y - dims.h / 2 },
  ];
  const stationary = pieceList(m.pieces);
  return { moving, stationary, snapped: snapTiles(stationary, moving) };
}

const within = (p: Point, r: DOMRect | undefined | null) =>
  !!r && p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom;

/**
 * The tile mode (roadmap 2.26, Track O): a mat enlarged to fill the board area, modelled on Interactive graphing
 * (top line with Done, the key hint and voice; the dock and corners below). Tiles are dragged from the tray along the
 * mat's edge, moved, turned, flipped and taken away by hand; they snap to a matching side. Done or Escape goes back
 * to the board with the mat looking as it was left.
 */
export function TileMode({ mat, link, actions, dark, onClose, canvas, read, history }: TileModeProps) {
  const titleId = useId();
  const drawerInset = useDrawerInset();
  const phone = useMediaQuery("(width < 48rem)");
  const name = displayName(mat);
  const variable = mat.variable ?? "x";
  const balanced = isBalanced(mat);
  const wasBalanced = useRef(balanced);
  // Said once, politely, when the two sides stop matching: no explanation (decision 16).
  useEffect(() => {
    if (wasBalanced.current && !balanced) announce("Not balanced");
    wasBalanced.current = balanced;
  }, [balanced]);
  const stage = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const trayRef = useRef<HTMLDivElement>(null);
  const trashRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 });
  const [trayHeight, setTrayHeight] = useState(72);
  const [geo, setGeo] = useState<{ stage: Box; card: Box; tray: Box } | null>(null);
  const [settled, setSettled] = useState(() => document.documentElement.dataset.motion === "reduce");
  const [zoom, setZoom] = useState(1);
  const [selectedIds, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [drag, setDragState] = useState<Drag | null>(null);
  /** Tiles picked up without a pointer, and the places they could go (`index` is the one in view). */
  const [carry, setCarry] = useState<{ ids: string[]; spots: PlaceSpot[]; index: number } | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const measureRef = useRef<() => void>(() => {});
  const setDrag = (d: Drag | null) => {
    dragRef.current = d;
    setDragState(d);
  };
  // The same, for the zoom below, which must not run again just because the mat has faded in.
  const shownRef = useRef(settled);
  useEffect(() => {
    shownRef.current = settled;
  }, [settled]);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(true), FOCUS_MS + 60);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const box = (e: Element | null): Box => {
      const r = e?.getBoundingClientRect();
      return { left: r?.left ?? 0, top: r?.top ?? 0, width: r?.width ?? 0, height: r?.height ?? 0 };
    };
    const measure = () => {
      setStageSize((p) =>
        p.width === el.offsetWidth && p.height === el.offsetHeight
          ? p
          : { width: el.offsetWidth, height: el.offsetHeight },
      );
      setTrayHeight(trayRef.current?.offsetHeight ?? 72);
      const next = { stage: box(el), card: box(cardRef.current), tray: box(trayRef.current) };
      setGeo((p) => (p && JSON.stringify(p) === JSON.stringify(next) ? p : next));
    };
    measureRef.current = measure;
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    if (cardRef.current) observer.observe(cardRef.current);
    if (trayRef.current) observer.observe(trayRef.current);
    el.addEventListener("scroll", measure);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
  }, []);

  // Where things are on the screen is measured again after every change that could move them (a size that stays
  // the same can still move: the mat is centred).
  useEffect(() => {
    const frame = requestAnimationFrame(() => measureRef.current());
    return () => cancelAnimationFrame(frame);
  });

  // The mat's board handles (resize, rotate) are hidden while the mode is open: it isn't for resizing the mat.
  useEffect(() => {
    const region = document.getElementById("canvas-region");
    region?.setAttribute("data-tile-mode", "");
    region?.setAttribute("data-object-mode", "");
    return () => {
      region?.removeAttribute("data-tile-mode");
      region?.removeAttribute("data-object-mode");
    };
  }, []);

  // The board zooms to this mat so it lies under its card, and goes back when this closes.
  useEffect(() => {
    const board = document.getElementById("canvas-region")?.getBoundingClientRect();
    const area = stage.current?.getBoundingClientRect();
    if (!board || !area || !stageSize.width) return;
    // The same room the card leaves, so the board's mat lies under the card.
    const side = area.width > 600 ? SIDE : MARGIN;
    canvas.current?.zoomToObject(mat.id, {
      // Once the card is in sight it moves at once when the room changes (the sum's line appearing above it, say),
      // so the board's mat does too rather than gliding after it.
      atOnce: shownRef.current,
      margin: {
        left: area.left - board.left + side,
        right: board.right - area.right + side,
        top: area.top - board.top + MARGIN,
        bottom: board.bottom - area.bottom + 2 * MARGIN + trayHeight,
      },
    });
  }, [canvas, mat.id, stageSize.width, stageSize.height, trayHeight]);
  useEffect(
    () => () => {
      canvas.current?.restoreView();
    },
    [canvas],
  );

  const fit = Math.max(
    0.1,
    Math.min(
      (stageSize.width - 2 * (stageSize.width > 600 ? SIDE : MARGIN)) / mat.size.width,
      (stageSize.height - 3 * MARGIN - trayHeight) / mat.size.height,
    ),
  );
  const scale = fit * zoom;
  const unitPx = scale * mat.unit;
  const cardW = mat.size.width * scale;
  const cardH = mat.size.height * scale;
  const hatch = useMemo(() => clipIdFor(`tile-mode-${mat.id}`), [mat.id]);

  // Tiles taken away elsewhere (undo, voice) leave the selection.
  const selection = useMemo(() => [...selectedIds].filter((id) => mat.pieces[id]), [selectedIds, mat.pieces]);
  const selectedSet = useMemo(() => new Set(selection), [selection]);

  // The latest of everything the pointer and key handlers need, so they never act on a stale mat.
  const latest = useRef({ mat, selection, unitPx, geo, carry });
  useEffect(() => {
    latest.current = { mat, selection, unitPx, geo, carry };
  });

  /** Writes a change to the mat as one undoable step, and says it. */
  const run = (result: TileResult, label: string): boolean => {
    if ("error" in result) {
      announce(result.error, "assertive");
      return false;
    }
    const m = latest.current.mat;
    actions.update(m.id, { pieces: { ...result.pieces }, ...(result.size ? { size: result.size } : {}) }, label);
    // A move that leaves a zero pair touching says so, quietly.
    const pairs = touchingZeroPairs({ ...m, pieces: result.pieces }).length;
    const before = touchingZeroPairs(m).length;
    announce(
      pairs > before && !/taken away|Removed/.test(result.said)
        ? `${result.said}. ${pairs} ${pairs === 1 ? "zero pair" : "zero pairs"} touching`
        : result.said,
    );
    return true;
  };
  const removePairs = () => {
    const m = latest.current.mat;
    const pairs = touchingZeroPairs(m);
    return pairs.length ? run(takePairs(m, pairs), "Remove zero pairs") : false;
  };
  const removePair = (pair: readonly [string, string]) =>
    run(takePairs(latest.current.mat, [pair]), "Remove zero pair");
  const needSelection = () => {
    announce("Pick a tile first: press it, or say “select the x tile”.", "assertive");
    return false;
  };
  const doTurn = () => {
    const { mat: m, selection: sel } = latest.current;
    return sel.length ? run(turnTilesClear(m, sel), "Turn tiles") : needSelection();
  };
  const doFlip = () => {
    const { mat: m, selection: sel } = latest.current;
    return sel.length ? run(flipTiles(m, sel, m.variable ?? "x"), "Flip tiles") : needSelection();
  };
  const doDelete = () => {
    const { mat: m, selection: sel } = latest.current;
    return sel.length ? run(deleteTiles(m, sel, m.variable ?? "x"), "Take away tiles") : needSelection();
  };
  const selectWhere = (test: (p: IdPiece) => boolean) => {
    const ids = pieceList(latest.current.mat.pieces)
      .filter(test)
      .map((p) => p.id);
    setSelected(new Set(ids));
    return ids;
  };

  // ------------------------------------------------------------------ the pointer

  const toUnits = (client: Point): Point => unitsAt(client, latest.current.geo?.card, latest.current.unitPx);
  /** Where the pointer is a place that takes tiles away: over the tray, over the trash spot, or off the mat. */
  const removesAt = (client: Point) =>
    within(client, trayRef.current?.getBoundingClientRect()) ||
    within(client, trashRef.current?.getBoundingClientRect()) ||
    !within(client, cardRef.current?.getBoundingClientRect());

  const finishMove = (d: Extract<Drag, { kind: "move" }>, pointer: Point) => {
    const m = latest.current.mat;
    if (removesAt(pointer)) {
      run(deleteTiles(m, d.ids, m.variable ?? "x"), "Take away tiles");
      return;
    }
    const { stationary, snapped } = movedPieces(m, d, toUnits(pointer));
    const placed: IdPiece[] = Object.entries(snapped.pieces).map(([id, p]) => ({ id, ...p }));
    const settledPieces = settleTiles(m, stationary, placed);
    if (!settledPieces) {
      announce("There is no room there, so the tiles went back.", "assertive");
      return;
    }
    const pieces = { ...m.pieces, ...settledPieces };
    const changed = d.ids.some((id) => {
      const a = m.pieces[id]!;
      const b = pieces[id]!;
      return a.x !== b.x || a.y !== b.y || a.turned !== b.turned;
    });
    if (!changed) return;
    const first = pieces[d.ids[0]!]!;
    const turned = d.ids.length === 1 && m.pieces[d.ids[0]!]!.turned !== first.turned;
    const next = snapped.edge ? m.pieces[snapped.edge.to] : undefined;
    const what =
      d.ids.length === 1 ? `the ${nameOf(first.kind, first.sign, 1, m.variable ?? "x")}` : `${d.ids.length} tiles`;
    run(
      {
        pieces,
        said: `Moved ${what}${turned ? ", turned" : ""}${next ? `, next to the ${nameOf(next.kind, next.sign, 1, m.variable ?? "x")}` : ""}`,
      },
      "Move tiles",
    );
  };

  const finishBank = (d: Extract<Drag, { kind: "bank" }>, pointer: Point) => {
    const m = latest.current.mat;
    if (!d.moved) {
      run(addTiles(m, d.tile.kind, d.tile.sign, 1), "Add tiles");
      return;
    }
    if (removesAt(pointer)) {
      // Let go off the mat or back on the tray: nothing was added.
      announce("Cancelled: no tile added.");
      return;
    }
    const { snapped, stationary } = bankDrop(m, d.tile, toUnits(pointer));
    const placed = { id: "new", ...snapped.pieces.new! };
    const settledPieces = settleTiles(m, stationary, [placed]);
    if (!settledPieces) {
      announce("There is no room there. Drop it on a clear spot.", "assertive");
      return;
    }
    const { id: _id, ...piece } = { id: "new", ...settledPieces.new! };
    void _id;
    run(addTileAt(m, piece), "Add tiles");
  };

  /** Starts watching the pointer for the rest of a press (moves and the release), wherever it goes. */
  const track = () => {
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const pointer = { x: e.clientX, y: e.clientY };
      const moved = d.moved || Math.hypot(pointer.x - d.startClient.x, pointer.y - d.startClient.y) > DRAG_START;
      if (d.kind === "move") setDrag({ ...d, moved, pointer, removing: moved && removesAt(pointer) });
      else if (d.kind === "box") setDrag({ ...d, moved, now: toUnits(pointer) });
      else setDrag({ ...d, moved, pointer, removing: moved && removesAt(pointer) });
    };
    const onEnd = (e: PointerEvent) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onEnd);
      window.removeEventListener("pointercancel", onEnd);
      const d = dragRef.current;
      setDrag(null);
      if (!d || e.type === "pointercancel") return;
      const pointer = { x: e.clientX, y: e.clientY };
      if (d.kind === "move") {
        if (!d.moved) {
          if (d.narrow && !e.shiftKey) setSelected(new Set([d.pressed]));
          return;
        }
        finishMove(d, pointer);
      } else if (d.kind === "box") {
        if (!d.moved) {
          if (!e.shiftKey) setSelected(new Set());
          return;
        }
        const x0 = Math.min(d.start.x, d.now.x);
        const x1 = Math.max(d.start.x, d.now.x);
        const y0 = Math.min(d.start.y, d.now.y);
        const y1 = Math.max(d.start.y, d.now.y);
        const hit = pieceList(latest.current.mat.pieces)
          .filter((p) => overlapping(pieceRect(p), { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }))
          .map((p) => p.id);
        setSelected(new Set([...d.base, ...hit]));
        if (hit.length) announce(`${hit.length} ${hit.length === 1 ? "tile" : "tiles"} selected`);
      } else {
        finishBank({ ...d, moved: d.moved }, pointer);
      }
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onEnd);
    window.addEventListener("pointercancel", onEnd);
  };

  const onMatPointerDown = (e: React.PointerEvent<Element>) => {
    if (e.button !== 0) return;
    if (latest.current.carry) setCarry(null);
    const client = { x: e.clientX, y: e.clientY };
    const hit = (e.target as Element).closest("[data-tile-id],[data-tile-button]");
    const id = hit?.getAttribute("data-tile-id") ?? hit?.getAttribute("data-tile-button");
    const start = toUnits(client);
    if (id) {
      let next = new Set(selectedSet);
      let narrow = false;
      if (e.shiftKey) {
        if (next.has(id)) {
          next.delete(id);
          setSelected(next);
          return;
        }
        next.add(id);
      } else if (!next.has(id)) next = new Set([id]);
      else narrow = next.size > 1;
      setSelected(next);
      const ids = [...next];
      const origin = Object.fromEntries(ids.map((i) => [i, mat.pieces[i]!]));
      setDrag({
        kind: "move",
        ids,
        origin,
        start,
        startClient: client,
        moved: false,
        removing: false,
        pointer: client,
        narrow,
        pressed: id,
      });
    } else {
      setDrag({
        kind: "box",
        start,
        now: start,
        startClient: client,
        moved: false,
        base: e.shiftKey ? new Set(selectedSet) : new Set(),
      });
    }
    track();
  };

  const onTrayDown = (tile: { kind: TileKind; sign: TileSign }) => (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const client = { x: e.clientX, y: e.clientY };
    setDrag({ kind: "bank", tile, startClient: client, pointer: client, moved: false, removing: false });
    track();
  };

  // ------------------------------------------------------------------ pick up and place (no pointer)

  /** The first place is in focus as tiles are picked up, and its words are already in what was said then. */
  const skipSpotSay = useRef(false);
  const focusTile = (id: string) =>
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-tile-button="${id}"]`)?.focus());
  /** Picks tiles up: the places they could go are offered, nearest first, with the nearest in view. */
  const pickUp = (id: string) => {
    const { mat: m, selection: sel } = latest.current;
    const ids = sel.includes(id) && sel.length > 1 ? sel : [id];
    const spots = pickUpSpots(m, ids);
    if (!spots.length) {
      announce("There is nowhere to put that down. Take something away, or make the mat bigger.", "assertive");
      return;
    }
    const first = m.pieces[ids[0]!]!;
    const what =
      ids.length === 1 ? `the ${nameOf(first.kind, first.sign, 1, m.variable ?? "x")}` : `${ids.length} tiles`;
    setSelected(new Set(ids));
    setCarry({ ids, spots, index: 0 });
    skipSpotSay.current = true;
    const here: IdPiece[] = ids.flatMap((i) => (m.pieces[i] ? [{ id: i, ...m.pieces[i]! }] : []));
    announce(
      `Picked up ${what}. ${spots.length} ${spots.length === 1 ? "place" : "places"}, nearest ${describeSpot(m, here, spots[0]!)}. Arrow keys or Tab choose another, Space puts it down, Escape puts it back`,
    );
  };
  const cancelCarry = () => {
    const c = latest.current.carry;
    if (!c) return;
    setCarry(null);
    announce("Put back");
    focusTile(c.ids[0]!);
  };
  const putDown = (index: number) => {
    const { mat: m, carry: c } = latest.current;
    const spot = c?.spots[index];
    if (!c || !spot) return;
    const placed = placeAt(m, c.ids, spot);
    setCarry(null);
    if (!placed) {
      announce("There is no room there, so the tiles went back.", "assertive");
      focusTile(c.ids[0]!);
      return;
    }
    const moving: IdPiece[] = c.ids.flatMap((id) => (m.pieces[id] ? [{ id, ...m.pieces[id]! }] : []));
    const first = moving[0]!;
    const what =
      moving.length === 1 ? `the ${nameOf(first.kind, first.sign, 1, m.variable ?? "x")}` : `${moving.length} tiles`;
    run(
      { pieces: placed, said: `Moved ${what}, ${spot.edge ? "" : "to "}${describeSpot(m, moving, spot)}` },
      "Move tiles",
    );
    focusTile(c.ids[0]!);
  };
  // The first place is in focus when tiles are picked up.
  const carrying = carry ? carry.ids.join(",") : "";
  useEffect(() => {
    if (!carrying) return;
    const frame = requestAnimationFrame(() =>
      document.querySelector<HTMLElement>('[data-testid="tile-spot"][data-spot-index="0"]')?.focus(),
    );
    return () => cancelAnimationFrame(frame);
  }, [carrying]);
  /** Arrow keys on a place go to the nearest place that way; on a tile, to the nearest tile that way. */
  const arrow = (
    e: React.KeyboardEvent,
    here: { x: number; y: number },
    others: readonly { id: string; x: number; y: number }[],
    pick: (id: string) => void,
  ) => {
    const dir: Record<string, [number, number]> = {
      ArrowRight: [1, 0],
      ArrowLeft: [-1, 0],
      ArrowDown: [0, 1],
      ArrowUp: [0, -1],
    };
    const d = dir[e.key];
    if (!d) return;
    e.preventDefault();
    let best: string | null = null;
    let bestCost = Infinity;
    for (const o of others) {
      const dx = o.x - here.x;
      const dy = o.y - here.y;
      const along = dx * d[0] + dy * d[1];
      const across = Math.abs(dx * d[1] + dy * d[0]);
      if (along <= 0.01 || across > along * 2.5) continue;
      const cost = along + across * 1.5;
      if (cost < bestCost) {
        bestCost = cost;
        best = o.id;
      }
    }
    if (best) pick(best);
  };

  // ------------------------------------------------------------------ the keys

  // Escape cancels a drag, or else goes back to the board, wherever the focus is (the command box and voice strip keep
  // their own Escape). R, F and Delete turn, flip and take away the tiles picked.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (e.defaultPrevented) return;
        if (e.target instanceof Element && e.target.closest("[data-keeps-escape]")) return;
        e.preventDefault();
        e.stopPropagation();
        if (latest.current.carry) cancelCarry();
        else if (dragRef.current) setDrag(null);
        else onClose();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) {
        if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "a" && !typing(e.target)) {
          e.preventDefault();
          e.stopPropagation();
          const ids = selectWhere(() => true);
          announce(`${ids.length} ${ids.length === 1 ? "tile" : "tiles"} selected`);
        }
        return;
      }
      if (typing(e.target) || dragRef.current || latest.current.carry) return;
      const key = e.key.toLowerCase();
      const act =
        key === "r" ? doTurn : key === "f" ? doFlip : key === "delete" || key === "backspace" ? doDelete : null;
      if (!act) return;
      e.preventDefault();
      e.stopPropagation();
      act();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  // ------------------------------------------------------------------ voice

  // What's said while it's open is its own where it knows it, and the board's where it doesn't ("add two x tiles").
  const voice = useRef<ModeCommands>(() => null);
  useEffect(() => {
    voice.current = (alternatives) => {
      for (const said of alternatives) {
        const parsed = parseTileVoice(said, variable);
        if (!parsed) continue;
        const sel = latest.current.selection;
        switch (parsed.kind) {
          case "done":
            onClose();
            return { ok: true as const, message: `Closed the tile mode for ${name}`, announce: true };
          case "turn":
          case "flip":
          case "delete": {
            if (!sel.length) return { ok: false as const, message: "Pick a tile first, like “select the x tile”." };
            const m = latest.current.mat;
            const result =
              parsed.kind === "turn"
                ? turnTilesClear(m, sel)
                : parsed.kind === "flip"
                  ? flipTiles(m, sel, m.variable ?? "x")
                  : deleteTiles(m, sel, m.variable ?? "x");
            if ("error" in result) return { ok: false as const, message: result.error };
            actions.update(
              m.id,
              { pieces: { ...result.pieces } },
              parsed.kind === "turn" ? "Turn tiles" : parsed.kind === "flip" ? "Flip tiles" : "Take away tiles",
            );
            return { ok: true as const, message: result.said, announce: true };
          }
          case "moveNext":
          case "moveSide": {
            const m = latest.current.mat;
            const v = m.variable ?? "x";
            const all = pieceList(m.pieces);
            const find = (w: TileWord) => all.filter((p) => p.kind === w.tile && (!w.sign || p.sign === w.sign));
            const said = (w: TileWord) => nameOf(w.tile, w.sign ?? "positive", 1, v);
            const movers = find(parsed.what);
            if (!movers.length) return { ok: false as const, message: `There is no ${said(parsed.what)} on the mat.` };
            // The one picked if it is one of them, else the newest.
            const mover = movers.find((p) => latest.current.selection.includes(p.id)) ?? movers[movers.length - 1]!;
            let result: TileResult;
            if (parsed.kind === "moveSide") result = moveToSide(m, [mover.id], parsed.zone);
            else {
              const targets = find(parsed.to).filter((p) => p.id !== mover.id);
              if (!targets.length)
                return { ok: false as const, message: `There is no other ${said(parsed.to)} on the mat.` };
              const at = pieceRect(mover);
              const near = (p: IdPiece) => Math.hypot(p.x - at.x, p.y - at.y);
              const target = targets.sort((a, b) => near(a) - near(b))[0]!;
              result = moveNextTo(m, mover.id, target.id, parsed.on);
            }
            if ("error" in result) return { ok: false as const, message: result.error };
            actions.update(m.id, { pieces: { ...result.pieces } }, "Move tiles");
            return { ok: true as const, message: result.said, announce: true };
          }
          case "selectAll":
          case "selectNone":
          case "select": {
            const ids =
              parsed.kind === "selectNone"
                ? selectWhere(() => false)
                : parsed.kind === "selectAll"
                  ? selectWhere(() => true)
                  : selectWhere((p) => p.kind === parsed.tile && (!parsed.sign || p.sign === parsed.sign));
            if (parsed.kind === "selectNone") return { ok: true as const, message: "Nothing selected", announce: true };
            if (!ids.length) return { ok: false as const, message: "There are no tiles like that on the mat." };
            return {
              ok: true,
              message: `${ids.length} ${ids.length === 1 ? "tile" : "tiles"} selected`,
              announce: true,
            };
          }
        }
      }
      return null;
    };
  });
  useEffect(() => {
    setModeCommands((alternatives) => voice.current(alternatives), true);
    return () => setModeCommands(null);
  }, []);

  const hint = hintFor({ kind: "mode", mode: "tiles" })!;

  // ------------------------------------------------------------------ what is drawn

  const toNow = (p: Point) => unitsAt(p, geo?.card, unitPx);
  const moving = drag?.kind === "move" && drag.moved ? movedPieces(mat, drag, toNow(drag.pointer)) : null;
  const carried = carry ? carry.ids.flatMap((id) => (mat.pieces[id] ? [{ id, ...mat.pieces[id]! }] : [])) : [];
  const inView = carry ? carry.spots[carry.index] : undefined;
  const carryShown = inView ? applySpot(carried, inView) : null;
  const shown: Record<string, TilePiece> = moving
    ? { ...mat.pieces, ...moving.snapped.pieces }
    : carryShown
      ? { ...mat.pieces, ...carryShown }
      : mat.pieces;
  // Zero pairs: a positive and a negative tile of one kind that touch (as they lie now, or would if let go).
  const pairs = touchingZeroPairs({ ...mat, pieces: shown });
  const bankMoving = drag?.kind === "bank" && drag.moved ? drag : null;
  const bankOverMat = bankMoving && !bankMoving.removing;
  const bankPreview = bankMoving && bankOverMat ? bankDrop(mat, bankMoving.tile, toNow(bankMoving.pointer)) : null;
  const edge: SnapEdge | null = moving?.snapped.edge ?? bankPreview?.snapped.edge ?? null;
  const box = drag?.kind === "box" && drag.moved ? drag : null;
  const draggingTiles = drag?.kind === "move" && drag.moved;
  const idle = !drag && !carry;
  const faded = useMemo(
    () => (drag?.kind === "move" && drag.moved && drag.removing ? new Set(drag.ids) : undefined),
    [drag],
  );

  // Each pair's box on the screen, and where its small × (Remove this zero pair) goes, in clear space.
  const pairRects = pairs.map((pair) => {
    const rs = pair.map((id) => pieceRect(shown[id]!));
    const x0 = Math.min(...rs.map((r) => r.x));
    const y0 = Math.min(...rs.map((r) => r.y));
    return {
      pair,
      x: x0,
      y: y0,
      w: Math.max(...rs.map((r) => r.x + r.w)) - x0,
      h: Math.max(...rs.map((r) => r.y + r.h)) - y0,
    };
  });
  const tileBoxes: Box[] = geo
    ? pieceList(shown).map((p) => {
        const r = pieceRect(p);
        return {
          left: geo.card.left + r.x * unitPx,
          top: geo.card.top + r.y * unitPx,
          width: r.w * unitPx,
          height: r.h * unitPx,
        };
      })
    : [];
  const removeTaken: Box[] = [];
  const removeAt =
    geo && idle
      ? pairRects.map((r) => {
          const size = { width: 44, height: 44 };
          const sel: Box = {
            left: geo.card.left + r.x * unitPx - 6,
            top: geo.card.top + r.y * unitPx - 6,
            width: r.w * unitPx + 12,
            height: r.h * unitPx + 12,
          };
          const at = placeTileBar(sel, size, geo.stage, [
            geo.tray,
            ...tileBoxes,
            ...cornerBoxes(geo.stage),
            ...removeTaken,
          ]);
          removeTaken.push({ ...at, ...size });
          return { ...at, pair: r.pair };
        })
      : [];

  // The small bar (Flip, Rotate, Delete): beside the tiles picked, in clear space.
  const barAt = (() => {
    if (!geo || !selection.length || !idle) return null;
    const rects = selection.map((id) => pieceRect(mat.pieces[id]!));
    const x0 = Math.min(...rects.map((r) => r.x));
    const y0 = Math.min(...rects.map((r) => r.y));
    const x1 = Math.max(...rects.map((r) => r.x + r.w));
    const y1 = Math.max(...rects.map((r) => r.y + r.h));
    // The picked tiles' rings stand a few pixels outside them.
    const RING = 8;
    const sel: Box = {
      left: geo.card.left + x0 * unitPx - RING,
      top: geo.card.top + y0 * unitPx - RING,
      width: (x1 - x0) * unitPx + 2 * RING,
      height: (y1 - y0) * unitPx + 2 * RING,
    };
    const others: Box[] = pieceList(mat.pieces)
      .filter((p) => !selectedSet.has(p.id))
      .map((p) => {
        const r = pieceRect(p);
        return {
          left: geo.card.left + r.x * unitPx,
          top: geo.card.top + r.y * unitPx,
          width: r.w * unitPx,
          height: r.h * unitPx,
        };
      });
    const avoid = [
      geo.tray,
      ...others,
      ...cornerBoxes(geo.stage),
      ...removeAt.map((r) => ({ left: r.left, top: r.top, width: 44, height: 44 })),
    ];
    const area: Box = geo.stage;
    const size = { width: Math.min(BAR_SIZE.width, Math.max(0, geo.stage.width - 16)), height: BAR_SIZE.height };
    return { ...placeTileBar(sel, size, area, avoid), width: size.width };
  })();
  const anyX = selection.some((id) => mat.pieces[id]?.kind === "x");
  // One quiet line under the sum: what it follows, that the link is paused, or what the frame wants.
  const status =
    link.status === "paused"
      ? PAUSED_MESSAGE
      : mat.matLayout === "area"
        ? frameLine(mat)
        : link.status === "linked"
          ? `Following ${displayName(link.equation)}`
          : "";
  // The sum of all the tiles means nothing on a frame, whose edges and inside say different things.
  const frame = mat.matLayout === "area" ? frameState(mat) : null;
  const sum = frame
    ? frame.state === "fill" || frame.state === "filled"
      ? frame.factors
      : "Area frame"
    : matText(mat);
  const setLayout = (layout: Tiles["matLayout"]) => {
    const change = layoutChange(latest.current.mat, layout);
    if (!change) return;
    actions.update(
      mat.id,
      change.patch as Parameters<WorkspaceActions["update"]>[1],
      `Made ${displayName(mat)} ${layout === "area" ? "an area frame" : layout === "equation" ? "an equation mat" : "a plain mat"}`,
    );
    announce(layout === "area" ? "Area frame" : layout === "equation" ? "Equation mat" : "Plain mat");
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-testid="tile-mode"
      data-keeps-editing=""
      className="absolute inset-y-0 start-0 z-(--mc-z-dialog) flex flex-col text-fg"
      style={{ right: drawerInset }}
    >
      <FocusFrame id={mat.id} canvas={canvas} onDone={onClose} catchPresses={false} />
      <ModeTop
        titleId={titleId}
        heading={
          <>
            Tile mode: {name}
            <span> (Escape also goes back)</span>
          </>
        }
        name={name}
        onDone={onClose}
        doneProps={{ "data-tiles-done": "" }}
        phone={phone}
        hint={
          <div className="flex flex-col items-center gap-0.5">
            {/* An empty mat says nothing: a lone "0" over the hint reads as a stray number. */}
            {frame || Object.keys(mat.pieces).length > 0 ? (
              <p
                data-testid="tile-sum"
                className="m-0 text-(length:--mc-text-base) font-bold text-fg"
                aria-label={`The tiles say ${sum}`}
              >
                {sum === "0" ? "Total: 0" : sum}
              </p>
            ) : null}
            {status ? (
              <p
                data-testid="tile-status"
                className="m-0 text-(length:--mc-text-base) text-fg"
                aria-description={link.status === "paused" ? link.why : undefined}
              >
                {status}
              </p>
            ) : null}
            <KeyHint hint={hint} testId="tiles-hint" />
          </div>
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
                  aria-label="Read tiles"
                  tooltip="Read the tiles aloud"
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
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
        <VoiceStrip className="absolute inset-x-0 bottom-0 z-10 pb-2" />
        <div
          ref={stage}
          className="relative min-h-0 min-w-0 flex-1 overflow-auto"
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <div
            className="relative mx-auto transition-opacity duration-300"
            style={{
              opacity: settled ? 1 : 0,
              width: cardW,
              // The same box the board's mat is zoomed into (see the zoom above), so the two lie one on the other.
              marginTop: MARGIN + Math.max(0, (stageSize.height - 3 * MARGIN - trayHeight - cardH) / 2),
              marginBottom: MARGIN,
            }}
          >
            <div
              ref={cardRef}
              data-testid="tile-card"
              className={`relative rounded-md bg-white shadow-md ${dark ? "mc-embed-dark" : ""}`}
              style={{ width: cardW, height: cardH, color: "#1e1e1e" }}
            >
              <svg
                ref={svgRef}
                width={cardW}
                height={cardH}
                viewBox={`0 0 ${mat.size.width} ${mat.size.height}`}
                role="img"
                aria-label={`${name}: ${matText(mat)}`}
                data-testid="tile-mat"
                className="block touch-none select-none"
                onPointerDown={onMatPointerDown}
              >
                <defs>
                  <TileHatch id={hatch} stroke={mat.style.stroke} />
                </defs>
                <MatArea
                  mat={mat}
                  unit={mat.unit}
                  width={mat.size.width}
                  height={mat.size.height}
                  stroke={mat.style.stroke}
                  balanced={balanced}
                />
                <MatNotes mat={mat} unit={mat.unit} height={mat.size.height} stroke={mat.style.stroke} insideOnly />
                <TilePieces
                  pieces={shown}
                  unit={mat.unit}
                  variable={mat.variable}
                  stroke={mat.style.stroke}
                  hatchId={hatch}
                  minFont={14 / scale}
                  selected={selectedSet}
                  faded={faded}
                />
                {pairRects.map((r) => (
                  <rect
                    key={r.pair.join("|")}
                    data-part="zero-pair"
                    data-testid="zero-pair"
                    x={r.x * mat.unit - 5}
                    y={r.y * mat.unit - 5}
                    width={r.w * mat.unit + 10}
                    height={r.h * mat.unit + 10}
                    rx={7}
                    fill="none"
                    stroke={mat.style.stroke}
                    strokeWidth={3}
                    strokeDasharray="3 4"
                    vectorEffect="non-scaling-stroke"
                    pointerEvents="none"
                  />
                ))}
                {bankPreview ? (
                  <g data-testid="tile-preview" pointerEvents="none">
                    <TileShape
                      piece={bankPreview.snapped.pieces.new!}
                      unit={mat.unit}
                      variable={mat.variable}
                      stroke={mat.style.stroke}
                      hatchId={hatch}
                      minFont={14 / scale}
                      faded
                    />
                  </g>
                ) : null}
                {edge ? (
                  <line
                    data-testid="snap-edge"
                    data-side={edge.side}
                    x1={edge.x1 * mat.unit}
                    y1={edge.y1 * mat.unit}
                    x2={edge.x2 * mat.unit}
                    y2={edge.y2 * mat.unit}
                    stroke={mat.style.stroke}
                    strokeWidth={6}
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                    pointerEvents="none"
                  />
                ) : null}
                {box ? (
                  <rect
                    data-testid="tile-box"
                    x={Math.min(box.start.x, box.now.x) * mat.unit}
                    y={Math.min(box.start.y, box.now.y) * mat.unit}
                    width={Math.abs(box.now.x - box.start.x) * mat.unit}
                    height={Math.abs(box.now.y - box.start.y) * mat.unit}
                    fill={mat.style.stroke}
                    fillOpacity={0.08}
                    stroke={mat.style.stroke}
                    strokeWidth={2}
                    strokeDasharray="5 4"
                    vectorEffect="non-scaling-stroke"
                    pointerEvents="none"
                  />
                ) : null}
              </svg>
              <div role="group" aria-label="Tiles on the mat" data-testid="tile-buttons">
                {pieceList(shown).map((p) => {
                  const r = pieceRect(p);
                  const n = nameOf(p.kind, p.sign, 1, variable);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      data-tile-button={p.id}
                      data-dwell=""
                      aria-label={`${n}, ${Math.floor(r.x / 2) + 1} across, ${Math.floor(r.y / 2) + 1} down. Press to pick up`}
                      aria-pressed={selectedSet.has(p.id)}
                      className="absolute touch-none rounded-sm focus-visible:outline-[3px] focus-visible:outline-offset-4"
                      style={{ left: r.x * unitPx, top: r.y * unitPx, width: r.w * unitPx, height: r.h * unitPx }}
                      onPointerDown={onMatPointerDown}
                      onFocus={(e) => {
                        // Reaching a tile by key picks it (for R, F and Delete); a press picks it in its own way.
                        if (e.currentTarget.matches(":focus-visible") && !selectedSet.has(p.id))
                          setSelected(new Set([p.id]));
                      }}
                      onClick={(e) => {
                        // A key, a switch or dwell "clicks" a tile to pick it up; a press is a select or a drag.
                        if (e.detail === 0) pickUp(p.id);
                      }}
                      onKeyDown={(e) =>
                        arrow(
                          e,
                          { x: r.x + r.w / 2, y: r.y + r.h / 2 },
                          pieceList(mat.pieces).map((o) => {
                            const q = pieceRect(o);
                            return { id: o.id, x: q.x + q.w / 2, y: q.y + q.h / 2 };
                          }),
                          (id) => document.querySelector<HTMLElement>(`[data-tile-button="${id}"]`)?.focus(),
                        )
                      }
                    />
                  );
                })}
              </div>
              {carry ? (
                <div role="group" aria-label="Places to put the tiles" data-testid="tile-spots">
                  {carry.spots.map((spot, i) => {
                    const placed = Object.values(applySpot(carried, spot)).map(pieceRect);
                    const x0 = Math.min(...placed.map((r) => r.x));
                    const y0 = Math.min(...placed.map((r) => r.y));
                    const w = Math.max(...placed.map((r) => r.x + r.w)) - x0;
                    const h = Math.max(...placed.map((r) => r.y + r.h)) - y0;
                    const here = { x: x0 + w / 2, y: y0 + h / 2 };
                    const inFocus = i === carry.index;
                    return (
                      <button
                        key={i}
                        type="button"
                        data-testid="tile-spot"
                        data-spot-index={i}
                        data-current={inFocus ? "" : undefined}
                        aria-label={`Put here: ${describeSpot(mat, carried, spot)}`}
                        className={`absolute rounded-sm border-dashed bg-transparent focus-visible:outline-[3px] focus-visible:outline-offset-2 ${inFocus ? "border-4" : "border-2"}`}
                        style={{
                          left: x0 * unitPx,
                          top: y0 * unitPx,
                          width: w * unitPx,
                          height: h * unitPx,
                          borderColor: mat.style.stroke,
                        }}
                        onFocus={() => {
                          setCarry((c) => (c ? { ...c, index: i } : c));
                          if (skipSpotSay.current) skipSpotSay.current = false;
                          else announce(describeSpot(mat, carried, spot));
                        }}
                        onPointerEnter={() => setCarry((c) => (c ? { ...c, index: i } : c))}
                        onClick={() => putDown(i)}
                        onKeyDown={(e) =>
                          arrow(
                            e,
                            here,
                            carry.spots.map((o, j) => {
                              const rs = Object.values(applySpot(carried, o)).map(pieceRect);
                              const ox = Math.min(...rs.map((r) => r.x));
                              const oy = Math.min(...rs.map((r) => r.y));
                              return {
                                id: String(j),
                                x: ox + (Math.max(...rs.map((r) => r.x + r.w)) - ox) / 2,
                                y: oy + (Math.max(...rs.map((r) => r.y + r.h)) - oy) / 2,
                              };
                            }),
                            (id) =>
                              document
                                .querySelector<HTMLElement>(`[data-testid="tile-spot"][data-spot-index="${id}"]`)
                                ?.focus(),
                          )
                        }
                      />
                    );
                  })}
                </div>
              ) : null}
              {draggingTiles ? (
                <div
                  ref={trashRef}
                  data-testid="tile-trash"
                  className={`pointer-events-none absolute end-2 bottom-2 flex min-h-(--mc-size-target) items-center gap-2 rounded-[14px] border-2 border-dashed px-3 text-(length:--mc-text-base) font-bold ${
                    drag.removing ? "border-fg bg-fg text-bg" : "border-fg bg-white text-fg"
                  }`}
                >
                  <Trash2 size={20} aria-hidden="true" />
                  Take away
                </div>
              ) : null}
            </div>
            <div
              ref={trayRef}
              role="group"
              aria-label="Tile tray"
              data-testid="tile-tray"
              className="mt-2 flex flex-wrap items-center justify-center gap-2 rounded-[14px] border border-line bg-bg p-2 text-fg shadow-(--mc-shadow)"
            >
              {BANK.map((tile) => {
                const label = `${tile.sign === "negative" ? "−" : "+"}${tile.kind === "xx" ? `${variable}²` : tile.kind === "x" ? variable : "1"}`;
                // The name holds the visible "x²", so a voice user who says what they see is understood.
                const said = nameOf(tile.kind, tile.sign, 1, variable)
                  .replace(/ tile$/, "")
                  .replace(" squared", "²");
                const dims = tileDims(tile.kind, false);
                return (
                  <Tooltip key={`${tile.kind}-${tile.sign}`} label="Drag onto the mat, or tap to add">
                    <button
                      type="button"
                      data-testid={`bank-${tile.kind}-${tile.sign}`}
                      aria-label={`Add a tile: ${said}`}
                      className="flex min-h-(--mc-size-target) touch-none select-none items-center gap-2 rounded-md border border-line bg-bg px-2 text-(length:--mc-text-base) font-bold hover:bg-selected focus-visible:outline-2 focus-visible:outline-offset-2"
                      onPointerDown={onTrayDown(tile)}
                      onClick={(e) => {
                        // A press is handled on pointer down and up; this is a key, a switch or dwell "clicking" it.
                        if (e.detail === 0) run(addTiles(mat, tile.kind, tile.sign, 1), "Add tiles");
                      }}
                    >
                      <svg width={dims.w * TRAY_UNIT + 4} height={dims.h * TRAY_UNIT + 4} aria-hidden="true">
                        <g transform="translate(2 2)">
                          <TileShape
                            piece={{ ...tile, x: 0, y: 0, turned: false }}
                            unit={TRAY_UNIT}
                            variable={mat.variable}
                            stroke={mat.style.stroke}
                            hatchId={hatch}
                            at={{ x: 0, y: 0 }}
                            bare
                          />
                        </g>
                      </svg>
                      <span>{label}</span>
                    </button>
                  </Tooltip>
                );
              })}
            </div>
          </div>
        </div>
        {bankMoving && !bankOverMat ? (
          <svg
            data-testid="tile-ghost"
            aria-hidden="true"
            className="pointer-events-none fixed z-(--mc-z-bar)"
            width={tileDims(bankMoving.tile.kind).w * unitPx + 4}
            height={tileDims(bankMoving.tile.kind).h * unitPx + 4}
            style={{
              left: bankMoving.pointer.x - (tileDims(bankMoving.tile.kind).w * unitPx) / 2,
              top: bankMoving.pointer.y - (tileDims(bankMoving.tile.kind).h * unitPx) / 2,
              color: "#1e1e1e",
            }}
          >
            <defs>
              <TileHatch id={`${hatch}-ghost`} stroke={mat.style.stroke} />
            </defs>
            <g transform="translate(2 2)">
              <TileShape
                piece={{ ...bankMoving.tile, x: 0, y: 0, turned: false }}
                unit={unitPx}
                variable={mat.variable}
                stroke={mat.style.stroke}
                hatchId={`${hatch}-ghost`}
                at={{ x: 0, y: 0 }}
                minFont={14}
                faded
              />
            </g>
          </svg>
        ) : null}
        {removeAt.map((r) => (
          <Button
            key={r.pair.join("|")}
            iconOnly
            icon={<X size={20} />}
            aria-label="Remove this zero pair"
            tooltip="Remove this zero pair"
            data-testid="zero-pair-remove"
            data-floating-bar=""
            className="fixed z-(--mc-z-bar) border border-line bg-bg shadow-(--mc-shadow)"
            style={{ left: r.left, top: r.top }}
            onClick={() => removePair(r.pair)}
          />
        ))}
        {barAt ? (
          <div
            role="toolbar"
            aria-label="Tile actions"
            data-testid="tile-bar"
            data-floating-bar=""
            className="fixed z-(--mc-z-bar) flex items-center justify-center gap-2 rounded-[14px] border border-line bg-bg p-1.5 shadow-(--mc-shadow)"
            style={{ left: barAt.left, top: barAt.top, width: barAt.width }}
          >
            <Button icon={<FlipHorizontal2 size={20} />} onClick={doFlip} data-testid="tile-flip" shortcut="F">
              Flip
            </Button>
            {anyX ? (
              <Button icon={<RotateCw size={20} />} onClick={doTurn} data-testid="tile-rotate" shortcut="R">
                Rotate
              </Button>
            ) : null}
            <Button icon={<Trash2 size={20} />} onClick={doDelete} data-testid="tile-delete" shortcut="Delete">
              Delete
            </Button>
          </div>
        ) : null}
        <div className={`relative z-[1] flex justify-center px-3 ${phone ? "pb-[4.5rem]" : "pb-3"}`}>
          <div role="group" aria-label="Tile tools" data-testid="tile-dock" className="flex items-center gap-2">
            <Button
              icon={<CircleSlash2 size={20} aria-hidden="true" />}
              disabled={!pairs.length}
              onClick={removePairs}
              tooltip={
                pairs.length
                  ? "Take away every positive and negative pair that touches"
                  : "No zero pairs are touching: put a positive and a negative tile of one kind side by side"
              }
              data-testid="remove-zero-pairs"
              className="border border-line bg-bg shadow-(--mc-shadow)"
            >
              Remove zero pairs
            </Button>
            {(["plain", "equation", "area"] as const).map((layout) => (
              <Button
                key={layout}
                aria-pressed={mat.matLayout === layout}
                onClick={() => setLayout(layout)}
                data-testid={`mat-${layout}`}
                tooltip={
                  layout === "plain"
                    ? "A free mat"
                    : layout === "equation"
                      ? "Two sides split by an equals line"
                      : "A frame: factors on the top and left edges, their product inside"
                }
                className={`border border-line shadow-(--mc-shadow) ${mat.matLayout === layout ? "bg-selected" : "bg-bg"}`}
              >
                {layout === "plain" ? "Plain mat" : layout === "equation" ? "Equation mat" : "Area frame"}
              </Button>
            ))}
          </div>
        </div>
        <ModeCorners
          zoom={{
            canvasReady: true,
            percent: scale,
            onZoomIn: () => setZoom((z) => Math.min(4, z * 1.25)),
            onZoomOut: () => setZoom((z) => Math.max(0.5, z / 1.25)),
            onResetZoom: () => setZoom(1),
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
    </div>
  );
}

/** Whether a key press is going into a text box (R, F and Delete are then letters, not tile moves). */
function typing(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
  );
}
