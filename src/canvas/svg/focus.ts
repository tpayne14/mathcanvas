import { boundsOfPoints, type Bounds } from "../../doc/geometry";
import type { DocObject, ObjectId, WorkspaceDocument } from "../../doc/types";
import { arrowheadPoints, drawnStrokeWidth, localBox, freehandSize, rotatePoint, rotationCenter } from "./drawing";
import { FRAME_NAME_GAP, FRAME_NAME_SIZE } from "./objects";
import { readingOrder } from "./readingOrder";
import { useOpenStrokeGroups } from "./strokeGroupState";
import { toScreen, type ScreenPoint, type Viewport } from "./viewport";

/**
 * Keyboard focus on the new board (docs/canvas-plan.md, section 4, step 7): the focus ring around the
 * focused object, and the Tab stops in reading order.
 */

/** How far an object's drawing reaches past its box: half its outline, or half a pen stroke. */
function strokeReach(obj: DocObject): number {
  if (obj.type === "shape") return drawnStrokeWidth(obj.kind, obj.style.strokeWidth) / 2;
  if (obj.type === "freehand") return freehandSize(obj) / 2;
  return 0;
}

/** What the ring goes around, before rotation, relative to the object's position: its box, an arrow's
 * head and a frame's name (written above it) included. */
function ringBox(obj: DocObject): Bounds {
  const b = localBox(obj);
  if (obj.type === "frame") return { ...b, minY: b.minY - FRAME_NAME_SIZE - FRAME_NAME_GAP };
  if (obj.type === "shape" && obj.kind === "arrow") {
    const head = arrowheadPoints(obj.points);
    if (head) return boundsOfPoints([...obj.points, ...head]);
  }
  return b;
}

/**
 * The focus ring's corners on the board, in screen pixels: the object's box (`ringBox`) turned as the
 * object is, with its outline, then `outside` screen pixels further out on every side, so the ring keeps the same
 * gap and width on screen at every zoom (the design system's focus ring: its width, 2 px outside).
 */
export function focusRingCorners(obj: DocObject, view: Viewport, outside: number): ScreenPoint[] {
  const b = ringBox(obj);
  const pad = strokeReach(obj) + outside / view.s;
  const c = rotationCenter(obj);
  return [
    { x: b.minX - pad, y: b.minY - pad },
    { x: b.maxX + pad, y: b.minY - pad },
    { x: b.maxX + pad, y: b.maxY + pad },
    { x: b.minX - pad, y: b.maxY + pad },
  ].map((p) => {
    const r = rotatePoint(p, c, obj.rotation);
    return toScreen(view, { x: obj.position.x + r.x, y: obj.position.y + r.y });
  });
}

/** A length token like "3px" in pixels, or the fallback when it isn't set (as in jsdom). */
export function pixels(value: string, fallback: number): number {
  const n = parseFloat(value);
  return Number.isFinite(n) ? n : fallback;
}

const TABBABLE = "a[href], button, input, select, textarea, [tabindex]";

/** Whether Tab would stop on this element in the browser's own order. */
export function isTabbable(el: Element): el is HTMLElement | SVGElement {
  if (!(el instanceof HTMLElement || el instanceof SVGElement) || !el.matches(TABBABLE)) return false;
  if (el.tabIndex < 0 || (el as HTMLButtonElement).disabled || el.closest("[inert], [hidden]")) return false;
  // Not shown (display: none, or in a closed <details>). jsdom has no layout and doesn't implement it.
  return typeof el.checkVisibility === "function" ? el.checkVisibility() : true;
}

/**
 * Puts the focus on a stop at once. A math field's own `focus()` moves it only a moment later, so a Tab pressed before
 * then started again from where the last one did: held down, or from switch scanning, the key got nowhere. Its typing
 * target (inside the field) takes the focus straight away, and the field notices it as it does a click.
 * `preventScroll` keeps the page and the board still; a question box's own scrolling part still brings the control
 * into its view.
 */
export function focusStop(el: HTMLElement | SVGElement, options?: FocusOptions): void {
  const typing = el.matches("math-field") ? el.shadowRoot?.querySelector<HTMLElement>(".ML__keyboard-sink") : null;
  (typing ?? el).focus(options);
  const scroller = el.parentElement?.closest<HTMLElement>(".mc-question-scroll");
  if (scroller) scrollWithin(scroller, el);
}

/** Scrolls `scroller`, and nothing round it, just far enough to show `el` (its top, when it is the taller). */
function scrollWithin(scroller: HTMLElement, el: Element): void {
  const outer = scroller.getBoundingClientRect();
  const inner = el.getBoundingClientRect();
  // The board scales what is on it: rectangles are screen pixels, `scrollTop` the box's own.
  const scale = scroller.offsetHeight ? outer.height / scroller.offsetHeight : 1;
  const past = Math.min(inner.top - outer.top, Math.max(0, inner.bottom - outer.bottom));
  if (past) scroller.scrollTop += past / scale;
}

const objectSelector = (id: ObjectId) => `[data-object-id="${CSS.escape(id)}"]`;

/** One Tab stop on the board, and the object it belongs to. */
export interface Stop {
  readonly el: HTMLElement | SVGElement;
  readonly id: ObjectId;
}

const orders = new WeakMap<WorkspaceDocument, { opened: ReadonlySet<ObjectId>; order: ObjectId[] }>();

/** The document's reading order, worked out once per document and set of opened pen-stroke groups. */
export function cachedReadingOrder(doc: WorkspaceDocument): ObjectId[] {
  const opened = useOpenStrokeGroups.getState().open;
  let found = orders.get(doc);
  if (!found || found.opened !== opened) {
    found = { opened, order: readingOrder(doc, opened) };
    orders.set(doc, found);
  }
  return found.order;
}

/**
 * The board's Tab stops: each object in reading order, followed by what's inside it that takes the
 * focus, marked with the object's `data-object-id` too. (A graph's sliders on the board aren't: like the
 * Excalidraw board's, they're a pointer shortcut, and the keyboard uses the ones in the details panel.)
 */
export function boardStops(board: Element, doc: WorkspaceDocument): Stop[] {
  const stops: Stop[] = [];
  for (const id of cachedReadingOrder(doc)) {
    const parts = [...board.querySelectorAll(objectSelector(id))];
    const own = parts.find((el) => el.hasAttribute("tabindex") && el.matches(".mc-objects > *"));
    if (!own || !isTabbable(own)) continue;
    stops.push({ el: own, id });
    for (const part of parts) {
      for (const inner of part.querySelectorAll(TABBABLE)) if (isTabbable(inner)) stops.push({ el: inner, id });
    }
  }
  return stops;
}

/**
 * The last thing Tab reaches before the board (`after` false) or the first after it (`after` true),
 * outside the board, in the page's own order. `round`: either side will do, for when there's nothing
 * on that one and the focus goes on from the page's other end.
 */
export function besideBoard(board: Element, after: boolean, round = false): HTMLElement | SVGElement | undefined {
  const side = after ? Node.DOCUMENT_POSITION_FOLLOWING : Node.DOCUMENT_POSITION_PRECEDING;
  const all = [...document.querySelectorAll(TABBABLE)].filter(
    (el): el is HTMLElement | SVGElement =>
      !board.contains(el) && (round || Boolean(board.compareDocumentPosition(el) & side)) && isTabbable(el),
  );
  return after ? all[0] : all[all.length - 1];
}
