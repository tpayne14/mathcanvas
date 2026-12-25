import { STICKER_MAX_SIZE, STICKER_MIN_SIZE } from "../../doc/stickers";
import type { ObjectChange } from "../../doc/actions";
import {
  GLOSSARY_CARD_MAX_WIDTH,
  GLOSSARY_CARD_MIN_FONT_SIZE,
  GLOSSARY_CARD_MIN_WIDTH,
  isLineKind,
  NOTE_MIN_SIZE,
  type DocObject,
  type Point,
  type Shape,
  QUESTION_MIN_SIZE,
} from "../../doc/types";
import { tilesNeed } from "../../doc/tilePieces";
import { equationSize, localBox, rotatePoint, rotationCenter } from "./drawing";
import { toScreen, type ScreenPoint, type Viewport } from "./viewport";

/**
 * Resizing and rotating on the new board (docs/canvas-plan.md, section 3, step 10): the pure parts. A
 * selected object has a handle at each corner of its box (turned with it) and one above it to turn it,
 * however small it is on screen (the owner's request, 30 November 2026: zoom in to reach them). Every
 * handle is at least the Button size's target.
 */

/** Corners in order round the box: top left, top right, bottom right, bottom left. */
export type Corner = 0 | 1 | 2 | 3;

/** The gap the design system keeps between targets, in screen pixels. */
export const HANDLE_GAP = 8;
/** Steps rotation snaps to, unless Alt is held. */
export const ROTATION_SNAP = 15;
/** The smallest a box can be resized to, in canvas units. */
export const MIN_SIZE = 4;
/** The narrowest a text box's wrap width can be, in canvas units. */
export const MIN_TEXT_WIDTH = 20;

/** A side of an object's box: top, right, bottom, left. */
export type Side = "n" | "e" | "s" | "w";

export interface HandleLayout {
  /** The four corner handles' middles (none for a line or arrow, which has `points`). */
  corners: ScreenPoint[];
  /** A line's or arrow's handles: one on each of its points, to drag that point (the owner's request). */
  points: ScreenPoint[];
  /**
   * Handles in the middle of its sides, to resize it one way (the owner's request, 30 November 2026): left
   * and right on text (its wrap width), all four on boxes, pictures, graphs, tables and frames; only on a
   * side long enough on screen for them to sit clear of the corner handles.
   */
  sides: { side: Side; at: ScreenPoint }[];
  /** The rotation handle above the object, or null for a frame (frames don't turn). */
  rotate: ScreenPoint | null;
}

/** The object's box corners on screen, turned with it. */
export function screenCorners(obj: DocObject, view: Viewport): ScreenPoint[] {
  const b = localBox(obj);
  const c = rotationCenter(obj);
  return [
    { x: b.minX, y: b.minY },
    { x: b.maxX, y: b.minY },
    { x: b.maxX, y: b.maxY },
    { x: b.minX, y: b.maxY },
  ].map((p) => {
    const r = rotatePoint(p, c, obj.rotation);
    return toScreen(view, { x: obj.position.x + r.x, y: obj.position.y + r.y });
  });
}

/**
 * Where a selected object's handles go on screen, for handles `target` pixels across: on its corners,
 * and the rotation handle a gap above its top edge's middle, turned with it.
 */
export function handleLayout(obj: DocObject, view: Viewport, target: number): HandleLayout {
  const [tl, tr, br, bl] = screenCorners(obj, view) as [ScreenPoint, ScreenPoint, ScreenPoint, ScreenPoint];
  // "Up" and "down" on the object, turned with it.
  const a = (obj.rotation * Math.PI) / 180;
  const up = { x: Math.sin(a), y: -Math.cos(a) };
  const topMiddle = { x: (tl.x + tr.x) / 2, y: (tl.y + tr.y) / 2 };
  // The rotation handle is close to the top edge (the owner, 17 December 2026, T15: its distance was too far, 52 px
  // clear of the edge, now 30). The side handle in the middle of that edge reaches target / 2 above it, so the
  // rotation handle's middle is a target and a gap above the edge: 8 px clear of that handle, and of the corners.
  const reach = target + HANDLE_GAP;
  const mid = (p: ScreenPoint, q: ScreenPoint) => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
  const roomy = (p: ScreenPoint, q: ScreenPoint) => Math.hypot(q.x - p.x, q.y - p.y) >= 2 * target + 2 * HANDLE_GAP;
  const which = sidesOf(obj);
  const sides: HandleLayout["sides"] = [];
  if (which.includes("n") && roomy(tl, tr)) sides.push({ side: "n", at: mid(tl, tr) });
  if (which.includes("e") && roomy(tr, br)) sides.push({ side: "e", at: mid(tr, br) });
  if (which.includes("s") && roomy(bl, br)) sides.push({ side: "s", at: mid(bl, br) });
  if (which.includes("w") && roomy(tl, bl)) sides.push({ side: "w", at: mid(tl, bl) });
  if (obj.type === "gridMath") {
    // A block is as big as its rows make it and sits on the box grid: it is moved, never stretched or turned.
    return { corners: [], points: [], sides: [], rotate: null };
  }
  if (obj.type === "shape" && isLineKind(obj.kind)) {
    // A line or arrow is resized by its points, as in Excalidraw, not by a box round it; nor turned.
    return {
      corners: [],
      points: obj.points.map((p) => toScreen(view, pointOnBoard(obj, p))),
      sides: [],
      rotate: null,
    };
  }
  return {
    corners: [tl, tr, br, bl],
    points: [],
    sides,
    rotate:
      obj.type === "frame" || obj.type === "question" || obj.type === "sticker"
        ? null
        : { x: topMiddle.x + up.x * reach, y: topMiddle.y + up.y * reach },
  };
}

/**
 * A line or arrow with point `index` dragged to `to` (canvas units): its other points stay where they are on
 * the board, and it's measured from its first point again, as lines are.
 */
export function movePoint(
  obj: Shape,
  index: number,
  to: Point,
): Pick<Shape, "position" | "points" | "size" | "rotation"> {
  // A turned line's points are where they're drawn; it's then not turned any more.
  const absolute = obj.points.map((p, i) => (i === index ? to : pointOnBoard(obj, p)));
  const first = absolute[0]!;
  const points = absolute.map((p) => ({ x: tidy(p.x - first.x), y: tidy(p.y - first.y) }));
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return {
    position: tidyPoint(first),
    points,
    rotation: 0,
    size: { width: tidy(Math.max(...xs) - Math.min(...xs)), height: tidy(Math.max(...ys) - Math.min(...ys)) },
  };
}

/** Where a point of the object (its own units) is drawn on the board, turned with it. */
export function pointOnBoard(obj: DocObject, p: Point): Point {
  const r = rotatePoint(p, rotationCenter(obj), obj.rotation);
  return { x: obj.position.x + r.x, y: obj.position.y + r.y };
}

/** Which sides of an object can be dragged to resize it one way. */
export function sidesOf(obj: DocObject): readonly Side[] {
  switch (obj.type) {
    case "text":
      return ["e", "w"];
    case "shape":
      return isLineKind(obj.kind) ? [] : ["n", "e", "s", "w"];
    case "image":
    case "graph":
    case "table":
    case "frame":
    case "note":
    case "question":
      return ["n", "e", "s", "w"];
    case "glossaryCard":
      // Its height follows its content, so only its width is dragged.
      return ["e", "w"];
    default:
      return [];
  }
}

/** Where the middle of a side of the object's box is on the board. */
export function sidePoint(obj: DocObject, side: Side): Point {
  const b = localBox(obj);
  const local = {
    x: side === "e" ? b.maxX : side === "w" ? b.minX : (b.minX + b.maxX) / 2,
    y: side === "s" ? b.maxY : side === "n" ? b.minY : (b.minY + b.maxY) / 2,
  };
  const r = rotatePoint(local, rotationCenter(obj), obj.rotation);
  return { x: obj.position.x + r.x, y: obj.position.y + r.y };
}

/** Resizing one way by dragging side `side` to `pointer` (canvas units): the opposite side stays put. */
export function resizeSide(obj: DocObject, side: Side, pointer: Point): Resize {
  const b = localBox(obj);
  const at = toLocal(obj, pointer);
  const ow = b.maxX - b.minX;
  const oh = b.maxY - b.minY;
  let sx = 1;
  let sy = 1;
  if (side === "e" && ow) sx = Math.max(MIN_SIZE, at.x - b.minX) / ow;
  if (side === "w" && ow) sx = Math.max(MIN_SIZE, b.maxX - at.x) / ow;
  if (side === "s" && oh) sy = Math.max(MIN_SIZE, at.y - b.minY) / oh;
  if (side === "n" && oh) sy = Math.max(MIN_SIZE, b.maxY - at.y) / oh;
  const w = ow * sx;
  const h = oh * sy;
  const left = side === "w" ? b.maxX - w : b.minX;
  const top = side === "n" ? b.maxY - h : b.minY;
  const turned = rotatePoint({ x: left + w / 2, y: top + h / 2 }, rotationCenter(obj), obj.rotation);
  const middle = { x: obj.position.x + turned.x, y: obj.position.y + turned.y };
  const center = { x: (b.minX * sx + b.maxX * sx) / 2, y: (b.minY * sy + b.maxY * sy) / 2 };
  return { sx, sy, position: { x: middle.x - center.x, y: middle.y - center.y }, center, middle, side };
}

/** A point on the board in the object's own (unturned) units, relative to its position. */
function toLocal(obj: DocObject, p: Point): Point {
  return rotatePoint({ x: p.x - obj.position.x, y: p.y - obj.position.y }, rotationCenter(obj), -obj.rotation);
}

/** What a resize drag gives: how much the drawing is stretched, and where it then sits and turns. */
export interface Resize {
  sx: number;
  sy: number;
  /** The new position, and the middle it turns about (relative to that position). */
  position: Point;
  center: Point;
  /** The dragged box's middle on the board, which stays put however the object turns. */
  middle: Point;
  /** Dragged by a side, not a corner: one way only (text: its wrap width). */
  side?: Side;
  /** Dragged by a corner: where the opposite corner is on the board, which stays put, and which it is. */
  fixed?: Point;
  fixedCorner?: Corner;
}

/** Where corner `corner` of the object's box is on the board. */
export function cornerPoint(obj: DocObject, corner: Corner): Point {
  const b = localBox(obj);
  const local = { x: corner === 1 || corner === 2 ? b.maxX : b.minX, y: corner >= 2 ? b.maxY : b.minY };
  const r = rotatePoint(local, rotationCenter(obj), obj.rotation);
  return { x: obj.position.x + r.x, y: obj.position.y + r.y };
}

/**
 * Whether a resize keeps the object's proportions without Shift: text and equations (their font grows,
 * as in Excalidraw) and geometry (its units stay square, the owner's request of 30 November 2026).
 */
export const keepsProportions = (obj: DocObject) =>
  obj.type === "text" ||
  obj.type === "glossaryCard" ||
  obj.type === "equation" ||
  obj.type === "system" ||
  obj.type === "geometry" ||
  obj.type === "xbox" ||
  obj.type === "calculator" ||
  obj.type === "sticker";

/**
 * Resizing by dragging corner `corner` to `pointer` (canvas units): the opposite corner stays where it
 * is on the board, and the dragged one follows the pointer. `keepShape` (Shift, or an object that always
 * keeps its proportions) stretches both ways by the larger amount. Dragged past the opposite corner, the
 * box stays at its smallest. A side with no length (a flat line) keeps none.
 */
export function resizeBy(obj: DocObject, corner: Corner, pointer: Point, keepShape: boolean): Resize {
  const b = localBox(obj);
  const xs = [b.minX, b.maxX, b.maxX, b.minX];
  const ys = [b.minY, b.minY, b.maxY, b.maxY];
  const opposite = ((corner + 2) % 4) as Corner;
  const anchor = { x: xs[opposite]!, y: ys[opposite]! };
  const at = toLocal(obj, pointer);
  const ow = b.maxX - b.minX;
  const oh = b.maxY - b.minY;
  // How far the pointer is from the fixed corner, toward the dragged one.
  const dirX = Math.sign(xs[corner]! - anchor.x) || 1;
  const dirY = Math.sign(ys[corner]! - anchor.y) || 1;
  let sx = ow ? Math.max(MIN_SIZE, (at.x - anchor.x) * dirX) / ow : 1;
  let sy = oh ? Math.max(MIN_SIZE, (at.y - anchor.y) * dirY) / oh : 1;
  if (keepShape && ow && oh) sx = sy = Math.max(sx, sy);
  const w = ow * sx;
  const h = oh * sy;
  // The new box, from the fixed corner toward the corner being dragged, in the old box's units.
  const left = dirX > 0 ? anchor.x : anchor.x - w;
  const top = dirY > 0 ? anchor.y : anchor.y - h;
  const middleLocal = { x: left + w / 2, y: top + h / 2 };
  const turned = rotatePoint(middleLocal, rotationCenter(obj), obj.rotation);
  const middle = { x: obj.position.x + turned.x, y: obj.position.y + turned.y };
  // The drawing is scaled about its own (0, 0), as scalePoints scales a line's points.
  const center = { x: (b.minX * sx + b.maxX * sx) / 2, y: (b.minY * sy + b.maxY * sy) / 2 };
  const fixed = pointOnBoard(obj, anchor);
  return {
    sx,
    sy,
    position: { x: middle.x - center.x, y: middle.y - center.y },
    center,
    middle,
    fixed,
    fixedCorner: opposite,
  };
}

const tidy = (n: number) => Math.round(n * 100) / 100;
const tidyPoint = (p: Point) => ({ x: tidy(p.x), y: tidy(p.y) });

/**
 * The change a finished resize makes, each type its own way: boxes take the new size; lines, arrows and
 * pen strokes scale their points; text and equations scale their font by the smaller stretch (keeping
 * their proportions), centered where the box was dragged to.
 */
export function resizeChange(obj: DocObject, r: Resize): ObjectChange | null {
  const update = (patch: Record<string, unknown>): ObjectChange => ({ kind: "update", id: obj.id, patch });
  if (obj.type === "text" && r.side) {
    // Its sides set the width its lines wrap at, as in Excalidraw; its writing stays the size it is.
    const b = localBox(obj);
    const width = Math.max(MIN_TEXT_WIDTH, tidy((b.maxX - b.minX) * r.sx));
    const shift = r.side === "w" ? (b.maxX - b.minX) * r.sx - width : 0;
    return update({ width, position: tidyPoint({ x: r.position.x + shift, y: obj.position.y }) });
  }
  if (obj.type === "glossaryCard") {
    const width = Math.min(GLOSSARY_CARD_MAX_WIDTH, Math.max(GLOSSARY_CARD_MIN_WIDTH, tidy(obj.width * r.sx)));
    if (r.side) {
      // A side sets the width the lines wrap at; its writing stays the size it is.
      const shift = r.side === "w" ? obj.width * r.sx - width : 0;
      return update({ width, position: tidyPoint({ x: r.position.x + shift, y: obj.position.y }) });
    }
    // A corner scales the whole card, the writing with it (never under the least size).
    const scale = Math.max(Math.min(r.sx, r.sy), GLOSSARY_CARD_MIN_FONT_SIZE / obj.fontSize);
    const fontSize = tidy(obj.fontSize * scale);
    const scaledWidth = Math.min(GLOSSARY_CARD_MAX_WIDTH, Math.max(GLOSSARY_CARD_MIN_WIDTH, tidy(obj.width * scale)));
    if (fontSize === obj.fontSize && scaledWidth === obj.width) return null;
    return update({ fontSize, width: scaledWidth, position: tidyPoint(r.position) });
  }
  switch (obj.type) {
    case "text":
    case "system":
    case "equation": {
      // Any size, not only whole ones, so the text grows smoothly with the pointer, as in Excalidraw. One
      // scale, kept above what the font and the wrap width can go down to, so the writing and its box
      // shrink together and stop together.
      const wrap = obj.type === "text" ? obj.width : undefined;
      const scale = Math.max(Math.min(r.sx, r.sy), 8 / obj.fontSize, wrap ? MIN_TEXT_WIDTH / wrap : 0);
      const fontSize = tidy(obj.fontSize * scale);
      if (fontSize === obj.fontSize) return null;
      // A text box's width grows with its writing, so it wraps the same.
      const width = wrap ? tidy(wrap * (fontSize / obj.fontSize)) : undefined;
      const scaled = { ...obj, fontSize, ...(width ? { width } : {}) };
      const b = localBox(scaled);
      const size =
        obj.type === "equation" || obj.type === "system"
          ? equationSize(scaled as typeof obj)
          : { width: b.maxX - b.minX, height: b.maxY - b.minY };
      let position = { x: r.middle.x - size.width / 2, y: r.middle.y - size.height / 2 };
      if (r.fixed && r.fixedCorner !== undefined) {
        // The corner opposite the one dragged stays where it is on the board, whatever the size ends up.
        const f = r.fixedCorner;
        const local = { x: f === 1 || f === 2 ? size.width : 0, y: f >= 2 ? size.height : 0 };
        const turned = rotatePoint(local, { x: size.width / 2, y: size.height / 2 }, obj.rotation);
        position = { x: r.fixed.x - turned.x, y: r.fixed.y - turned.y };
      }
      return update({ fontSize, ...(width ? { width } : {}), position: tidyPoint(position) });
    }
    case "note": {
      // Its size is its least: the box it is drawn in (taller when its writing needs it) takes the stretch.
      const b = localBox(obj);
      const size = {
        width: Math.max(NOTE_MIN_SIZE, tidy((b.maxX - b.minX) * r.sx)),
        height: Math.max(NOTE_MIN_SIZE, tidy((b.maxY - b.minY) * r.sy)),
      };
      return update({ size, position: tidyPoint(r.position) });
    }
    case "freehand":
    case "shape": {
      if (obj.type === "shape" && !isLineKind(obj.kind)) {
        return update({ size: sized(obj.size, r), position: tidyPoint(r.position) });
      }
      const points = obj.points.map((p) => ({ x: tidy(p.x * r.sx), y: tidy(p.y * r.sy) }));
      return update({ size: sized(obj.size, r), points, position: tidyPoint(r.position) });
    }
    case "geometry": {
      // Its shapes grow and shrink with its box, kept square (its units stay square, so angles stay true),
      // about the same middle; otherwise they'd stay the same size and be cut off (the owner's report).
      const scale = Math.min(r.sx, r.sy);
      return update({
        size: sized(obj.size, r),
        position: tidyPoint(r.position),
        unit: Math.max(1, tidy(obj.unit * scale)),
      });
    }
    case "xbox": {
      const unit = Math.max(24, tidy(obj.unit * Math.min(r.sx, r.sy)));
      return update({ unit, position: tidyPoint(r.position) });
    }
    case "calculator": {
      const unit = Math.max(16, tidy(obj.unit * Math.min(r.sx, r.sy)));
      return update({ unit, position: tidyPoint(r.position) });
    }
    case "tiles": {
      // A mat is a work area: resizing makes the area bigger or smaller (never so small it hides a tile), and the
      // tiles keep their size and their places. Tiles are drawn at their own size, so nothing is stretched.
      const needed = tilesNeed(obj);
      const next = sized(obj.size, r);
      return update({
        size: { width: Math.max(next.width, needed.width), height: Math.max(next.height, needed.height) },
        position: tidyPoint(r.position),
      });
    }
    case "table":
      // Its writing grows and shrinks with its cells, by the smaller stretch so it still fits.
      return update({
        size: sized(obj.size, r),
        position: tidyPoint(r.position),
        fontSize: Math.max(8, tidy(obj.fontSize * Math.min(r.sx, r.sy))),
      });
    case "gridMath":
      return update({});
    case "sticker": {
      const next = sized(obj.size, r);
      return update({
        size: {
          width: Math.min(STICKER_MAX_SIZE.width, Math.max(STICKER_MIN_SIZE.width, next.width)),
          height: Math.min(STICKER_MAX_SIZE.height, Math.max(STICKER_MIN_SIZE.height, next.height)),
        },
        position: tidyPoint(r.position),
      });
    }
    case "question": {
      const next = sized(obj.size, r);
      return update({
        size: {
          width: Math.max(QUESTION_MIN_SIZE.width, next.width),
          height: Math.max(QUESTION_MIN_SIZE.height, next.height),
        },
        position: tidyPoint(r.position),
      });
    }
    default:
      return update({ size: sized(obj.size, r), position: tidyPoint(r.position) });
  }
}

const sized = (size: { width: number; height: number }, r: Resize) => ({
  width: tidy(size.width * r.sx),
  height: tidy(size.height * r.sy),
});

/**
 * The rotation a drag of the rotation handle to `pointer` gives: the handle points from the object's
 * middle to the pointer, snapped to 15° steps unless `free` (Alt), in 0 to 360.
 */
export function rotationTo(obj: DocObject, pointer: Point, free: boolean): number {
  const c = rotationCenter(obj);
  const middle = { x: obj.position.x + c.x, y: obj.position.y + c.y };
  const degrees = (Math.atan2(pointer.y - middle.y, pointer.x - middle.x) * 180) / Math.PI + 90;
  const snapped = free ? Math.round(degrees * 10) / 10 : Math.round(degrees / ROTATION_SNAP) * ROTATION_SNAP;
  return ((snapped % 360) + 360) % 360;
}
