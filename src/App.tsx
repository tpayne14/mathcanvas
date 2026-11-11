import { CloudOff, FilePlus, FolderOpen, Download, Settings, ShieldCheck } from "lucide-react";
import { Suspense, useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import { announce } from "./a11y/announcer";
import { LiveRegions } from "./a11y/LiveRegions";
import { textForBoard, textForObjects, useReadAloud } from "./audio/useReadAloud";
import { Canvas, type CanvasController, type CanvasTool } from "./canvas";
import type { ObjectChange } from "./doc/actions";
import { displayName } from "./doc/naming";
import type { WorkspaceEvent } from "./doc/store";
import type { ObjectId } from "./doc/types";
import { useWorkspace, workspace as defaultWorkspace, type Workspace } from "./doc/workspace";
import { loadSavedDocument, startAutosave, useSaveStatus, type MathCanvasDB } from "./persistence/autosave";
import { downloadDocument, parseDocumentFile } from "./persistence/file";
import { useApplySettings, useResolvedSettings } from "./settings/settings";
import { AddObjectDialog, type AddRequest } from "./ui/AddObjectDialog";
import { Button } from "./ui/Button";
import { Inspector } from "./ui/Inspector";
import { OutlinePanel } from "./ui/OutlinePanel";
import { ReadingStrip } from "./ui/ReadingStrip";
import { SettingsDialog } from "./ui/SettingsDialog";
import { Toolbar } from "./ui/Toolbar";
import { TOOL_INFO } from "./ui/tools";

const UNSUPPORTED_NAMES: Record<string, string> = {
  image: "Pictures",
  frame: "Frames",
  magicframe: "Frames",
  embeddable: "Embedded web pages",
  iframe: "Embedded web pages",
};

function spoken(event: WorkspaceEvent): string {
  switch (event.kind) {
    case "undo":
      return `Undid: ${event.label}`;
    case "redo":
      return `Redid: ${event.label}`;
    default:
      return event.label;
  }
}

function isTextEntry(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement)
    return true;
  if (target instanceof HTMLInputElement) {
    return !["button", "checkbox", "radio", "range", "color", "file", "submit", "reset"].includes(target.type);
  }
  return false;
}

/** F6 regions, in order. `targets` are tried in turn; the first match gets focus. */
const REGIONS: { container: string; targets: string[] }[] = [
  { container: "header", targets: ["header button:not([disabled])"] },
  { container: "#canvas-region", targets: ["#canvas-region .excalidraw"] },
  { container: "#outline-region", targets: ['#outline [tabindex="0"]', "#outline-heading"] },
  { container: "#details-region", targets: ["#details-region textarea, #details-region input", "#details-heading"] },
];

function cycleRegion(backwards: boolean) {
  const active = document.activeElement;
  const current = REGIONS.findIndex((r) => active && document.querySelector(r.container)?.contains(active));
  for (let step = 1; step <= REGIONS.length; step++) {
    const index = (current + (backwards ? -step : step) + REGIONS.length * 2) % REGIONS.length;
    const region = REGIONS[index]!;
    const el = region.targets.map((t) => document.querySelector<HTMLElement>(t)).find(Boolean);
    if (el) {
      if (!el.hasAttribute("tabindex") && !el.matches("button, input, textarea, select, a")) el.tabIndex = -1;
      el.focus();
      return;
    }
  }
}

export interface AppProps {
  workspace?: Workspace;
  /** Local storage for autosave. Null when the browser has none (e.g. some private modes). */
  db?: MathCanvasDB | null;
}

export function App({ workspace = defaultWorkspace, db = null }: AppProps) {
  const { store, actions } = workspace;
  const doc = useWorkspace((s) => s.doc, workspace);
  const selection = useWorkspace((s) => s.selection, workspace);
  const lastPast = useWorkspace((s) => s.past[s.past.length - 1]?.label, workspace);
  const lastFuture = useWorkspace((s) => s.future[s.future.length - 1]?.label, workspace);
  const saveStatus = useSaveStatus((s) => s.status);
  const resolved = useResolvedSettings();
  const reader = useReadAloud();
  useApplySettings(resolved);

  const canvas = useRef<CanvasController>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const firstField = useRef<HTMLElement | null>(null);
  const nameField = useRef<HTMLElement | null>(null);
  const [tool, setTool] = useState<CanvasTool>("select");
  const [zoom, setZoom] = useState(1);
  const [canvasReady, setCanvasReady] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [addPosition, setAddPosition] = useState({ x: 100, y: 100 });
  const [focusRequest, setFocusRequest] = useState<{ id: ObjectId; seq: number } | null>(null);
  const [fileError, setFileError] = useState("");

  // Restore saved work, then keep saving. Autosave starts only after loading so
  // an empty board never overwrites what was saved.
  useEffect(() => {
    if (!db) {
      useSaveStatus.setState({ status: "unavailable" });
      return;
    }
    let stop: (() => void) | undefined;
    let cancelled = false;
    loadSavedDocument(db)
      .then((saved) => {
        if (!cancelled && saved && saved.order.length) store.getState().load(saved);
      })
      .catch((error) => console.warn("Could not read saved work.", error))
      .finally(() => {
        if (!cancelled) stop = startAutosave(store, db);
      });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [db, store]);

  // Speak every change, undo and redo.
  useEffect(
    () =>
      store.subscribe((state, prev) => {
        if (state.lastEvent && state.lastEvent !== prev.lastEvent) announce(spoken(state.lastEvent));
      }),
    [store],
  );

  // Undo/redo belong to the app, not the canvas library, so they work everywhere
  // and go through the command history. Text fields keep their own undo.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "F6") {
        if (document.querySelector("dialog[open]")) return;
        e.preventDefault();
        cycleRegion(e.shiftKey);
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (!mod || e.altKey || (key !== "z" && key !== "y")) return;
      if (isTextEntry(e.target) || document.querySelector("dialog[open]")) return;
      e.preventDefault();
      e.stopPropagation();
      const redo = key === "y" || e.shiftKey;
      const done = redo ? actions.redo() : actions.undo();
      if (!done) announce(redo ? "Nothing to redo" : "Nothing to undo");
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [actions]);

  const focusInCanvas = () => Boolean(document.activeElement?.closest("#canvas-region"));

  const onCanvasChanges = useCallback((changes: readonly ObjectChange[]) => actions.applyChanges(changes), [actions]);

  const onCanvasSelection = useCallback(
    (ids: readonly ObjectId[], options?: { quiet?: boolean }) => {
      const before = store.getState().selection;
      actions.select(ids);
      // Only speak a selection the student made on the canvas, and only if it changed.
      if (options?.quiet || store.getState().selection === before || !focusInCanvas()) return;
      const known = ids.map((id) => store.getState().doc.objects[id]).filter(Boolean);
      if (known.length === 1) announce(`Selected ${displayName(known[0]!)}`);
      else if (known.length > 1) announce(`Selected ${known.length} objects`);
    },
    [actions, store],
  );

  const onCanvasTool = useCallback((next: CanvasTool) => {
    setTool(next);
    if (focusInCanvas()) announce(`${TOOL_INFO[next].label} tool`);
  }, []);

  const onUnsupported = useCallback((kinds: readonly string[]) => {
    const names = [...new Set(kinds.map((k) => UNSUPPORTED_NAMES[k] ?? `"${k}" objects`))].join(" and ");
    announce(`${names} can't be kept on a MathCanvas board yet, so it was removed.`, "assertive");
  }, []);

  const chooseTool = (next: CanvasTool) => {
    setTool(next);
    canvas.current?.setTool(next);
  };

  const openAdd = () => {
    const center = canvas.current?.getViewportCenter() ?? { x: 200, y: 150 };
    // Stagger so several keyboard-added objects don't land exactly on top of each other.
    const offset = (doc.order.length % 5) * 24;
    setAddPosition({ x: center.x - 80 + offset, y: center.y - 50 + offset });
    setAddOpen(true);
  };

  const onAdd = (request: AddRequest) => {
    const { kind, position, size } = request;
    const obj =
      kind === "text"
        ? actions.addText({ text: request.text, position })
        : kind === "equation"
          ? actions.addEquation({ latex: request.latex, position })
          : kind === "graph"
            ? actions.addGraph({ position, size, functions: request.latex.trim() ? [request.latex] : [] })
            : actions.addShape({ kind, position, size, text: request.text });
    setAddOpen(false);
    // Wait for the dialog to close (and the page to stop being inert) before moving focus.
    requestAnimationFrame(() => {
      setFocusRequest({ id: obj.id, seq: Date.now() });
      canvas.current?.scrollToObjects([obj.id]);
    });
  };

  const onImport = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const next = parseDocumentFile(await file.text());
      setFileError("");
      actions.replaceDocument(next, `Opened ${file.name}`);
      requestAnimationFrame(() => canvas.current?.fitToContent());
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setFileError(`Couldn't open ${file.name}. ${message}`);
      announce(`Couldn't open ${file.name}. ${message}`, "assertive");
    }
  };

  const onExport = () => {
    const name = downloadDocument(store.getState().doc);
    announce(`Saved a copy named ${name} to your downloads.`);
  };

  const selectedObjects = selection.map((id) => doc.objects[id]).filter((o) => o !== undefined);

  return (
    <div className="flex min-h-dvh flex-col bg-bg text-fg md:h-dvh">
      <a className="skip-link" href="#outline-region">
        Skip to outline
      </a>
      <a className="skip-link" href="#canvas-region">
        Skip to canvas
      </a>

      <header className="flex flex-col gap-2 border-b-2 border-border bg-surface px-4 py-2">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <h1 className="text-2xl font-bold">MathCanvas</h1>
            <p
              className="flex items-center gap-1 text-sm text-muted"
              data-testid="save-status"
              data-status={saveStatus}
            >
              {saveStatus === "unavailable" ? (
                <>
                  <CloudOff size={16} aria-hidden="true" />
                  Can't save in this browser. Use Save file to keep your work.
                </>
              ) : (
                <>
                  <ShieldCheck size={16} aria-hidden="true" />
                  {saveStatus === "saving"
                    ? "Saving on this device…"
                    : "Saved only on this device. No account, no tracking."}
                </>
              )}
            </p>
          </div>
          <div role="group" aria-label="File" className="flex flex-wrap gap-1">
            <Button icon={<FilePlus size={20} />} onClick={() => actions.clear()} disabled={doc.order.length === 0}>
              New board
            </Button>
            <Button icon={<FolderOpen size={20} />} onClick={() => fileInput.current?.click()}>
              Open file
            </Button>
            <Button icon={<Download size={20} />} onClick={onExport}>
              Save file
            </Button>
            <Button icon={<Settings size={20} />} onClick={() => setSettingsOpen(true)} aria-haspopup="dialog">
              Settings
            </Button>
          </div>
        </div>
        {fileError ? (
          <p role="alert" className="rounded-md border-2 border-danger px-3 py-2 font-semibold text-danger">
            {fileError}
          </p>
        ) : null}
        <Toolbar
          tool={tool}
          onTool={chooseTool}
          onAdd={openAdd}
          canUndo={Boolean(lastPast)}
          canRedo={Boolean(lastFuture)}
          undoLabel={lastPast}
          redoLabel={lastFuture}
          onUndo={() => actions.undo()}
          onRedo={() => actions.redo()}
          zoom={zoom}
          onZoomIn={() => canvas.current?.zoomIn()}
          onZoomOut={() => canvas.current?.zoomOut()}
          onResetZoom={() => canvas.current?.resetZoom()}
          onFit={() => canvas.current?.fitToContent()}
          canvasReady={canvasReady}
          readLabel={selection.length ? "Read selected" : "Read board"}
          speechSupported={reader.supported}
          speaking={reader.speaking}
          onRead={() => reader.read(selectedObjects.length ? textForObjects(selectedObjects) : textForBoard(doc))}
          onStopReading={reader.stop}
        />
      </header>

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <main
          id="canvas-region"
          tabIndex={-1}
          aria-labelledby="canvas-heading"
          aria-describedby="canvas-help"
          className="relative min-h-[60dvh] flex-1 md:min-h-0"
        >
          <h2 id="canvas-heading" className="sr-only">
            Canvas
          </h2>
          <p id="canvas-help" className="sr-only">
            The canvas is a drawing area for mouse, pen and touch. Everything on it is also listed in the outline, where
            you can review and change it with the keyboard or a screen reader. With nothing selected, arrow keys move
            the view.
          </p>
          <ReadingStrip />
          <div className="absolute inset-0">
            <Suspense fallback={<p className="p-4 text-muted">Loading the canvas…</p>}>
              <Canvas
                ref={canvas}
                document={doc}
                selection={selection}
                theme={resolved.canvasTheme}
                reducedMotion={resolved.reducedMotion}
                onChanges={onCanvasChanges}
                onSelectionChange={onCanvasSelection}
                onToolChange={onCanvasTool}
                onZoomChange={setZoom}
                onUnsupported={onUnsupported}
                onReady={() => setCanvasReady(true)}
                onEditRequest={(id) => {
                  actions.select([id]);
                  requestAnimationFrame(() => (firstField.current ?? nameField.current)?.focus());
                }}
              />
            </Suspense>
          </div>
        </main>

        <aside
          aria-label="Outline and details"
          className="flex w-full flex-col gap-6 overflow-y-auto border-t-2 border-border bg-surface p-4 md:w-[min(26rem,40vw)] md:border-t-0 md:border-l-2"
        >
          <div id="outline-region" tabIndex={-1} className="flex shrink-0 flex-col">
            <OutlinePanel
              doc={doc}
              selection={selection}
              onSelect={(ids) => actions.select(ids)}
              onEdit={() => (firstField.current ?? nameField.current)?.focus()}
              onRename={() => nameField.current?.focus()}
              onDelete={(ids) => actions.remove(ids)}
              onNudge={(ids, dx, dy) => actions.moveBy(ids, dx, dy)}
              focusRequest={focusRequest}
            />
          </div>
          <div id="details-region">
            <Inspector
              objects={selectedObjects}
              actions={actions}
              onShowOnCanvas={(ids) => canvas.current?.scrollToObjects(ids)}
              onRead={reader.supported ? (objects) => reader.read(textForObjects(objects)) : undefined}
              registerFirstField={(el) => {
                firstField.current = el;
              }}
              registerNameField={(el) => {
                nameField.current = el;
              }}
            />
          </div>
        </aside>
      </div>

      <LiveRegions />
      <AddObjectDialog open={addOpen} onClose={() => setAddOpen(false)} onAdd={onAdd} defaultPosition={addPosition} />
      <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <input
        ref={fileInput}
        type="file"
        accept=".json,application/json"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => void onImport(e)}
      />
    </div>
  );
}
