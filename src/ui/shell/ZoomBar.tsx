import { useEffect, useRef, type ReactNode } from "react";
import { Fullscreen, Maximize2, Minimize2, Redo2, Undo2, ZoomIn, ZoomOut } from "lucide-react";
import { Button, ButtonGroup } from "../base";
import { ISLAND } from "../base/styles";
import { useCanvasZoom } from "../canvasZoom";
import { useFullscreen } from "../useFullscreen";
import { zoomLabel } from "./zoomLabel";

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
  /** One above the other: half the width, where there is little of it (a mode with large text). */
  stacked?: boolean;
  canUndo: boolean;
  canRedo: boolean;
  undoLabel?: string;
  redoLabel?: string;
  onUndo(): void;
  onRedo(): void;
  /** The board can't be changed here: no undo and redo. */
  looking?: boolean;
  /** The page bar, in the same island, after undo and redo. */
  pages?: ReactNode;
}

/** The zoom as a percentage: the only part of the app redrawn as the board zooms. */
function ZoomPercent({ own }: { own?: number }) {
  const zoom = useCanvasZoom((s) => s.zoom);
  const { shown, full } = zoomLabel(own ?? zoom);
  return (
    <>
      <span className="sr-only">Reset zoom, currently {full}</span>
      <span aria-hidden="true">{shown}</span>
    </>
  );
}

/** Each zoom button floats on its own over the board (no shared box): it takes the pointer and has its own shadow. */
const FLOAT = "mc-float pointer-events-auto shadow-(--mc-shadow-sm)";

/**
 * Zoom (+ / % / − and Fit all) and Full screen, a column at the bottom left of the board, standing to leave room.
 * No container (the owner, 17 December 2026, T8): each button floats in the same place, and the percentage is the
 * same width as the rest.
 */
export function ZoomBar(props: ZoomBarProps) {
  const { canvasReady } = props;
  const fullscreen = useFullscreen();
  const zoom = useCanvasZoom((s) => s.zoom);
  return (
    <ButtonGroup label="Zoom" orientation="vertical" className="pointer-events-none">
      <Button
        iconOnly
        icon={<ZoomIn size={20} />}
        aria-label="Zoom in"
        className={FLOAT}
        onClick={props.onZoomIn}
        disabled={!canvasReady}
      />
      <Button
        onClick={props.onResetZoom}
        disabled={!canvasReady}
        title={`Reset zoom to 100% (now ${zoomLabel(props.percent ?? zoom).full})`}
        data-testid="zoom-percent"
        className={`${FLOAT} w-(--mc-size-target) min-w-(--mc-size-target) px-1 text-(length:--mc-text-sm)! tabular-nums`}
      >
        <ZoomPercent own={props.percent} />
      </Button>
      <Button
        iconOnly
        icon={<ZoomOut size={20} />}
        aria-label="Zoom out"
        className={FLOAT}
        onClick={props.onZoomOut}
        disabled={!canvasReady}
      />
      {props.onFit ? (
        <Button
          iconOnly
          icon={<Fullscreen size={20} />}
          aria-label="Fit all"
          tooltip="Fit everything on the board in view"
          className={FLOAT}
          onClick={props.onFit}
          disabled={!canvasReady}
        />
      ) : null}
      {fullscreen.supported ? (
        <Button
          iconOnly
          icon={fullscreen.on ? <Minimize2 size={20} /> : <Maximize2 size={20} />}
          aria-label={fullscreen.on ? "Leave full screen" : "Full screen"}
          aria-pressed={fullscreen.on}
          data-testid="fullscreen"
          className={FLOAT}
          onClick={fullscreen.toggle}
        />
      ) : null}
    </ButtonGroup>
  );
}

/**
 * Undo and redo, side by side at the bottom right of the board, and after them, when given, the page bar: one row (the
 * owner, 1 January 2027: an efficient use of space, in a logical place), whatever the number of pages. New page is last
 * and at the window's edge, so it is never pulled from under the finger pressing it. Only a window narrower than the
 * row, with large text, puts undo and redo above.
 */
export function HistoryBar(props: HistoryBarProps) {
  const island = useRef<HTMLDivElement>(null);
  const hasPages = props.pages !== undefined;
  // Tells the floating Board panel where this island's top edge is (`--mc-island-top`, px from the top of the
  // window), so the panel stops a gap above it at every size.
  useEffect(() => {
    const el = island.current;
    if (!el || !hasPages) return;
    const root = document.documentElement;
    const measure = () => root.style.setProperty("--mc-island-top", `${Math.round(el.getBoundingClientRect().top)}px`);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    watch.observe(root);
    // The island moves without changing size when the corners go above the dock: the whole bottom bar grows then.
    const bar = el.closest('[data-canvas-bar="bottom"]');
    if (bar) watch.observe(bar);
    window.addEventListener("resize", measure);
    return () => {
      watch.disconnect();
      window.removeEventListener("resize", measure);
      root.style.removeProperty("--mc-island-top");
    };
  }, [hasPages]);
  return (
    <div
      ref={island}
      data-testid="history-island"
      className={`${ISLAND} max-w-[calc(100vw-1.625rem)] flex-wrap justify-end`}
    >
      {props.looking ? null : (
        <ButtonGroup
          label="History"
          orientation={props.stacked ? "vertical" : "horizontal"}
          className="flex-auto [&>button]:flex-auto"
        >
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
      )}
      {props.pages && !props.looking ? (
        <span aria-hidden="true" className="mx-0.5 my-1.5 w-px shrink-0 self-stretch bg-line" />
      ) : null}
      {props.pages}
    </div>
  );
}
