import { useEffect, useRef, type CSSProperties } from "react";
import type { ObjectId, Point } from "../../doc/types";
import { LINE_HEIGHT } from "./drawing";

/**
 * Editing text in place on the new board (docs/canvas-plan.md, section 3, step 13): an HTML `textarea` in
 * the board's HTML layer, so it's scaled and moved with the board, in the board's font, over the text it
 * edits (whose own drawing is hidden meanwhile). Enter starts a new line; Escape, Tab or clicking away
 * finishes, as on the Excalidraw board.
 */

export interface TextEdit {
  /** The object being edited, or null for new text. */
  id: ObjectId | null;
  /**
   * "text": a text object, written from its top left; "label": the text in a shape, centered on `at`;
   * "name": a frame's name, one line, its baseline at `at` (Enter finishes it).
   */
  kind: "text" | "label" | "name";
  at: Point;
  fontSize: number;
  color: string;
  /** A shape's text wraps at this width (canvas units). */
  width?: number;
  rotation: number;
  value: string;
  /** What screen readers call the field. */
  name: string;
}

export function TextEditor({ edit, onFinish }: { edit: TextEdit; onFinish(value: string): void }) {
  const field = useRef<HTMLTextAreaElement>(null);
  const done = useRef(false);
  useEffect(() => {
    const el = field.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    // Editing what's there puts the caret at its end.
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);
  const finish = () => {
    if (done.current || !field.current) return;
    done.current = true;
    onFinish(field.current.value);
  };
  const style: CSSProperties = {
    left: edit.at.x,
    top: edit.at.y,
    fontSize: edit.fontSize,
    lineHeight: LINE_HEIGHT,
    color: edit.color,
    ...(edit.kind === "label"
      ? { width: edit.width, textAlign: "center", transform: `translate(-50%, -50%) rotate(${edit.rotation}deg)` }
      : edit.kind === "name"
        ? { transform: "translateY(-100%)", whiteSpace: "nowrap" }
        : edit.rotation
          ? { transform: `rotate(${edit.rotation}deg)`, transformOrigin: "0 0" }
          : {}),
  };
  return (
    <textarea
      ref={field}
      className="mc-text-editor"
      data-kind={edit.kind}
      data-editing-id={edit.id ?? ""}
      aria-label={edit.name}
      defaultValue={edit.value}
      rows={1}
      spellCheck
      style={style}
      onBlur={finish}
      onKeyDown={(e) => {
        if (edit.kind === "name" && e.key === "Enter") {
          e.preventDefault();
          e.stopPropagation();
          finish();
          return;
        }
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          finish();
        }
      }}
    />
  );
}
