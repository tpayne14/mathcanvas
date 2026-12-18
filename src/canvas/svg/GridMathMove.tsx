import { useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Check, GripVertical, Trash2, X } from "lucide-react";
import { boxPlace, gridMathSize, layoutOf, type CellRef } from "../../doc/gridMath";
import type { DropSpot } from "../../doc/gridMoves";
import type { GridMath, Point } from "../../doc/types";
import { fontSizeOf } from "../../doc/gridMath";
import { CellContent } from "./gridMathView";

/**
 * Moving a term in a block of grid math (Track P step P4): what is drawn while a term is dragged or picked up (in the
 * chrome layer, which the dark theme leaves alone, so it uses the theme's tokens), and the small bar under the block
 * whose buttons do everything a drag does with no pointer (a key, a switch or dwell presses them).
 */

/** The place a term would go: a thick bar with a marker at its top between two boxes, or a thick dashed outline on a box. */
export function GridMathSpot({ obj, spot }: { obj: GridMath; spot: DropSpot }) {
  const layout = layoutOf(obj);
  const row = layout.rows[spot.row];
  if (!row) return null;
  const transform = `translate(${obj.position.x} ${obj.position.y})`;
  if (spot.kind === "swap") {
    const cell = row.cells[spot.index];
    if (!cell) return null;
    return (
      <g transform={transform} className="mc-grid-chrome" aria-hidden="true">
        <rect
          className="mc-grid-spot-swap"
          data-testid="grid-drop-spot"
          data-spot="swap"
          x={cell.x}
          y={row.y}
          width={cell.width}
          height={row.height}
        />
      </g>
    );
  }
  const x = row.cells[spot.index]?.x ?? row.cells.reduce((n, c) => n + c.width, 0);
  return (
    <g transform={transform} className="mc-grid-chrome" aria-hidden="true">
      <line
        className="mc-grid-spot-insert"
        data-testid="grid-drop-spot"
        data-spot="insert"
        x1={x}
        x2={x}
        y1={row.y}
        y2={row.y + row.height}
      />
      <polygon
        className="mc-grid-spot-marker"
        points={`${x - 9},${row.y - 2} ${x + 9},${row.y - 2} ${x},${row.y + 12}`}
      />
    </g>
  );
}

/** The term being moved, outlined with a dashed line where it is (and shaded), so it is clear which one it is. */
export function GridMathSource({ obj, from }: { obj: GridMath; from: CellRef }) {
  const place = boxPlace(obj, from);
  return (
    <g transform={`translate(${obj.position.x} ${obj.position.y})`} className="mc-grid-chrome" aria-hidden="true">
      <rect
        className="mc-grid-source"
        data-testid="grid-source-box"
        x={place.x}
        y={place.y}
        width={place.width}
        height={place.height}
      />
    </g>
  );
}

/** The term being dragged, following the pointer in a box of its own just below and beside it (so the place it would go stays in view). */
export function GridMathGhost({ block, from, at }: { block: GridMath; from: CellRef; at: Point }) {
  const cell = block.gridRows[from.row]?.cells[from.index];
  if (!cell) return null;
  const place = boxPlace(block, from);
  return (
    <div
      className="mc-grid-ghost"
      data-testid="grid-drag-ghost"
      aria-hidden="true"
      style={{ left: at.x + 8, top: at.y + 8, width: place.width, height: place.height }}
    >
      <CellContent cell={cell} font={fontSizeOf(block.box)} color="var(--mc-fg)" palette={null} />
    </div>
  );
}

export interface GridMathToolsProps {
  block: GridMath;
  /** Writing: Move term and Delete box. Choosing: which term to pick up. Placing: where it goes. */
  mode: "writing" | "choose" | "place";
  /** Said at the left in the carrying modes: "Moving 3: between plus and 7". */
  status?: string;
  /** Writing: the current box has nothing written, so there is nothing to move. */
  empty?: boolean;
  onPickUp?(): void;
  onDeleteBox?(): void;
  onPreviousTerm?(): void;
  onNextTerm?(): void;
  onPreviousSpot?(): void;
  onNextSpot?(): void;
  onPlace?(): void;
  onCancel?(): void;
}

function Tool({
  label,
  icon,
  onClick,
  disabled,
  primary,
  testId,
  focusWhenShown,
}: {
  label: string;
  icon: ReactNode;
  onClick?(): void;
  disabled?: boolean;
  primary?: boolean;
  testId: string;
  focusWhenShown?: boolean;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (focusWhenShown) ref.current?.focus({ preventScroll: true });
  }, [focusWhenShown]);
  return (
    <button
      ref={ref}
      type="button"
      className="mc-grid-tool"
      data-primary={primary ? "" : undefined}
      data-testid={testId}
      aria-disabled={disabled || undefined}
      // The press keeps the focus where it was until the click, so the box's field is not closed by it.
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => {
        if (!disabled) onClick?.();
      }}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

/**
 * The small bar under a block: counter-scaled so its buttons are the same size on the screen at any zoom. Left and Up
 * go back and Right and Down go on, Escape cancels; Enter and Space press the focused button.
 */
export function GridMathTools(props: GridMathToolsProps) {
  const { block, mode, status } = props;
  const size = gridMathSize(block);
  const key = (e: KeyboardEvent) => {
    if (mode === "writing") return;
    const step = (go?: () => void) => {
      e.preventDefault();
      e.stopPropagation();
      go?.();
    };
    if (e.key === "Escape") step(props.onCancel);
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp")
      step(mode === "place" ? props.onPreviousSpot : props.onPreviousTerm);
    else if (e.key === "ArrowRight" || e.key === "ArrowDown")
      step(mode === "place" ? props.onNextSpot : props.onNextTerm);
  };
  return (
    <div
      className="mc-grid-tools"
      data-grid-tools=""
      data-testid="grid-tools"
      data-mode={mode}
      style={{ left: block.position.x, top: block.position.y + size.height }}
    >
      <div
        role="toolbar"
        aria-label="Grid math box tools"
        data-floating-bar=""
        className="mc-grid-toolbar"
        onKeyDown={key}
      >
        {mode !== "writing" && status ? (
          <p className="mc-grid-status" data-testid="grid-move-status">
            {status}
          </p>
        ) : null}
        {mode === "writing" ? (
          <>
            <Tool
              label="Move term"
              icon={<GripVertical size={18} aria-hidden="true" />}
              onClick={props.onPickUp}
              disabled={props.empty}
              testId="grid-pick-up"
            />
            <Tool
              label="Delete box"
              icon={<Trash2 size={18} aria-hidden="true" />}
              onClick={props.onDeleteBox}
              testId="grid-delete-box"
            />
          </>
        ) : mode === "choose" ? (
          <>
            <Tool
              label="Pick up"
              icon={<Check size={18} aria-hidden="true" />}
              onClick={props.onPickUp}
              primary
              focusWhenShown
              testId="grid-pick-up"
            />
            <Tool
              label="Previous term"
              icon={<ArrowLeft size={18} aria-hidden="true" />}
              onClick={props.onPreviousTerm}
              testId="grid-previous-term"
            />
            <Tool
              label="Next term"
              icon={<ArrowRight size={18} aria-hidden="true" />}
              onClick={props.onNextTerm}
              testId="grid-next-term"
            />
            <Tool
              label="Cancel"
              icon={<X size={18} aria-hidden="true" />}
              onClick={props.onCancel}
              testId="grid-cancel-move"
            />
          </>
        ) : (
          <>
            <Tool
              label="Place here"
              icon={<Check size={18} aria-hidden="true" />}
              onClick={props.onPlace}
              primary
              focusWhenShown
              testId="grid-place"
            />
            <Tool
              label="Previous spot"
              icon={<ArrowLeft size={18} aria-hidden="true" />}
              onClick={props.onPreviousSpot}
              testId="grid-previous-spot"
            />
            <Tool
              label="Next spot"
              icon={<ArrowRight size={18} aria-hidden="true" />}
              onClick={props.onNextSpot}
              testId="grid-next-spot"
            />
            <Tool
              label="Cancel"
              icon={<X size={18} aria-hidden="true" />}
              onClick={props.onCancel}
              testId="grid-cancel-move"
            />
          </>
        )}
      </div>
    </div>
  );
}
