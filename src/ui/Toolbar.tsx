import { Maximize, Plus, Redo2, Square, Undo2, Volume2, ZoomIn, ZoomOut } from "lucide-react";
import type { ReactNode } from "react";
import type { CanvasTool } from "../canvas";
import { Button } from "./Button";
import { TOOL_INFO } from "./tools";

const ICON = 20;

export interface ToolbarProps {
  tool: CanvasTool;
  onTool(tool: CanvasTool): void;
  onAdd(): void;
  canUndo: boolean;
  canRedo: boolean;
  undoLabel?: string;
  redoLabel?: string;
  onUndo(): void;
  onRedo(): void;
  zoom: number;
  onZoomIn(): void;
  onZoomOut(): void;
  onResetZoom(): void;
  onFit(): void;
  canvasReady: boolean;
  /** Read-aloud: reads the selection, or the whole board when nothing is selected. */
  readLabel: string;
  speechSupported: boolean;
  speaking: boolean;
  onRead(): void;
  onStopReading(): void;
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-1">
      {children}
    </div>
  );
}

export function Toolbar(props: ToolbarProps) {
  const { tool, onTool, canvasReady } = props;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2" data-region="toolbar">
      <Group label="Add without drawing">
        <Button variant="primary" icon={<Plus size={ICON} />} onClick={props.onAdd} aria-haspopup="dialog">
          Add object
        </Button>
      </Group>

      <Group label="Drawing tools">
        {(Object.keys(TOOL_INFO) as CanvasTool[]).map((t) => (
          <Button
            key={t}
            variant="tool"
            icon={TOOL_INFO[t].icon}
            aria-pressed={tool === t}
            aria-keyshortcuts={TOOL_INFO[t].key}
            title={`${TOOL_INFO[t].label} (${TOOL_INFO[t].key} on the canvas)`}
            disabled={!canvasReady}
            onClick={() => onTool(t)}
            className="flex-col gap-0 px-2 text-sm"
          >
            {TOOL_INFO[t].label}
          </Button>
        ))}
      </Group>

      <Group label="Read aloud">
        <Button
          icon={<Volume2 size={ICON} />}
          onClick={props.onRead}
          disabled={!props.speechSupported}
          title={props.speechSupported ? props.readLabel : "This browser can't read aloud"}
        >
          {props.readLabel}
        </Button>
        <Button icon={<Square size={ICON} />} onClick={props.onStopReading} disabled={!props.speaking}>
          Stop
        </Button>
      </Group>

      <Group label="History">
        <Button
          icon={<Undo2 size={ICON} />}
          onClick={props.onUndo}
          disabled={!props.canUndo}
          aria-keyshortcuts="Control+Z"
          title={props.undoLabel ? `Undo: ${props.undoLabel} (Ctrl+Z)` : "Undo (Ctrl+Z)"}
        >
          Undo
        </Button>
        <Button
          icon={<Redo2 size={ICON} />}
          onClick={props.onRedo}
          disabled={!props.canRedo}
          aria-keyshortcuts="Control+Y Control+Shift+Z"
          title={props.redoLabel ? `Redo: ${props.redoLabel} (Ctrl+Y)` : "Redo (Ctrl+Y)"}
        >
          Redo
        </Button>
      </Group>

      <Group label="Zoom">
        <Button icon={<ZoomOut size={ICON} />} iconOnly onClick={props.onZoomOut} disabled={!canvasReady}>
          Zoom out
        </Button>
        <Button onClick={props.onResetZoom} disabled={!canvasReady} title="Reset zoom to 100%" className="tabular-nums">
          <span className="sr-only">Reset zoom, currently </span>
          {Math.round(props.zoom * 100)}%
        </Button>
        <Button icon={<ZoomIn size={ICON} />} iconOnly onClick={props.onZoomIn} disabled={!canvasReady}>
          Zoom in
        </Button>
        <Button icon={<Maximize size={ICON} />} onClick={props.onFit} disabled={!canvasReady}>
          Fit all
        </Button>
      </Group>
    </div>
  );
}
