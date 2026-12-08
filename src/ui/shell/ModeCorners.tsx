import { HistoryBar, ZoomBar, type HistoryBarProps, type ZoomBarProps } from "./ZoomBar";

/**
 * The bottom corners of a mode (docs/modes-plan.md, Step 1): the zoom bar at the left wired to the mode's own
 * view, undo and redo at the right. They replace the History islands the modes had in their headers.
 */
export function ModeCorners({ zoom, history }: { zoom: ZoomBarProps; history: HistoryBarProps }) {
  return (
    <div
      data-floating-bar=""
      className="pointer-events-none absolute inset-x-0 bottom-0 z-[2] flex items-end justify-between gap-2 p-3"
    >
      <ZoomBar {...zoom} />
      <HistoryBar {...history} />
    </div>
  );
}
