import type { Point } from "../../doc/types";

/**
 * The new board's view (docs/canvas-plan.md, section 2): a point at (x, y) in canvas units is drawn
 * at (x * s + tx, y * s + ty) pixels from the board's top left corner. Pure functions only, so the
 * zoom and pan math is tested without a browser; SvgCanvas keeps the current view and draws it.
 */
export interface Viewport {
  readonly tx: number;
  readonly ty: number;
  /** The zoom: 1 is 100%. */
  readonly s: number;
}

export interface ScreenPoint {
  readonly x: number;
  readonly y: number;
}

/** Today's limits, the same as the Excalidraw board's (10% to 3000%), until the prototype tests decide. */
export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 30;
/** How far one press of Zoom in or Zoom out goes. */
export const ZOOM_STEP = 1.25;
/** Screen pixels per arrow key press; Shift moves four times as far. */
export const PAN_STEP = 60;
/**
 * How much one pixel of Ctrl + scroll zooms: a mouse wheel's notch (100 pixels) zooms by about
 * 18%, and a trackpad pinch, which sends many small steps, follows the fingers smoothly.
 */
export const WHEEL_ZOOM_PER_PIXEL = 0.002;
/** A wheel step in lines (Firefox's mouse wheels) is this many pixels. */
export const WHEEL_LINE_PX = 16;
/** One wheel event never zooms by more than this factor, however big its delta. */
const WHEEL_ZOOM_MAX_FACTOR = 2;

export const INITIAL_VIEWPORT: Viewport = { tx: 0, ty: 0, s: 1 };

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

/** A point on the board (pixels from its top left corner) in canvas units. */
export function toScene(view: Viewport, point: ScreenPoint): Point {
  return { x: (point.x - view.tx) / view.s, y: (point.y - view.ty) / view.s };
}

/** Where a point in canvas units is drawn, in pixels from the board's top left corner. */
export function toScreen(view: Viewport, point: Point): ScreenPoint {
  return { x: point.x * view.s + view.tx, y: point.y * view.s + view.ty };
}

/**
 * Zooms to `zoom` (clamped to the limits), keeping the canvas point under `around` (board pixels)
 * where it is, then moves everything by `shift` screen pixels.
 */
export function zoomAround(
  view: Viewport,
  zoom: number,
  around: ScreenPoint,
  shift: ScreenPoint = { x: 0, y: 0 },
): Viewport {
  const s = clampZoom(zoom);
  const anchor = toScene(view, around);
  return { s, tx: around.x + shift.x - anchor.x * s, ty: around.y + shift.y - anchor.y * s };
}

/**
 * Moves the view by (dx, dy) screen pixels, as if scrolling: a positive dx shows more of what's to
 * the right, so the drawing slides left.
 */
export function panBy(view: Viewport, dx: number, dy: number): Viewport {
  return { ...view, tx: view.tx - dx, ty: view.ty - dy };
}

/** Moves the drawing with a pointer dragged by (dx, dy) screen pixels: it follows the pointer. */
export function dragBy(view: Viewport, dx: number, dy: number): Viewport {
  return { ...view, tx: view.tx + dx, ty: view.ty + dy };
}

/** The middle of a board this big, in canvas units. */
export function viewportCenter(view: Viewport, width: number, height: number): Point {
  return toScene(view, { x: width / 2, y: height / 2 });
}

export interface WheelInput {
  readonly deltaX: number;
  readonly deltaY: number;
  /** 0: pixels, 1: lines, 2: pages (WheelEvent.deltaMode). */
  readonly deltaMode: number;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly shiftKey: boolean;
}

/**
 * What a wheel event does to the view. Ctrl or ⌘ + scroll, and a trackpad pinch (which browsers
 * send as Ctrl + scroll), zoom around the pointer; scrolling pans, and Shift + scroll with a plain
 * mouse wheel pans sideways. `around` is the pointer in board pixels; `page` is the board's height,
 * for wheels that scroll by the page.
 */
export function applyWheel(view: Viewport, wheel: WheelInput, around: ScreenPoint, page: number): Viewport {
  const unit = wheel.deltaMode === 1 ? WHEEL_LINE_PX : wheel.deltaMode === 2 ? Math.max(1, page) : 1;
  let dx = wheel.deltaX * unit;
  let dy = wheel.deltaY * unit;
  if (wheel.ctrlKey || wheel.metaKey) {
    const factor = Math.min(
      WHEEL_ZOOM_MAX_FACTOR,
      Math.max(1 / WHEEL_ZOOM_MAX_FACTOR, Math.exp(-dy * WHEEL_ZOOM_PER_PIXEL)),
    );
    return zoomAround(view, view.s * factor, around);
  }
  if (wheel.shiftKey && dx === 0) [dx, dy] = [dy, 0];
  return panBy(view, dx, dy);
}

/**
 * Two fingers on the board: the canvas point that was between them when the second landed stays
 * between them, and the zoom follows how far apart they are (`scale`, from Pinch, which is 1 until
 * the fingers clearly pinch, so a two-finger pan doesn't shimmer).
 */
export function pinchView(startZoom: number, anchor: Point, middle: ScreenPoint, scale: number): Viewport {
  const s = clampZoom(startZoom * scale);
  return { s, tx: middle.x - anchor.x * s, ty: middle.y - anchor.y * s };
}

/** The `transform` attribute that draws canvas units at this view. */
export function viewTransform(view: Viewport): string {
  return `translate(${view.tx} ${view.ty}) scale(${view.s})`;
}

export function sameView(a: Viewport, b: Viewport): boolean {
  return a.tx === b.tx && a.ty === b.ty && a.s === b.s;
}

/** A box in canvas units (the same shape as src/doc/geometry.ts's Bounds). */
export interface CanvasBox {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
}

/** How much of the board a fitted drawing fills, leaving a margin around it. */
export const FIT_MARGIN = 0.9;

/**
 * The view that shows all of `box` in the middle of a board this big, as large as fits with a margin but
 * never past 100% (as "Fit to content" does on the Excalidraw board), within the zoom limits.
 */
export function fitView(box: CanvasBox, width: number, height: number): Viewport {
  const w = Math.max(box.maxX - box.minX, 1);
  const h = Math.max(box.maxY - box.minY, 1);
  const s = clampZoom(Math.min(1, (Math.min(width / w, height / h) || 1) * FIT_MARGIN));
  return centeredOn({ tx: 0, ty: 0, s }, box, width, height);
}

/** The view at the same zoom with the middle of `box` in the middle of a board this big. */
export function centeredOn(view: Viewport, box: CanvasBox, width: number, height: number): Viewport {
  const cx = (box.minX + box.maxX) / 2;
  const cy = (box.minY + box.maxY) / 2;
  return { s: view.s, tx: width / 2 - cx * view.s, ty: height / 2 - cy * view.s };
}

/** Whether all of `box` is on a board this big at this view. */
export function isInView(view: Viewport, box: CanvasBox, width: number, height: number): boolean {
  const a = toScreen(view, { x: box.minX, y: box.minY });
  const b = toScreen(view, { x: box.maxX, y: box.maxY });
  return a.x >= 0 && a.y >= 0 && b.x <= width && b.y <= height;
}

/** How long the board takes to zoom to an object being edited, and back (zero with Reduce motion). */
export const FOCUS_MS = 450;

export interface FocusOptions {
  /** Pixels of board kept clear on each side (32, or 40 on a phone): a number for all four, or each side. */
  readonly margin: number | { left: number; right: number; top: number; bottom: number };
  /** Extra room kept clear along the top, for the Done button and its hint. */
  readonly top?: number;
  /** The most it zooms in (a wide, short equation shouldn't be blown up to fill the room). */
  readonly maxZoom?: number;
  /** Move there without the glide: for keeping up with something that has just moved on the screen at once. */
  readonly atOnce?: boolean;
}

/**
 * The view that fills the board with `box`, as large as fits inside the margins (and below the room kept at
 * the top), within the zoom limits. Unlike `fitView` it zooms in past 100% too: a small figure is made big
 * enough to work on.
 */
export function focusView(box: CanvasBox, width: number, height: number, options: FocusOptions): Viewport {
  const m =
    typeof options.margin === "number"
      ? { left: options.margin, right: options.margin, top: options.margin, bottom: options.margin }
      : options.margin;
  const top = m.top + (options.top ?? 0);
  const w = Math.max(box.maxX - box.minX, 1);
  const h = Math.max(box.maxY - box.minY, 1);
  const roomW = Math.max(width - m.left - m.right, 1);
  const roomH = Math.max(height - top - m.bottom, 1);
  const s = clampZoom(Math.min(roomW / w, roomH / h, options.maxZoom ?? MAX_ZOOM));
  const cx = (box.minX + box.maxX) / 2;
  const cy = (box.minY + box.maxY) / 2;
  return { s, tx: m.left + roomW / 2 - cx * s, ty: top + roomH / 2 - cy * s };
}

/** The view part of the way from `from` to `to` (0 to 1), easing in and out. Zoom moves on a log scale. */
export function blendViews(from: Viewport, to: Viewport, t: number): Viewport {
  const e = t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
  const s = from.s * Math.pow(to.s / from.s, e);
  return { s, tx: from.tx + (to.tx - from.tx) * e, ty: from.ty + (to.ty - from.ty) * e };
}

/** A box in pixels: left, top, right, bottom. */
export interface PixelBox {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/**
 * The one way a feature moves the view so something shows (owner list 17 December 2026, T11): `box` is what must
 * be seen and `area` the part of the board that can be seen (the board less the bars, drawers and keyboard), both
 * in the same pixels. If the box already fits inside the area with `margin` to spare, the view is left alone.
 * Otherwise it only pans, just far enough; it zooms out only when the box is bigger than the area, and never zooms
 * in. The whole box ends up inside the area, with the margin, whenever the zoom limit allows it.
 */
export function bringIntoView(view: Viewport, box: PixelBox, area: PixelBox, margin = 16, zoom = true): Viewport {
  const availW = area.right - area.left - 2 * margin;
  const availH = area.bottom - area.top - 2 * margin;
  if (!(availW > 0 && availH > 0)) return view;
  const w = box.right - box.left;
  const h = box.bottom - box.top;
  let next = view;
  let shown: PixelBox = box;
  const wanted = Math.min(1, availW / Math.max(w, 1), availH / Math.max(h, 1));
  if (zoom && wanted < 1) {
    // Zoom out about the box's top left corner, no further than the zoom limit.
    const k = Math.max(clampZoom(view.s * wanted), MIN_ZOOM) / view.s;
    next = { s: view.s * k, tx: box.left - (box.left - view.tx) * k, ty: box.top - (box.top - view.ty) * k };
    shown = { left: box.left, top: box.top, right: box.left + w * k, bottom: box.top + h * k };
  }
  const pan = (low: number, high: number, min: number, max: number) =>
    low < min ? min - low : high > max ? Math.max(max - high, min - low) : 0; // the low edge stays in view first
  const dx = pan(shown.left, shown.right, area.left + margin, area.right - margin);
  const dy = pan(shown.top, shown.bottom, area.top + margin, area.bottom - margin);
  return dx === 0 && dy === 0 && next === view ? view : { s: next.s, tx: next.tx + dx, ty: next.ty + dy };
}
