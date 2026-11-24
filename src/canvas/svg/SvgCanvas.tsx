import { useEffect, useImperativeHandle, useRef } from "react";
import type { ObjectStyle } from "../../doc/types";
import { fingerDistance, Pinch } from "../../ui/pinch";
import type { CanvasController, CanvasTool, CanvasViewProps } from "../types";
import "./board.css";
import {
  applyWheel,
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
 * MathCanvas's own board (roadmap 1.0, docs/canvas-plan.md), chosen with `?canvas=svg`. Step 1: an
 * empty board that pans and zooms. Objects, selection and drawing come in the later steps; until then
 * the controller methods that need them answer as an empty board would (see the controller below).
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

const wheelInput = (event: WheelEvent): WheelInput => ({
  deltaX: event.deltaX,
  deltaY: event.deltaY,
  deltaMode: event.deltaMode,
  ctrlKey: event.ctrlKey,
  metaKey: event.metaKey,
  shiftKey: event.shiftKey,
});

export default function SvgCanvas(props: CanvasViewProps) {
  const { ref } = props;
  const board = useRef<HTMLDivElement>(null);
  const viewLayer = useRef<SVGGElement>(null);
  const htmlLayer = useRef<HTMLDivElement>(null);
  // Callbacks change identity every render; read the latest ones from a ref.
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });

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
    let drag: { id: number; last: ScreenPoint } | null = null;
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
      drag = { id, last: at };
      setPanning(true);
    };

    const down = (e: PointerEvent) => {
      const middleButton = e.pointerType === "mouse" && e.button === 1;
      if (e.pointerType === "mouse" && e.button !== 0 && !middleButton) return;
      el.focus({ preventScroll: true });
      e.preventDefault();
      const at = { x: e.clientX, y: e.clientY };
      if (e.pointerType === "touch") {
        touches.set(e.pointerId, at);
        if (touches.size === 2) {
          // A second finger: the two pan and pinch together, with any tool.
          drag = null;
          const { middle, distance } = twoFingers();
          const m = vp.local(middle.x, middle.y);
          pinch = { zoom: s.view.s, scale: new Pinch(distance), anchor: toScene(s.view, m) };
          setPanning(true);
          return;
        }
        if (touches.size > 2) return;
      }
      // Shift + drag will draw a selection box (step 8), so it doesn't pan.
      if (!middleButton && (e.shiftKey || !PANNING_TOOLS.has(s.tool))) return;
      try {
        // Keeps the drag when the pointer leaves the board. Synthetic events have no pointer to capture.
        el.setPointerCapture?.(e.pointerId);
      } catch {
        // The drag still works while the pointer stays over the board.
      }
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
      if (drag?.id === e.pointerId) {
        drag = null;
        setPanning(false);
      }
    };

    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      vp.wheel(e);
    };

    // Arrow keys pan when the board itself has the focus (not an object on it, from step 7).
    const key = (e: KeyboardEvent) => {
      const delta = PAN_KEYS[e.key];
      if (!delta || e.target !== el || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      const times = e.shiftKey ? 4 : 1;
      vp.set(panBy(s.view, delta[0] * times, delta[1] * times));
    };

    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("keydown", key);
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("keydown", key);
      setPanning(false);
    };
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
    return {
      setTool: (tool) => {
        s.tool = tool;
        if (board.current) board.current.dataset.tool = tool;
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
      // Not yet: nothing is drawn on this board until step 4, so there is nothing to fit, find or
      // scroll to. These answer as an empty board does (Excalidraw's also does nothing on an empty scene).
      fitToContent: () => {},
      scrollToObjects: () => {},
      objectAt: () => null,
      screenBounds: () => null,
      boundsOf: () => null,
      // Kept for the shape and pen tools (steps 11 and 12).
      setDrawingStyle: (style) => {
        s.drawingStyle = { ...s.drawingStyle, ...style };
      },
    };
  }, []);

  return (
    <div ref={board} className="mc-board" tabIndex={-1} data-tool="select">
      <svg className="mc-board-svg" role="group" aria-label="Board">
        <g className="mc-view" ref={viewLayer} transform={viewTransform(INITIAL_VIEWPORT)} />
        <g className="mc-selection" />
      </svg>
      <div className="mc-board-html" ref={htmlLayer} aria-hidden="true" />
    </div>
  );
}
