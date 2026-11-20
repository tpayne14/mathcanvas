import {
  CaptureUpdateAction,
  Excalidraw,
  getCommonBounds,
  getVisibleSceneBounds,
  hashElementsVersion,
} from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import type { ExcalidrawTextElement } from "@excalidraw/excalidraw/element/types";
import type {
  AppState,
  BinaryFileData,
  BinaryFiles,
  ExcalidrawImperativeAPI,
  NormalizedZoomValue,
  ToolType,
} from "@excalidraw/excalidraw/types";
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { deepEqual } from "../../doc/equality";
import { DEFAULT_STYLE } from "../../doc/factories";
import { emptyDocument, type DocObject, type ObjectId, type WorkspaceDocument } from "../../doc/types";
import type { CanvasController, CanvasTool, CanvasViewProps } from "../types";
import { fingerDistance, Pinch } from "../../ui/pinch";
import { buildElements, CANVAS_FONT, pictureFileId, pictureMimeType } from "./build";
import { EmbeddedObject } from "./EmbeddedObject";
import { useCopyAsPicture } from "./exportImage";
import "./excalidraw-overrides.css";
import {
  baselineOf,
  equationBoxStale,
  isFrameElement,
  EMBED_SCHEME,
  boundTextOf,
  diffScene,
  elementToObject,
  objectsMatch,
  sameIds,
  selectedObjectIds,
  type Element,
} from "./mapping";
import { toExcalidrawWidth } from "./strokeWidths";
import { canLink, linkOf } from "../../doc/links";

const TO_EXCALIDRAW: Record<CanvasTool, Exclude<ToolType, "image">> = {
  select: "selection",
  hand: "hand",
  rectangle: "rectangle",
  ellipse: "ellipse",
  diamond: "diamond",
  arrow: "arrow",
  line: "line",
  freehand: "freedraw",
  text: "text",
  eraser: "eraser",
};
const FROM_EXCALIDRAW = new Map(Object.entries(TO_EXCALIDRAW).map(([ours, theirs]) => [theirs, ours as CanvasTool]));

const MIN_ZOOM = 0.1;
const MAX_ZOOM = 30;

/** Screen pixels per arrow press (Shift moves four times as far). */
const PAN_STEP = 60;
const PAN_KEYS: Record<string, readonly [number, number]> = {
  ArrowLeft: [-PAN_STEP, 0],
  ArrowRight: [PAN_STEP, 0],
  ArrowUp: [0, -PAN_STEP],
  ArrowDown: [0, PAN_STEP],
};

/** Moves the view so the board appears to slide by (dx, dy) screen pixels the other way. */
function panBy(api: ExcalidrawImperativeAPI, dx: number, dy: number) {
  const s = api.getAppState();
  api.updateScene({
    appState: { scrollX: s.scrollX - dx / s.zoom.value, scrollY: s.scrollY - dy / s.zoom.value },
    captureUpdate: CaptureUpdateAction.NEVER,
  });
}

/** True while a gesture is in progress; changes are reported only once it ends. */
function isInteracting(s: AppState): boolean {
  return (
    s.cursorButton === "down" ||
    Boolean(s.newElement) ||
    Boolean(s.multiElement) ||
    Boolean(s.editingTextElement) ||
    Boolean(s.resizingElement) ||
    Boolean(s.editingLinearElement) ||
    s.selectedElementsAreBeingDragged ||
    s.isResizing ||
    s.isRotating ||
    s.isCropping ||
    // A frame's name being typed: renamed once, when it's done, not at every letter.
    Boolean(s.editingFrame)
  );
}

/**
 * Keeps Excalidraw's scene and the document in step. The document always wins:
 * the scene is rebuilt from it, and user edits on the scene are reported back
 * as changes for the command layer to apply.
 */
class SceneSync {
  /** The document the scene currently shows. Diffs are taken against this. */
  shownDoc: WorkspaceDocument = emptyDocument();
  /** Per object: the document object the current element was drawn from or matched. */
  private shown = new Map<ObjectId, DocObject>();
  /** Last element seen per id, so undoing a delete keeps Excalidraw-only details. */
  private lastKnown = new Map<string, Element>();
  /** Versions of elements visible at the last sync; only elements that moved past these are diffed. */
  baseline: ReadonlyMap<string, number> = new Map();
  private baselineHash = 0;
  reportedSelection: ObjectId[] = [];
  reportedTool: CanvasTool | null = null;
  reportedZoom = 1;
  /**
   * The line width new drawings take (the board's: thin 1, medium 2, thick 4), and
   * the Excalidraw tool it was last given to: a shape or line tool draws it thicker
   * than the pen does, to match it (see strokeWidths).
   */
  drawingWidth: number = DEFAULT_STYLE.strokeWidth;
  widthTool = "";
  /** Set by real pointer/keyboard input; scene changes without it are Excalidraw's own housekeeping. */
  userActive = false;
  /**
   * False until Excalidraw has loaded its initial scene. Anything pushed before
   * that is overwritten, so syncing waits for it.
   */
  initialized = false;

  recordBaseline(elements: readonly Element[]) {
    this.baseline = baselineOf(elements);
    this.baselineHash = hashElementsVersion(elements);
    for (const el of elements) if (!el.isDeleted) this.lastKnown.set(el.id, el);
  }

  isBaseline(elements: readonly Element[]) {
    return hashElementsVersion(elements) === this.baselineHash;
  }

  private lastKnownText(el: Element | undefined): ExcalidrawTextElement | undefined {
    const ref = el?.boundElements?.find((b) => b.type === "text");
    const text = ref ? this.lastKnown.get(ref.id) : undefined;
    return text?.type === "text" ? text : undefined;
  }

  /** `remeasure`: rebuild equations even if unchanged (their fonts finished loading). */
  push(api: ExcalidrawImperativeAPI, doc: WorkspaceDocument, options: { remeasure?: boolean } = {}) {
    const current = api.getSceneElementsIncludingDeleted();
    const byId = new Map(current.map((e) => [e.id, e]));
    const state = api.getAppState();
    const files = api.getFiles();
    // Never cancel a stroke or text box the student is still making, or a
    // picture just pasted or dropped whose file is still being read.
    const inProgress = new Set(
      [state.newElement?.id, state.multiElement?.id, state.editingTextElement?.id].filter(Boolean) as string[],
    );
    for (const el of current) {
      if (el.type === "image" && !el.isDeleted && !doc.objects[el.id] && !(el.fileId && files[el.fileId])) {
        inProgress.add(el.id);
      }
    }
    // Pictures Excalidraw doesn't hold yet (from a saved board or an undo), handed over before they're drawn.
    const newFiles: BinaryFileData[] = [];

    const next: Element[] = [];
    let rebuilt = false;
    for (const id of doc.order) {
      const obj = doc.objects[id]!;
      const el = byId.get(id);
      const live = el && !el.isDeleted ? el : undefined;
      const text = live ? boundTextOf(live, byId) : undefined;
      const derived = live && this.shown.get(id) !== obj ? elementToObject(live, byId, files) : null;
      // Equations are remeasured once fonts load, and after a resize their box
      // snaps to the scaled math (it was stretched freely while dragged).
      const forced =
        (obj.type === "equation" && (options.remeasure || (live && equationBoxStale(live, obj.fontSize)))) ||
        // A link is the document's, but it's on the element: one that's changed (or text
        // with a web address just typed in it) is drawn again with it.
        (live && canLink(obj) && (live.link ?? null) !== linkOf(obj));
      if (live && !forced && (this.shown.get(id) === obj || (derived && objectsMatch(obj, derived)))) {
        next.push(live);
        if (text) next.push(text);
      } else {
        const prev = live ?? this.lastKnown.get(id);
        if (obj.type === "image") {
          const fileId = pictureFileId(obj, prev, files);
          if (files[fileId]?.dataURL !== obj.src) {
            newFiles.push({
              id: fileId as BinaryFileData["id"],
              dataURL: obj.src as BinaryFileData["dataURL"],
              mimeType: pictureMimeType(obj.src) as BinaryFileData["mimeType"],
              created: Date.now(),
            });
          }
        }
        next.push(...buildElements(obj, prev, text ?? this.lastKnownText(prev), files));
        rebuilt = true;
      }
      this.shown.set(id, obj);
    }
    for (const el of current) {
      if (!el.isDeleted && inProgress.has(el.id) && !doc.objects[el.id]) next.push(el);
    }
    for (const id of [...this.shown.keys()]) if (!doc.objects[id]) this.shown.delete(id);

    if (newFiles.length) api.addFiles(newFiles);
    const liveNow = current.filter((e) => !e.isDeleted).map((e) => e.id);
    if (
      rebuilt ||
      !deepEqual(
        liveNow,
        next.map((e) => e.id),
      )
    ) {
      api.updateScene({ elements: next, captureUpdate: CaptureUpdateAction.NEVER });
    }
    this.shownDoc = doc;
    this.recordBaseline(api.getSceneElementsIncludingDeleted());
  }

  pushSelection(api: ExcalidrawImperativeAPI, ids: readonly ObjectId[]) {
    const state = api.getAppState();
    if (isInteracting(state)) return false;
    const elements = api.getSceneElementsIncludingDeleted();
    const onCanvas = selectedObjectIds(state.selectedElementIds, elements).filter((id) => this.shownDoc.objects[id]);
    if (sameIds(onCanvas, ids)) return false;
    this.reportedSelection = [...ids];
    api.updateScene({
      appState: { selectedElementIds: Object.fromEntries(ids.map((id) => [id, true as const])) },
      captureUpdate: CaptureUpdateAction.NEVER,
    });
    return true;
  }
}

export default function ExcalidrawCanvas(props: CanvasViewProps) {
  const { document, selection, theme, reducedMotion, stylusOnly = false, ref } = props;
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null);
  const sync = useRef(new SceneSync());
  const wrapper = useRef<HTMLDivElement>(null);
  // Callbacks change identity every render; read the latest ones from a ref.
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });
  // "Copy to clipboard as PNG" (and SVG) shows equations and graphs, not grey boxes.
  useCopyAsPicture(api, wrapper);

  // Excalidraw only scrolls and zooms for wheel events aimed at its own canvas.
  // Ones that land on an equation or a graph someone is interacting with are
  // passed on to the canvas, so touchpad scrolling never stalls over them. The
  // plot of a graph being edited keeps its own: the wheel zooms its plane.
  useEffect(() => {
    const el = wrapper.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      const target = event.target instanceof window.Element ? event.target : null;
      if (!target?.closest(".excalidraw__embeddable-container") || target.closest(".mc-graph-live")) return;
      event.preventDefault();
      event.stopPropagation();
      forwardWheel(el, event);
    };
    el.addEventListener("wheel", onWheel, { capture: true, passive: false });
    return () => el.removeEventListener("wheel", onWheel, { capture: true });
  }, []);

  // Two-finger pinch on a touch screen. Excalidraw zooms around the fingers' new
  // midpoint and only then moves the board by how far that midpoint moved, so
  // with one finger held still the board slides out from under it. Here the spot
  // that was between the fingers stays between them, scaled by how far apart they
  // are, so the board stays under both fingers. It only zooms once the fingers
  // have clearly moved apart or together (see Pinch): before that, two fingers
  // just move the board. Excalidraw still sees fingers land and lift (it stops a
  // pen stroke when a second finger lands), but not their moves while two are
  // down. Fingers on a graph being edited move and zoom that graph instead.
  useEffect(() => {
    const el = wrapper.current;
    if (!el || !api) return;
    const touches = new Map<number, { x: number; y: number }>();
    let pinch: { zoom: number; scale: Pinch; scene: { x: number; y: number } } | null = null;
    let frame = 0;
    const fingers = () => {
      const [a, b] = [...touches.values()];
      return { a: a!, b: b!, distance: fingerDistance(a!, b!) };
    };
    const apply = () => {
      frame = 0;
      if (!pinch || touches.size < 2) return;
      const { a, b, distance } = fingers();
      const s = api.getAppState();
      const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, pinch.zoom * pinch.scale.scale(distance)));
      const cx = (a.x + b.x) / 2 - s.offsetLeft;
      const cy = (a.y + b.y) / 2 - s.offsetTop;
      api.updateScene({
        appState: {
          zoom: { value: zoom as NormalizedZoomValue },
          scrollX: cx / zoom - pinch.scene.x,
          scrollY: cy / zoom - pinch.scene.y,
          shouldCacheIgnoreZoom: pinch.scale.zooming,
        },
        captureUpdate: CaptureUpdateAction.NEVER,
      });
    };
    const down = (e: PointerEvent) => {
      if (e.pointerType !== "touch") return;
      if (e.target instanceof window.Element && e.target.closest(".mc-graph-live")) return;
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.size !== 2) return;
      const { a, b, distance } = fingers();
      const s = api.getAppState();
      const zoom = s.zoom.value;
      pinch = {
        zoom,
        scale: new Pinch(distance),
        scene: {
          x: ((a.x + b.x) / 2 - s.offsetLeft) / zoom - s.scrollX,
          y: ((a.y + b.y) / 2 - s.offsetTop) / zoom - s.scrollY,
        },
      };
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "touch" || !touches.has(e.pointerId)) return;
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (!pinch) return;
      e.stopPropagation();
      // Every move counts toward the threshold, even ones that land in the same frame.
      pinch.scale.scale(fingers().distance);
      if (!frame) frame = requestAnimationFrame(apply);
    };
    const up = (e: PointerEvent) => {
      if (!touches.delete(e.pointerId) || !pinch || touches.size >= 2) return;
      const zoomed = pinch.scale.zooming;
      pinch = null;
      cancelAnimationFrame(frame);
      frame = 0;
      // Sharp again: drawings were scaled from their cached images while pinching.
      if (zoomed) {
        api.updateScene({ appState: { shouldCacheIgnoreZoom: false }, captureUpdate: CaptureUpdateAction.NEVER });
      }
    };
    el.addEventListener("pointerdown", down, true);
    el.addEventListener("pointermove", move, true);
    el.addEventListener("pointerup", up, true);
    el.addEventListener("pointercancel", up, true);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener("pointerdown", down, true);
      el.removeEventListener("pointermove", move, true);
      el.removeEventListener("pointerup", up, true);
      el.removeEventListener("pointercancel", up, true);
    };
  }, [api]);

  // `ready` flips once Excalidraw has loaded its initial scene (see SceneSync.initialized).
  const [ready, setReady] = useState(false);

  // Equations are measured when built; once their fonts load, measure again so boxes fit.
  useEffect(() => {
    const fonts = window.document.fonts;
    if (!api || !ready || !fonts) return;
    const onFontsLoaded = () => sync.current.push(api, latest.current.document, { remeasure: true });
    fonts.addEventListener("loadingdone", onFontsLoaded);
    return () => fonts.removeEventListener("loadingdone", onFontsLoaded);
  }, [api, ready]);

  useEffect(() => {
    if (!api || !ready) return;
    sync.current.push(api, document);
  }, [api, ready, document]);

  useEffect(() => {
    if (!api || !ready) return;
    if (sync.current.pushSelection(api, selection)) scrollIntoView(api, selection, reducedMotion);
  }, [api, ready, selection, reducedMotion]);

  useEffect(() => {
    if (!api || !ready) return;
    if (import.meta.env.DEV || import.meta.env.VITE_E2E) {
      // Debug/test hook: lets tests read the scene. Not present in production builds.
      (window as unknown as { __excalidrawAPI?: ExcalidrawImperativeAPI }).__excalidrawAPI = api;
    }
    latest.current.onReady?.();
  }, [api, ready]);

  // Turning "Only a stylus draws" on takes effect at once if a stylus has been used.
  useEffect(() => {
    if (!api) return;
    const penMode = stylusOnly && api.getAppState().penDetected;
    if (api.getAppState().penMode !== penMode) {
      api.updateScene({ appState: { penMode }, captureUpdate: CaptureUpdateAction.NEVER });
    }
  }, [api, stylusOnly]);

  const handleChange = useCallback(
    (elements: readonly Element[], appState: AppState, files: BinaryFiles) => {
      if (!api) return;
      const s = sync.current;
      const cb = latest.current;
      const redraw = () => queueMicrotask(() => s.push(api, latest.current.document));

      if (!s.initialized) {
        if (appState.isLoading) return;
        s.initialized = true;
        setReady(true);
        return;
      }

      // A click in the middle of an equation or graph "activates" it in Excalidraw
      // (its "Click to interact"). Here a click selects it and a double-click edits
      // it in place (handled by the app), so that state is undone straight away.
      if (appState.activeEmbeddable?.state === "active") {
        queueMicrotask(() =>
          api.updateScene({ appState: { activeEmbeddable: null }, captureUpdate: CaptureUpdateAction.NEVER }),
        );
      }

      // Excalidraw switches to "pen mode" the first time a stylus touches the board:
      // from then on fingers don't draw, and a pinch only pans while the Pen is
      // chosen. Unless the student asked for that, fingers keep drawing.
      if (appState.penMode && !cb.stylusOnly) {
        queueMicrotask(() =>
          api.updateScene({ appState: { penMode: false }, captureUpdate: CaptureUpdateAction.NEVER }),
        );
      }

      const selected = selectedObjectIds(appState.selectedElementIds, elements);
      if (!sameIds(selected, s.reportedSelection)) {
        s.reportedSelection = selected;
        cb.onSelectionChange(selected);
      }
      // A new tool draws at the chosen line width as that tool draws it.
      if (appState.activeTool.type !== s.widthTool) {
        s.widthTool = appState.activeTool.type;
        const width = toExcalidrawWidth(appState.activeTool.type, s.drawingWidth);
        if (appState.currentItemStrokeWidth !== width) {
          queueMicrotask(() =>
            api.updateScene({ appState: { currentItemStrokeWidth: width }, captureUpdate: CaptureUpdateAction.NEVER }),
          );
        }
      }
      const tool = FROM_EXCALIDRAW.get(appState.activeTool.type as Exclude<ToolType, "image">) ?? null;
      if (tool && tool !== s.reportedTool) {
        s.reportedTool = tool;
        cb.onToolChange(tool);
      }
      if (appState.zoom.value !== s.reportedZoom) {
        s.reportedZoom = appState.zoom.value;
        cb.onZoomChange(appState.zoom.value);
      }

      if (isInteracting(appState) || s.isBaseline(elements)) return;
      const { changes, unsupported, missing } = diffScene(elements, s.shownDoc, s.baseline, files);
      if (!s.userActive) {
        // Excalidraw changed the scene by itself (e.g. fonts loaded and text was
        // re-measured). Small adjustments are accepted; anything structural means
        // the canvas drifted from the document, so redraw it from the document.
        // A picture the student pasted or dropped arrives this way too, once
        // Excalidraw has read its file: that one is theirs, and kept.
        const pictures = changes.filter((c) => c.kind === "add" && c.object.type === "image");
        const others = changes.filter((c) => !pictures.includes(c));
        if (missing.length || others.some((c) => c.kind !== "update")) redraw();
        else {
          s.recordBaseline(elements);
          if (pictures.length) {
            cb.onChanges(pictures);
            cb.onSelectionChange(selected, { quiet: true });
          }
        }
        return;
      }
      s.recordBaseline(elements);
      s.userActive = false;
      if (changes.length) {
        cb.onChanges(changes);
        // New objects were selected on the canvas before the document knew them.
        cb.onSelectionChange(selected, { quiet: true });
      }
      if (unsupported.length) cb.onUnsupported(unsupported);
      if (unsupported.length || missing.length) redraw();
    },
    [api],
  );

  useImperativeHandle(ref, (): CanvasController => {
    // One update for the zoom and any shift: Excalidraw's state only changes on its
    // next render, so a second update read straight after would undo the first.
    const zoomTo = (value: number, around?: { x: number; y: number }, shift = { x: 0, y: 0 }) => {
      if (!api) return;
      const s = api.getAppState();
      const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));
      const cx = around ? around.x - s.offsetLeft : s.width / 2;
      const cy = around ? around.y - s.offsetTop : s.height / 2;
      const sceneX = cx / s.zoom.value - s.scrollX;
      const sceneY = cy / s.zoom.value - s.scrollY;
      api.updateScene({
        appState: {
          zoom: { value: zoom as NormalizedZoomValue },
          scrollX: (cx + shift.x) / zoom - sceneX,
          scrollY: (cy + shift.y) / zoom - sceneY,
        },
        captureUpdate: CaptureUpdateAction.NEVER,
      });
    };
    return {
      setTool: (tool) => api?.setActiveTool({ type: TO_EXCALIDRAW[tool] }),
      zoomIn: () => zoomTo((api?.getAppState().zoom.value ?? 1) * 1.25),
      zoomOut: () => zoomTo((api?.getAppState().zoom.value ?? 1) / 1.25),
      resetZoom: () => zoomTo(1),
      setZoom: zoomTo,
      fitToContent: () => {
        if (api && api.getSceneElements().length) {
          api.scrollToContent(undefined, { fitToContent: true, animate: !reducedMotion });
        }
      },
      scrollToObjects: (ids) => {
        if (api) scrollIntoView(api, ids, reducedMotion);
      },
      pan: (dx, dy) => {
        if (api) panBy(api, dx, dy);
      },
      getViewportCenter: () => {
        if (!api) return { x: 0, y: 0 };
        const s = api.getAppState();
        return { x: s.width / 2 / s.zoom.value - s.scrollX, y: s.height / 2 / s.zoom.value - s.scrollY };
      },
      focus: () => wrapper.current?.querySelector<HTMLElement>(".excalidraw")?.focus(),
      toScene: (clientX, clientY) => {
        if (!api) return { x: 0, y: 0 };
        const s = api.getAppState();
        return {
          x: (clientX - s.offsetLeft) / s.zoom.value - s.scrollX,
          y: (clientY - s.offsetTop) / s.zoom.value - s.scrollY,
        };
      },
      toClient: (point) => {
        if (!api) return { x: 0, y: 0 };
        const s = api.getAppState();
        return {
          x: (point.x + s.scrollX) * s.zoom.value + s.offsetLeft,
          y: (point.y + s.scrollY) * s.zoom.value + s.offsetTop,
        };
      },
      getZoom: () => api?.getAppState().zoom.value ?? 1,
      setDrawingStyle: (style) => {
        if (!api) return;
        const s = api.getAppState();
        const state = sync.current;
        if (style.strokeWidth !== undefined) state.drawingWidth = style.strokeWidth;
        state.widthTool = s.activeTool.type;
        api.updateScene({
          appState: {
            currentItemStrokeColor: style.stroke ?? s.currentItemStrokeColor,
            currentItemBackgroundColor:
              style.fill === undefined ? s.currentItemBackgroundColor : (style.fill ?? "transparent"),
            currentItemStrokeWidth: toExcalidrawWidth(s.activeTool.type, state.drawingWidth),
          },
          captureUpdate: CaptureUpdateAction.NEVER,
        });
      },
      forwardWheel: (event) => {
        if (wrapper.current) forwardWheel(wrapper.current, event);
      },
      objectAt: (clientX, clientY) => {
        if (!api) return null;
        const s = api.getAppState();
        const x = (clientX - s.offsetLeft) / s.zoom.value - s.scrollX;
        const y = (clientY - s.offsetTop) / s.zoom.value - s.scrollY;
        // A frame is only its edge and name, so what's inside it is found through it.
        const hit = [...api.getSceneElements()]
          .reverse()
          .find((e) => !isFrameElement(e) && x >= e.x && x <= e.x + e.width && y >= e.y && y <= e.y + e.height);
        return hit ? (hit.type === "text" && hit.containerId) || hit.id : null;
      },
      screenBounds: (id) => {
        if (!api) return null;
        const el = api.getSceneElements().find((e) => e.id === id);
        if (!el) return null;
        const s = api.getAppState();
        const z = s.zoom.value;
        return {
          left: (el.x + s.scrollX) * z + s.offsetLeft,
          top: (el.y + s.scrollY) * z + s.offsetTop,
          width: el.width * z,
          height: el.height * z,
        };
      },
      boundsOf: (ids) => {
        if (!api) return null;
        const wanted = new Set(ids);
        const targets = api
          .getSceneElements()
          .filter((e) => wanted.has(e.id) || (e.type === "text" && e.containerId && wanted.has(e.containerId)));
        if (targets.length === 0) return null;
        const [minX, minY, maxX, maxY] = getCommonBounds(targets);
        return { minX, minY, maxX, maxY };
      },
    };
  }, [api, reducedMotion]);

  const markActive = () => {
    sync.current.userActive = true;
  };

  // Arrow keys pan the board when nothing is selected (Excalidraw uses them to
  // move a selection otherwise), so the canvas never needs a mouse to explore.
  const onKeyDownCapture = (event: ReactKeyboardEvent) => {
    markActive();
    const delta = PAN_KEYS[event.key];
    if (!api || !delta || event.ctrlKey || event.metaKey || event.altKey) return;
    const s = api.getAppState();
    if (Object.keys(s.selectedElementIds).length || s.editingTextElement || isInteracting(s)) return;
    if (!(event.target instanceof HTMLElement) || !event.target.classList.contains("excalidraw")) return;
    event.preventDefault();
    event.stopPropagation();
    panBy(api, delta[0] * (event.shiftKey ? 4 : 1), delta[1] * (event.shiftKey ? 4 : 1));
  };

  // A right-click opens Excalidraw's menu but leaves its pointer "down" (only a
  // left button's release lets go), so what's chosen from the menu ("Wrap
  // selection in frame", "Delete"…) would wait for the next click to be kept.
  const onContextMenu = () => {
    setTimeout(() => {
      if (api?.getAppState().cursorButton !== "down") return;
      api.updateScene({ appState: { cursorButton: "up" }, captureUpdate: CaptureUpdateAction.NEVER });
    });
  };

  return (
    <div
      ref={wrapper}
      className="mc-excalidraw h-full w-full"
      onPointerDownCapture={markActive}
      onKeyDownCapture={onKeyDownCapture}
      onPasteCapture={markActive}
      onDropCapture={markActive}
      onCutCapture={markActive}
      onContextMenuCapture={onContextMenu}
    >
      <Excalidraw
        excalidrawAPI={setApi}
        onChange={handleChange}
        theme={theme}
        langCode="en"
        name="MathCanvas"
        handleKeyboardGlobally={false}
        aiEnabled={false}
        renderTopRightUI={() => null}
        validateEmbeddable={(link: string) => link.startsWith(EMBED_SCHEME)}
        onLinkOpen={(element, event) => {
          // Equations and graphs carry an internal link Excalidraw shows as an icon.
          // Clicking it edits the object instead of trying to open a page.
          if (!element.link?.startsWith(EMBED_SCHEME)) return;
          event.preventDefault();
          latest.current.onEditRequest?.(element.id);
        }}
        renderEmbeddable={(element, appState) => (
          <EmbeddedObject
            element={element}
            version={element.version}
            theme={appState.theme}
            onEdit={(patch) => latest.current.onChanges([{ kind: "update", id: element.id, patch }])}
            onSetParameter={(name, value) => latest.current.onSetParameter?.(element.id, name, value)}
            onTypeParameter={(name, value) => latest.current.onTypeParameter?.(element.id, name, value)}
          />
        )}
        UIOptions={{
          canvasActions: {
            changeViewBackgroundColor: false,
            clearCanvas: false,
            export: false,
            loadScene: false,
            saveToActiveFile: false,
            toggleTheme: false,
            saveAsImage: false,
          },
        }}
        initialData={{
          elements: [],
          appState: {
            currentItemFontFamily: CANVAS_FONT,
            currentItemRoughness: 0,
            currentItemStrokeWidth: DEFAULT_STYLE.strokeWidth,
            currentItemStrokeColor: DEFAULT_STYLE.stroke,
            currentItemFontSize: 28,
            currentItemFillStyle: "solid",
            viewBackgroundColor: "#ffffff",
          },
        }}
      />
    </div>
  );
}

/** Replays a wheel event on Excalidraw's canvas, the only target it scrolls for. */
function forwardWheel(wrapper: HTMLElement, event: WheelEvent) {
  const canvas = wrapper.querySelector("canvas.excalidraw__canvas.interactive");
  canvas?.dispatchEvent(
    new WheelEvent("wheel", {
      bubbles: true,
      cancelable: true,
      clientX: event.clientX,
      clientY: event.clientY,
      deltaX: event.deltaX,
      deltaY: event.deltaY,
      deltaZ: event.deltaZ,
      deltaMode: event.deltaMode,
      ctrlKey: event.ctrlKey,
      metaKey: event.metaKey,
      shiftKey: event.shiftKey,
      altKey: event.altKey,
    }),
  );
}

function scrollIntoView(api: ExcalidrawImperativeAPI, ids: readonly ObjectId[], reducedMotion: boolean) {
  const all = api.getSceneElements();
  const wanted = new Set(ids);
  const targets = all.filter(
    (e) => wanted.has(e.id) || (e.type === "text" && e.containerId && wanted.has(e.containerId)),
  );
  if (targets.length === 0) return;
  const [x1, y1, x2, y2] = getCommonBounds(targets);
  const [vx1, vy1, vx2, vy2] = getVisibleSceneBounds(api.getAppState());
  const visible = x1 >= vx1 && y1 >= vy1 && x2 <= vx2 && y2 <= vy2;
  if (!visible) api.scrollToContent(targets, { animate: !reducedMotion });
}
