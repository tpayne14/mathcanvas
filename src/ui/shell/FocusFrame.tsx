import { Check } from "lucide-react";
import { useLayoutEffect, useRef, type RefObject } from "react";
import type { CanvasController } from "../../canvas";
import type { ObjectId } from "../../doc/types";
import { Button } from "../base/Button";
import { KeyHint } from "./KeyHint";

/** The Done button's distance from the board's top left corner (pixels). */
export const DONE_INSET = 12;
/** Room the zoom keeps clear along the top for Done (its key height, and the inset above and below it). */
export const DONE_ROOM = 48 + DONE_INSET;

/**
 * What surrounds an object being edited in place (Phase 1, 1.3): the rest of the board dimmed, a press on
 * the dimmed part leaving, and Done in the board's top left corner at every screen size, with a hint beside
 * it. The object itself is left undimmed and takes the pointer: only four strips around it catch presses.
 *
 * It lies over the board (`area`: the board's client box, read each frame) and follows the object as the
 * view animates. Escape is left to the editor, which has its own Escape rules; this only draws and reports.
 */
export function FocusFrame({
  id,
  name,
  canvas,
  onDone,
  compact,
  catchPresses = true,
}: {
  id: ObjectId;
  /** "Quadrilateral ABCD": the hint says "Editing the …". Left out, there is no Done: the editor has its own. */
  name?: string;
  canvas: RefObject<CanvasController | null>;
  onDone(): void;
  /** Phone: the hint is left out. */
  compact?: boolean;
  /** A press on the dimmed board finishes (default). Off, the editor over it takes the press itself. */
  catchPresses?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const strips = useRef<(HTMLDivElement | null)[]>([]);
  const hole = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    let frame = 0;
    const place = () => {
      const el = root.current;
      const board = document.getElementById("canvas-region")?.getBoundingClientRect();
      const box = canvas.current?.screenBounds(id);
      if (el && board && box) {
        el.style.left = `${board.left}px`;
        el.style.top = `${board.top}px`;
        el.style.width = `${board.width}px`;
        el.style.height = `${board.height}px`;
        // The object's box in the board's own coordinates, kept inside it.
        const l = Math.min(Math.max(box.left - board.left, 0), board.width);
        const t = Math.min(Math.max(box.top - board.top, 0), board.height);
        const r = Math.min(Math.max(box.left + box.width - board.left, 0), board.width);
        const b = Math.min(Math.max(box.top + box.height - board.top, 0), board.height);
        const rects = [
          [0, 0, board.width, t],
          [0, b, board.width, board.height - b],
          [0, t, l, b - t],
          [r, t, board.width - r, b - t],
        ] as const;
        rects.forEach(([x, y, w, h], i) => {
          const s = strips.current[i];
          if (s) Object.assign(s.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
        });
        if (hole.current)
          Object.assign(hole.current.style, {
            left: `${l}px`,
            top: `${t}px`,
            width: `${r - l}px`,
            height: `${b - t}px`,
          });
      }
      frame = requestAnimationFrame(place);
    };
    place();
    return () => cancelAnimationFrame(frame);
  }, [canvas, id]);

  return (
    <div ref={root} data-testid="focus-frame" className="pointer-events-none fixed z-0">
      {/* The dim: a shadow thrown outward from the object's box, so the object stays clear. */}
      <div
        ref={hole}
        aria-hidden="true"
        className="absolute"
        style={{ boxShadow: "0 0 0 100vmax color-mix(in srgb, var(--mc-fg) 45%, transparent)" }}
      />
      {[0, 1, 2, 3].map((i) => (
        <div
          key={i}
          ref={(el) => {
            strips.current[i] = el;
          }}
          data-testid="focus-dim"
          aria-hidden="true"
          className={`absolute ${catchPresses ? "pointer-events-auto" : ""}`}
          onPointerDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onDone();
          }}
        />
      ))}
      {name === undefined ? null : (
        <div
          className="pointer-events-none absolute flex items-center gap-3"
          style={{ left: DONE_INSET, top: DONE_INSET }}
        >
          <Button
            variant="primary"
            icon={<Check size={20} />}
            className="pointer-events-auto min-h-(--mc-size-target-key)"
            onClick={onDone}
          >
            Done
          </Button>
          {compact ? null : (
            <KeyHint
              hint={[{ text: `Editing the ${name}` }, { key: "Esc", text: "also goes back" }]}
              className="rounded-md bg-bg px-3 py-1"
            />
          )}
        </div>
      )}
    </div>
  );
}
