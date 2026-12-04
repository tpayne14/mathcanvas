import { Maximize, Redo2, Undo2, ZoomIn, ZoomOut } from "lucide-react";
import { Button, ButtonGroup } from "../base";
import { useCanvasZoom } from "../canvasZoom";

export interface ZoomBarProps {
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

/** Zoom (− / % / + and fit) and undo and redo, at the bottom left of the board. */
export function ZoomBar(props: ZoomBarProps) {
  const { canvasReady } = props;
  return (
    <>
      <ButtonGroup label="Zoom" className="pointer-events-auto rounded-lg border-2 border-border bg-bg p-1 shadow-md">
        <Button
          iconOnly
          icon={<ZoomOut size={20} />}
          aria-label="Zoom out"
          onClick={props.onZoomOut}
          disabled={!canvasReady}
        />
        <Button onClick={props.onResetZoom} disabled={!canvasReady} title="Reset zoom to 100%" className="tabular-nums">
          <span className="sr-only">Reset zoom, currently </span>
          <ZoomPercent />
        </Button>
        <Button
          iconOnly
          icon={<ZoomIn size={20} />}
          aria-label="Zoom in"
          onClick={props.onZoomIn}
          disabled={!canvasReady}
        />
        <Button
          iconOnly
          icon={<Maximize size={20} />}
          aria-label="Fit all"
          onClick={props.onFit}
          disabled={!canvasReady}
          title="Fit everything on the board in view"
        />
      </ButtonGroup>
      <ButtonGroup
        label="History"
        className="pointer-events-auto rounded-lg border-2 border-border bg-bg p-1 shadow-md"
      >
        <Button
          iconOnly
          icon={<Undo2 size={20} />}
          aria-label="Undo"
          onClick={props.onUndo}
          disabled={!props.canUndo}
          aria-keyshortcuts="Control+Z"
          title={props.undoLabel ? `Undo: ${props.undoLabel} (Ctrl+Z)` : "Undo (Ctrl+Z)"}
        />
        <Button
          iconOnly
          icon={<Redo2 size={20} />}
          aria-label="Redo"
          onClick={props.onRedo}
          disabled={!props.canRedo}
          aria-keyshortcuts="Control+Y Control+Shift+Z"
          title={props.redoLabel ? `Redo: ${props.redoLabel} (Ctrl+Y)` : "Redo (Ctrl+Y)"}
        />
      </ButtonGroup>
    </>
  );
}
