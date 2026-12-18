import { Square, Volume2 } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type RefObject } from "react";
import type { CanvasController } from "../../canvas";
import { clipIdFor } from "../../canvas/svg/drawing";
import { MatArea, TileHatch, TilePieces } from "../../canvas/svg/tileDrawing";
import { FOCUS_MS } from "../../canvas/svg/viewport";
import type { WorkspaceActions } from "../../doc/actions";
import { displayName } from "../../doc/naming";
import { matText } from "../../doc/tiles";
import type { Tiles } from "../../doc/types";
import { useMediaQuery } from "../../settings/settings";
import { setModeCommands, type ModeCommands } from "../../voice/voice";
import { Button } from "../base";
import { FocusFrame } from "../shell/FocusFrame";
import { KeyHint } from "../shell/KeyHint";
import { ModeCorners } from "../shell/ModeCorners";
import { ModeTop } from "../shell/ModeTop";
import { useDrawerInset } from "../shell/useDrawerInset";
import { ReadingStrip } from "../ReadingStrip";
import { VoiceButton, VoiceStrip } from "../VoiceControls";
import { hintFor } from "../hints";

/** Room around the enlarged mat, in pixels. */
const MARGIN = 16;

export interface TileModeProps {
  mat: Tiles;
  actions: WorkspaceActions;
  /** The board is dark: the mat is drawn inverted, as on the board. */
  dark: boolean;
  onClose(): void;
  /** The board it's open over: it zooms to this mat, dims the rest and goes back when closed. */
  canvas: RefObject<CanvasController | null>;
  read: { supported: boolean; speaking: boolean; read(): void; stop(): void };
  history: { canUndo: boolean; canRedo: boolean; undoLabel?: string; redoLabel?: string };
}

/**
 * The tile mode (roadmap 2.26, Track O): a mat enlarged to fill the board area, modelled on Interactive graphing
 * (top line with Done, the key hint and voice; the dock and corners below). Done or Escape goes back to the board with
 * the mat looking as it was left.
 */
export function TileMode({ mat, actions, dark, onClose, canvas, read, history }: TileModeProps) {
  const titleId = useId();
  const drawerInset = useDrawerInset();
  const phone = useMediaQuery("(width < 48rem)");
  const name = displayName(mat);
  const stage = useRef<HTMLDivElement>(null);
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 });
  const [settled, setSettled] = useState(() => document.documentElement.dataset.motion === "reduce");
  const [zoom, setZoom] = useState(1);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(true), FOCUS_MS + 60);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const measure = () => setStageSize({ width: el.offsetWidth, height: el.offsetHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // The board zooms to this mat so it lies under its card, and goes back when this closes.
  useEffect(() => {
    const board = document.getElementById("canvas-region")?.getBoundingClientRect();
    const area = stage.current?.getBoundingClientRect();
    if (!board || !area || !stageSize.width) return;
    canvas.current?.zoomToObject(mat.id, {
      margin: {
        left: area.left - board.left + MARGIN,
        right: board.right - area.right + MARGIN,
        top: area.top - board.top + MARGIN,
        bottom: board.bottom - area.bottom + MARGIN,
      },
    });
  }, [canvas, mat.id, stageSize.width, stageSize.height]);
  useEffect(
    () => () => {
      canvas.current?.restoreView();
    },
    [canvas],
  );

  const fit = Math.max(
    0.1,
    Math.min((stageSize.width - 2 * MARGIN) / mat.size.width, (stageSize.height - 2 * MARGIN) / mat.size.height),
  );
  const scale = fit * zoom;
  const hatch = useMemo(() => clipIdFor(`tile-mode-${mat.id}`), [mat.id]);

  // Escape goes back to the board, wherever the focus is (the command box and voice strip keep their own Escape).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (e.target instanceof Element && e.target.closest("[data-keeps-escape]")) return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  // What's said while it's open is its own: "done", "undo".
  const voice = useRef<ModeCommands>(() => null);
  useEffect(() => {
    voice.current = (alternatives) => {
      const text =
        alternatives[0]
          ?.trim()
          .toLowerCase()
          .replace(/[.!?]+$/, "") ?? "";
      if (/^(done|close|finish|go back)$/.test(text)) {
        onClose();
        return { ok: true, message: `Closed the tile mode for ${name}`, announce: true };
      }
      return null;
    };
  });
  useEffect(() => {
    setModeCommands((alternatives) => voice.current(alternatives), true);
    return () => setModeCommands(null);
  }, []);

  const hint = hintFor({ kind: "mode", mode: "tiles" })!;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-testid="tile-mode"
      data-keeps-editing=""
      className="absolute inset-y-0 start-0 z-(--mc-z-dialog) flex flex-col text-fg"
      style={{ right: drawerInset }}
    >
      <FocusFrame id={mat.id} canvas={canvas} onDone={onClose} catchPresses={false} />
      <ModeTop
        titleId={titleId}
        heading={
          <>
            Tile mode: {name}
            <span> (Escape also goes back)</span>
          </>
        }
        name={name}
        onDone={onClose}
        doneProps={{ "data-tiles-done": "" }}
        phone={phone}
        hint={
          <div className="flex flex-col items-center gap-0.5">
            <p
              data-testid="tile-sum"
              className="text-(length:--mc-text-base) font-bold text-fg"
              aria-label={`The tiles say ${matText(mat)}`}
            >
              {matText(mat)}
            </p>
            <KeyHint hint={hint} testId="tiles-hint" />
          </div>
        }
        actionsLabel="Read aloud and voice"
        actions={
          <>
            <VoiceButton compact />
            {read.supported ? (
              read.speaking ? (
                <Button iconOnly variant="quiet" icon={<Square size={18} />} aria-label="Stop" onClick={read.stop} />
              ) : (
                <Button
                  iconOnly
                  variant="quiet"
                  icon={<Volume2 size={20} />}
                  aria-label="Read tiles"
                  tooltip="Read the tiles aloud"
                  onClick={read.read}
                />
              )
            ) : null}
          </>
        }
      />
      <div className="flex flex-col gap-1 empty:hidden">
        <ReadingStrip />
      </div>
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
        <VoiceStrip className="absolute inset-x-0 bottom-0 z-10 pb-2" />
        <div
          ref={stage}
          className="relative min-h-0 min-w-0 flex-1 overflow-auto"
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <div
            className="relative mx-auto transition-opacity duration-300"
            style={{
              opacity: settled ? 1 : 0,
              width: mat.size.width * scale,
              height: mat.size.height * scale,
              marginTop: Math.max(MARGIN, (stageSize.height - mat.size.height * scale) / 2),
            }}
          >
            <div
              data-testid="tile-card"
              className={`rounded-md bg-white shadow-md ${dark ? "mc-embed-dark" : ""}`}
              style={{ width: mat.size.width * scale, height: mat.size.height * scale, color: "#1e1e1e" }}
            >
              <svg
                width={mat.size.width * scale}
                height={mat.size.height * scale}
                viewBox={`0 0 ${mat.size.width} ${mat.size.height}`}
                role="img"
                aria-label={`${name}: ${matText(mat)}`}
                data-testid="tile-mat"
                className="block"
              >
                <defs>
                  <TileHatch id={hatch} stroke={mat.style.stroke} />
                </defs>
                <MatArea
                  mat={mat}
                  unit={mat.unit}
                  width={mat.size.width}
                  height={mat.size.height}
                  stroke={mat.style.stroke}
                />
                <TilePieces
                  pieces={mat.pieces}
                  unit={mat.unit}
                  variable={mat.variable}
                  stroke={mat.style.stroke}
                  hatchId={hatch}
                  minFont={14 / scale}
                />
              </svg>
            </div>
          </div>
        </div>
        <ModeCorners
          zoom={{
            canvasReady: true,
            percent: scale,
            onZoomIn: () => setZoom((z) => Math.min(4, z * 1.25)),
            onZoomOut: () => setZoom((z) => Math.max(0.5, z / 1.25)),
            onResetZoom: () => setZoom(1),
          }}
          history={{
            canUndo: history.canUndo,
            canRedo: history.canRedo,
            undoLabel: history.undoLabel,
            redoLabel: history.redoLabel,
            onUndo: () => actions.undo(),
            onRedo: () => actions.redo(),
          }}
        />
      </div>
    </div>
  );
}
