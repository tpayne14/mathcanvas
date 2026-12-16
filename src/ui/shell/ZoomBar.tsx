import { Fullscreen, Maximize, Minimize, Redo2, Undo2, ZoomIn, ZoomOut } from "lucide-react";
import { Button, ButtonGroup } from "../base";
import { ISLAND } from "../base/styles";
import { useCanvasZoom } from "../canvasZoom";
import { useFullscreen } from "../useFullscreen";

export interface ZoomBarProps {
  canvasReady: boolean;
  onZoomIn(): void;
  onZoomOut(): void;
  onResetZoom(): void;
  /** Left out in a mode, which has no "fit all". */
  onFit?(): void;
  /** A mode's own zoom, as a fraction (1 = 100%). Left out, the board's zoom shows. */
  percent?: number;
}

export interface HistoryBarProps {
  canUndo: boolean;
  canRedo: boolean;
  undoLabel?: string;
  redoLabel?: string;
  onUndo(): void;
  onRedo(): void;
}

/** The zoom as a percentage: the only part of the app redrawn as the board zooms. */
function ZoomPercent({ own }: { own?: number }) {
  const zoom = useCanvasZoom((s) => s.zoom);
  return <>{Math.round((own ?? zoom) * 100)}%</>;
}

/** Zoom (+ / % / − and Fit all) and Full screen, a column at the bottom left of the board, standing to leave room. */
export function ZoomBar(props: ZoomBarProps) {
  const { canvasReady } = props;
  const fullscreen = useFullscreen();
  return (
    <ButtonGroup label="Zoom" orientation="vertical" className={ISLAND}>
      <Button
        iconOnly
        icon={<ZoomIn size={20} />}
        aria-label="Zoom in"
        onClick={props.onZoomIn}
        disabled={!canvasReady}
      />
      <Button
        onClick={props.onResetZoom}
        disabled={!canvasReady}
        title="Reset zoom to 100%"
        className="px-2 tabular-nums"
      >
        <span className="sr-only">Reset zoom, currently </span>
        <ZoomPercent own={props.percent} />
      </Button>
      <Button
        iconOnly
        icon={<ZoomOut size={20} />}
        aria-label="Zoom out"
        onClick={props.onZoomOut}
        disabled={!canvasReady}
      />
      {props.onFit ? (
        <Button
          iconOnly
          icon={<Maximize size={20} />}
          aria-label="Fit all"
          tooltip="Fit everything on the board in view"
          onClick={props.onFit}
          disabled={!canvasReady}
        />
      ) : null}
      {fullscreen.supported ? (
        <Button
          iconOnly
          icon={fullscreen.on ? <Minimize size={20} /> : <Fullscreen size={20} />}
          aria-label={fullscreen.on ? "Leave full screen" : "Full screen"}
          aria-pressed={fullscreen.on}
          data-testid="fullscreen"
          onClick={fullscreen.toggle}
        />
      ) : null}
    </ButtonGroup>
  );
}

/** Undo and redo, a column at the bottom right of the board. */
export function HistoryBar(props: HistoryBarProps) {
  return (
    <ButtonGroup label="History" orientation="vertical" className={ISLAND}>
      <Button
        iconOnly
        icon={<Undo2 size={20} />}
        aria-label="Undo"
        tooltip={props.undoLabel ? `Undo: ${props.undoLabel}` : "Undo"}
        shortcut="Ctrl + Z"
        onClick={props.onUndo}
        disabled={!props.canUndo}
        aria-keyshortcuts="Control+Z"
      />
      <Button
        iconOnly
        icon={<Redo2 size={20} />}
        aria-label="Redo"
        tooltip={props.redoLabel ? `Redo: ${props.redoLabel}` : "Redo"}
        shortcut="Ctrl + Y"
        onClick={props.onRedo}
        disabled={!props.canRedo}
        aria-keyshortcuts="Control+Y Control+Shift+Z"
      />
    </ButtonGroup>
  );
}
