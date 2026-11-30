import { Maximize, Plus, Redo2, Square, Undo2, Volume2, ZoomIn, ZoomOut } from "lucide-react";
import { useSettings } from "../settings/settings";
import { Button } from "./Button";
import { useCanvasZoom } from "./canvasZoom";
import { Island } from "./Island";
import { TOOL_INFO, TOOLS, type AppTool } from "./tools";

const ICON = 20;

export interface ToolIslandProps {
  tool: AppTool;
  onTool(tool: AppTool): void;
  onAdd(): void;
  canvasReady: boolean;
}

/** The drawing tools and Add object, floating at the top of the canvas. */
export function ToolIsland({ tool, onTool, onAdd, canvasReady }: ToolIslandProps) {
  const showNames = useSettings((s) => s.showToolNames);
  const letters = useSettings((s) => s.letterShortcuts);
  return (
    // One wrapping row, so on a phone the tools fill two even rows with Add at the end.
    <Island role="group" aria-label="Tools" className="max-w-full flex-wrap justify-center gap-0.5">
      {TOOLS.map((t) => {
        const info = TOOL_INFO[t];
        return (
          <Button
            key={t}
            variant="tool"
            aria-pressed={tool === t}
            aria-keyshortcuts={letters ? info.key : undefined}
            title={letters ? `${info.hint} (${info.key})` : info.hint}
            disabled={!canvasReady}
            onClick={() => onTool(t)}
            className={`relative flex-col gap-0 ${showNames ? "px-1.5! text-sm" : "px-0!"}`}
          >
            <span aria-hidden="true">{info.icon}</span>
            <span className={showNames ? "" : "sr-only"}>{info.label}</span>
            {letters ? (
              <span aria-hidden="true" className="absolute right-0.5 bottom-0 text-[0.625rem] font-normal text-muted">
                {info.key}
              </span>
            ) : null}
          </Button>
        );
      })}
      <span aria-hidden="true" className="mx-1 h-8 w-px self-center bg-border" />
      <Button variant="primary" icon={<Plus size={ICON} />} onClick={onAdd} aria-haspopup="dialog">
        Add<span className="sr-only"> object</span>
      </Button>
    </Island>
  );
}

export interface ReadIslandProps {
  /** "Read selected" or "Read board". */
  readLabel: string;
  speechSupported: boolean;
  speaking: boolean;
  onRead(): void;
  onStopReading(): void;
}

/** Read-aloud controls: always visible (SPEC section 7), never start by themselves. */
export function ReadIsland(props: ReadIslandProps) {
  return (
    <Island role="group" aria-label="Read aloud">
      <Button
        variant="ghost"
        icon={<Volume2 size={ICON} />}
        onClick={props.onRead}
        disabled={!props.speechSupported}
        title={props.speechSupported ? props.readLabel : "This browser can't read aloud"}
      >
        {/* Its words go when the bar is narrow, so the tools stay in one row (still its name). */}
        <span className="@max-[72rem]:sr-only">{props.readLabel}</span>
      </Button>
      <Button
        variant="ghost"
        icon={<Square size={ICON} />}
        iconOnly
        title="Stop reading"
        onClick={props.onStopReading}
        disabled={!props.speaking}
      >
        Stop
      </Button>
    </Island>
  );
}

export interface ViewIslandsProps {
  canvasReady: boolean;
  onZoomIn(): void;
  onZoomOut(): void;
  onResetZoom(): void;
  onFit(): void;
  canUndo: boolean;
  canRedo: boolean;
  undoLabel?: string;
  redoLabel?: string;
  onUndo(): void;
  onRedo(): void;
}

/** The zoom as a percentage: the only part of the app redrawn as the board zooms. */
function ZoomPercent() {
  const zoom = useCanvasZoom((s) => s.zoom);
  return <>{Math.round(zoom * 100)}%</>;
}

/** Zoom and undo, at the bottom left like Excalidraw's. */
export function ViewIslands(props: ViewIslandsProps) {
  const { canvasReady } = props;
  return (
    <>
      <Island role="group" aria-label="Zoom">
        <Button
          variant="ghost"
          icon={<ZoomOut size={ICON} />}
          iconOnly
          onClick={props.onZoomOut}
          disabled={!canvasReady}
        >
          Zoom out
        </Button>
        <Button
          variant="ghost"
          onClick={props.onResetZoom}
          disabled={!canvasReady}
          title="Reset zoom to 100%"
          className="px-1 tabular-nums"
        >
          <span className="sr-only">Reset zoom, currently </span>
          <ZoomPercent />
        </Button>
        <Button variant="ghost" icon={<ZoomIn size={ICON} />} iconOnly onClick={props.onZoomIn} disabled={!canvasReady}>
          Zoom in
        </Button>
        <Button
          variant="ghost"
          icon={<Maximize size={ICON} />}
          iconOnly
          onClick={props.onFit}
          disabled={!canvasReady}
          title="Fit everything on the board in view"
        >
          Fit all
        </Button>
      </Island>
      <Island role="group" aria-label="History">
        <Button
          variant="ghost"
          icon={<Undo2 size={ICON} />}
          iconOnly
          onClick={props.onUndo}
          disabled={!props.canUndo}
          aria-keyshortcuts="Control+Z"
          title={props.undoLabel ? `Undo: ${props.undoLabel} (Ctrl+Z)` : "Undo (Ctrl+Z)"}
        >
          Undo
        </Button>
        <Button
          variant="ghost"
          icon={<Redo2 size={ICON} />}
          iconOnly
          onClick={props.onRedo}
          disabled={!props.canRedo}
          aria-keyshortcuts="Control+Y Control+Shift+Z"
          title={props.redoLabel ? `Redo: ${props.redoLabel} (Ctrl+Y)` : "Redo (Ctrl+Y)"}
        >
          Redo
        </Button>
      </Island>
    </>
  );
}
