import { Tooltip } from "./base";
import { ExternalLink } from "lucide-react";
import { useLayoutEffect, useRef, type RefObject } from "react";
import type { CanvasController } from "../canvas";
import type { ObjectId } from "../doc/types";

/** The button's size on screen, in pixels. */
const SIZE = 30;
/** How far right of the object's corner it sits, clear of the corner's resize handle. */
const OFFSET = 14;

/**
 * The small blue box-and-arrow beside a selected equation or graph, which
 * opens its details. Excalidraw would draw it beside every equation and graph
 * that isn't selected (see scripts/excalidraw-link-icon.ts); here it shows
 * only on the one that is, just past its top-right corner, following it as it's
 * dragged, resized or the board moves. The outline and details panel are the
 * keyboard's way to the same place, so it isn't in the tab order.
 */
export function LinkIcon({
  id,
  name,
  canvas,
  onOpen,
}: {
  id: ObjectId;
  name: string;
  canvas: RefObject<CanvasController | null>;
  onOpen(): void;
}) {
  const button = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    let frame = 0;
    const place = () => {
      const el = button.current;
      const box = canvas.current?.screenBounds(id);
      if (el) {
        el.style.visibility = box ? "visible" : "hidden";
        if (box) {
          const left = Math.round(box.left + box.width + OFFSET);
          const top = Math.round(box.top - SIZE / 2);
          el.style.transform = `translate(${left}px, ${top}px)`;
        }
      }
      frame = requestAnimationFrame(place);
    };
    place();
    return () => cancelAnimationFrame(frame);
  }, [canvas, id]);

  return (
    <Tooltip label={"Show its details"}>
      <button
        ref={button}
        type="button"
        tabIndex={-1}
        data-testid="link-icon"
        aria-label={`Details of ${name}`}
        onClick={onOpen}
        className="fixed top-0 left-0 z-[6] flex items-center justify-center rounded-md border border-border bg-bg text-[#1971c2] shadow-sm hover:bg-surface-2"
        style={{ width: SIZE, height: SIZE, visibility: "hidden" }}
      >
        <ExternalLink size={18} strokeWidth={2.5} aria-hidden="true" />
      </button>
    </Tooltip>
  );
}
