import { useEffect, useRef, type RefObject } from "react";
import type { Viewport } from "../../doc/types";
import { fingerDistance, Pinch } from "../pinch";
import { moveView, tidyView, wheelScale, type ScreenBox, type ScreenPoint } from "./graphGestures";

/** How long the wheel has to rest before a zoom by wheel is saved. */
const WHEEL_REST_MS = 300;

export interface ViewGestures {
  /** Where the view is drawn on screen, in client pixels. */
  area(): ScreenBox | null;
  /** The view on screen now. */
  shown(): Viewport;
  /** Puts a view on screen while a drag, pinch or scroll is under way. */
  show(view: Viewport): void;
  /** The gesture finished here (already tidied): save it, if it moved. */
  done(view: Viewport): void;
  /** Only left and right: the y range never changes (a number line). */
  sideways?: boolean;
}

/**
 * While `interactive`: drag (a mouse or one finger) to move the view, pinch or
 * scroll to zoom, on `element`. A pinch only zooms once the fingers clearly move
 * apart or together (see Pinch), so moving the view with two fingers doesn't
 * flicker in and out. Presses something else keeps (like a graph's points) never get here.
 */
export function useViewGestures(element: RefObject<HTMLElement | null>, interactive: boolean, gestures: ViewGestures) {
  const latest = useRef(gestures);
  useEffect(() => {
    latest.current = gestures;
  });

  useEffect(() => {
    const el = element.current;
    if (!interactive || !el) return;
    const pointers = new Map<number, ScreenPoint>();
    let gesture: { start: Viewport; from: ScreenPoint; pinch: Pinch | null } | null = null;
    let frame = 0;
    let wheelTimer = 0;

    const show = (start: Viewport, view: Viewport) =>
      latest.current.show(latest.current.sideways ? { ...view, yMin: start.yMin, yMax: start.yMax } : view);
    const save = () => {
      window.clearTimeout(wheelTimer);
      wheelTimer = 0;
      latest.current.done(tidyView(latest.current.shown()));
    };
    const between = (points: ScreenPoint[]): ScreenPoint =>
      points.length >= 2 ? { x: (points[0]!.x + points[1]!.x) / 2, y: (points[0]!.y + points[1]!.y) / 2 } : points[0]!;
    // Starts again from what's shown whenever a finger lands or lifts.
    const begin = () => {
      const points = [...pointers.values()];
      gesture = points.length
        ? {
            start: latest.current.shown(),
            from: between(points),
            pinch: points.length >= 2 ? new Pinch(fingerDistance(points[0]!, points[1]!)) : null,
          }
        : null;
    };
    const apply = () => {
      frame = 0;
      const box = latest.current.area();
      if (!gesture || !box) return;
      const points = [...pointers.values()];
      const scale =
        gesture.pinch && points.length >= 2 ? gesture.pinch.scale(fingerDistance(points[0]!, points[1]!)) : 1;
      show(gesture.start, moveView(gesture.start, box, gesture.from, between(points), scale));
    };

    const down = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      e.preventDefault();
      if (wheelTimer) save();
      if (frame) {
        cancelAnimationFrame(frame);
        apply();
      }
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      begin();
    };
    const move = (e: PointerEvent) => {
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      // Every move counts toward the pinch threshold, even ones that land in the same frame.
      const points = [...pointers.values()];
      if (gesture?.pinch && points.length >= 2) gesture.pinch.scale(fingerDistance(points[0]!, points[1]!));
      if (!frame) frame = requestAnimationFrame(apply);
    };
    const up = (e: PointerEvent) => {
      if (!pointers.has(e.pointerId)) return;
      if (frame) {
        cancelAnimationFrame(frame);
        apply();
      }
      pointers.delete(e.pointerId);
      begin();
      if (!pointers.size) save();
    };
    const wheel = (e: WheelEvent) => {
      const box = latest.current.area();
      if (!box) return;
      e.preventDefault();
      e.stopPropagation();
      if (pointers.size) return;
      const at = { x: e.clientX, y: e.clientY };
      const now = latest.current.shown();
      show(now, moveView(now, box, at, at, wheelScale(e.deltaY, e.deltaMode, e.ctrlKey, box.height)));
      window.clearTimeout(wheelTimer);
      wheelTimer = window.setTimeout(save, WHEEL_REST_MS);
    };

    el.addEventListener("pointerdown", down);
    // Captured on the way down: JSXGraph stops touch moves from bubbling up from the plot.
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
      el.removeEventListener("wheel", wheel);
      // Editing ended mid-gesture or while the wheel was settling: keep where it got to.
      if (pointers.size || wheelTimer) save();
    };
  }, [element, interactive]);
}
