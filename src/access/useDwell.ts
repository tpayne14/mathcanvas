import { useEffect, useRef, type RefObject } from "react";
import type { CanvasController } from "../canvas";
import { useSettings } from "../settings/settings";
import { startDwell } from "./dwell";

/**
 * Turns dwell to click on while the Dwell setting is on (Settings → Drawing). The board is reached through its
 * controller, to select what the pointer rests on; `select` is the workspace's own selection.
 */
export function useDwell(canvas: RefObject<CanvasController | null>, select: (id: string) => void): void {
  const on = useSettings((s) => s.dwell);
  const selectRef = useRef(select);
  useEffect(() => {
    selectRef.current = select;
  }, [select]);
  useEffect(() => {
    if (!on) return;
    const dwell = startDwell({
      ms: () => useSettings.getState().dwellMs,
      board: {
        objectAt: (x, y) => canvas.current?.objectAt(x, y) ?? null,
        screenBounds: (id) => canvas.current?.screenBounds(id) ?? null,
        select: (id) => selectRef.current(id),
      },
    });
    return () => dwell.stop();
  }, [on, canvas]);
}
