import {
  CaptureUpdateAction,
  Excalidraw,
  getCommonBounds,
  getVisibleSceneBounds,
  hashElementsVersion,
} from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import type { ExcalidrawTextElement } from "@excalidraw/excalidraw/element/types";
import type { AppState, ExcalidrawImperativeAPI, NormalizedZoomValue, ToolType } from "@excalidraw/excalidraw/types";
import { useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { deepEqual } from "../../doc/equality";
import { DEFAULT_STYLE } from "../../doc/factories";
import { emptyDocument, type DocObject, type ObjectId, type WorkspaceDocument } from "../../doc/types";
import type { CanvasController, CanvasTool, CanvasViewProps } from "../types";
import { buildElements, CANVAS_FONT } from "./build";
import "./excalidraw-overrides.css";
import {
  baselineOf,
  boundTextOf,
  diffScene,
  elementToObject,
  objectsMatch,
  sameIds,
  selectedObjectIds,
  type Element,
} from "./mapping";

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
    s.isCropping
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

  push(api: ExcalidrawImperativeAPI, doc: WorkspaceDocument) {
    const current = api.getSceneElementsIncludingDeleted();
    const byId = new Map(current.map((e) => [e.id, e]));
    const state = api.getAppState();
    // Never cancel a stroke or text box the student is still making.
    const inProgress = new Set(
      [state.newElement?.id, state.multiElement?.id, state.editingTextElement?.id].filter(Boolean) as string[],
    );

    const next: Element[] = [];
    let rebuilt = false;
    for (const id of doc.order) {
      const obj = doc.objects[id]!;
      const el = byId.get(id);
      const live = el && !el.isDeleted ? el : undefined;
      const text = live ? boundTextOf(live, byId) : undefined;
      const derived = live && this.shown.get(id) !== obj ? elementToObject(live, byId) : null;
      if (live && (this.shown.get(id) === obj || (derived && objectsMatch(obj, derived)))) {
        next.push(live);
        if (text) next.push(text);
      } else {
        const prev = live ?? this.lastKnown.get(id);
        next.push(...buildElements(obj, prev, text ?? this.lastKnownText(prev)));
        rebuilt = true;
      }
      this.shown.set(id, obj);
    }
    for (const el of current) {
      if (!el.isDeleted && inProgress.has(el.id) && !doc.objects[el.id]) next.push(el);
    }
    for (const id of [...this.shown.keys()]) if (!doc.objects[id]) this.shown.delete(id);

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
  const { document, selection, theme, reducedMotion, ref } = props;
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null);
  const sync = useRef(new SceneSync());
  const wrapper = useRef<HTMLDivElement>(null);
  // Callbacks change identity every render; read the latest ones from a ref.
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });

  // `ready` flips once Excalidraw has loaded its initial scene (see SceneSync.initialized).
  const [ready, setReady] = useState(false);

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

  const handleChange = useCallback(
    (elements: readonly Element[], appState: AppState) => {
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

      const selected = selectedObjectIds(appState.selectedElementIds, elements);
      if (!sameIds(selected, s.reportedSelection)) {
        s.reportedSelection = selected;
        cb.onSelectionChange(selected);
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
      const { changes, unsupported, missing } = diffScene(elements, s.shownDoc, s.baseline);
      if (!s.userActive) {
        // Excalidraw changed the scene by itself (e.g. fonts loaded and text was
        // re-measured). Small adjustments are accepted; anything structural means
        // the canvas drifted from the document, so redraw it from the document.
        if (missing.length || changes.some((c) => c.kind !== "update")) redraw();
        else s.recordBaseline(elements);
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
    const zoomTo = (value: number) => {
      if (!api) return;
      const s = api.getAppState();
      const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));
      const cx = s.width / 2;
      const cy = s.height / 2;
      const sceneX = cx / s.zoom.value - s.scrollX;
      const sceneY = cy / s.zoom.value - s.scrollY;
      api.updateScene({
        appState: {
          zoom: { value: zoom as NormalizedZoomValue },
          scrollX: cx / zoom - sceneX,
          scrollY: cy / zoom - sceneY,
        },
        captureUpdate: CaptureUpdateAction.NEVER,
      });
    };
    return {
      setTool: (tool) => api?.setActiveTool({ type: TO_EXCALIDRAW[tool] }),
      zoomIn: () => zoomTo((api?.getAppState().zoom.value ?? 1) * 1.25),
      zoomOut: () => zoomTo((api?.getAppState().zoom.value ?? 1) / 1.25),
      resetZoom: () => zoomTo(1),
      fitToContent: () => {
        if (api && api.getSceneElements().length) {
          api.scrollToContent(undefined, { fitToContent: true, animate: !reducedMotion });
        }
      },
      scrollToObjects: (ids) => {
        if (api) scrollIntoView(api, ids, reducedMotion);
      },
      getViewportCenter: () => {
        if (!api) return { x: 0, y: 0 };
        const s = api.getAppState();
        return { x: s.width / 2 / s.zoom.value - s.scrollX, y: s.height / 2 / s.zoom.value - s.scrollY };
      },
      focus: () => wrapper.current?.querySelector<HTMLElement>(".excalidraw")?.focus(),
    };
  }, [api, reducedMotion]);

  const markActive = () => {
    sync.current.userActive = true;
  };

  return (
    <div
      ref={wrapper}
      className="mc-excalidraw h-full w-full"
      onPointerDownCapture={markActive}
      onKeyDownCapture={markActive}
      onPasteCapture={markActive}
      onDropCapture={markActive}
      onCutCapture={markActive}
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
          tools: { image: false },
        }}
        initialData={{
          elements: [],
          appState: {
            currentItemFontFamily: CANVAS_FONT,
            currentItemRoughness: 0,
            currentItemStrokeWidth: DEFAULT_STYLE.strokeWidth,
            currentItemStrokeColor: DEFAULT_STYLE.stroke,
            currentItemFontSize: 28,
            viewBackgroundColor: "#ffffff",
          },
        }}
      />
    </div>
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
