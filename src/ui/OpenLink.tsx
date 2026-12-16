import { Tooltip } from "./base";
import { ExternalLink } from "lucide-react";
import { useLayoutEffect, useRef, type RefObject } from "react";
import type { CanvasController } from "../canvas";
import { linkName } from "../doc/links";
import type { ObjectId } from "../doc/types";

/** Its height on screen, in pixels. */
const HEIGHT = 32;
/** How far right of the object's corner it sits, clear of the corner's resize handle. */
const OFFSET = 14;

/**
 * "↗ example.com" beside a selected object that links somewhere: tapping it
 * opens the link in a new tab. Excalidraw draws its own link icon beside a
 * linked object only while it isn't selected; this takes its place once it is,
 * just past its top-right corner, following it as it's dragged, resized or the
 * board moves. The details panel's Open link is the keyboard's way to the
 * same link, so this isn't in the tab order.
 */
export function OpenLink({
  id,
  link,
  canvas,
}: {
  id: ObjectId;
  link: string;
  canvas: RefObject<CanvasController | null>;
}) {
  const anchor = useRef<HTMLAnchorElement>(null);

  useLayoutEffect(() => {
    let frame = 0;
    const place = () => {
      const el = anchor.current;
      const box = canvas.current?.screenBounds(id);
      if (el) {
        el.style.visibility = box ? "visible" : "hidden";
        if (box) {
          const left = Math.round(box.left + box.width + OFFSET);
          const top = Math.round(box.top - HEIGHT / 2);
          el.style.transform = `translate(${left}px, ${top}px)`;
        }
      }
      frame = requestAnimationFrame(place);
    };
    place();
    return () => cancelAnimationFrame(frame);
  }, [canvas, id]);

  const name = linkName(link);
  return (
    <Tooltip label={`Open ${name} in a new tab (or Ctrl + click the object)`}>
      <a
        ref={anchor}
        href={link}
        target="_blank"
        rel="noopener noreferrer"
        tabIndex={-1}
        data-testid="board-link"
        aria-label={`Open ${name} (opens in a new tab)`}
        className="fixed top-0 left-0 z-[6] flex max-w-72 items-center gap-1.5 rounded-md border border-border bg-bg px-2 text-sm font-semibold text-[#1971c2] underline shadow-sm hover:bg-surface-2"
        style={{ height: HEIGHT, visibility: "hidden" }}
      >
        <ExternalLink size={16} strokeWidth={2.5} aria-hidden="true" className="shrink-0" />
        <span className="truncate">{name}</span>
      </a>
    </Tooltip>
  );
}
