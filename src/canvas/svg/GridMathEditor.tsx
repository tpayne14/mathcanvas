import type { MathfieldElement } from "mathlive";
import { useEffect, useLayoutEffect, useRef } from "react";
import "../../math/mathlive-setup";
import { plainLetters } from "../../math/mathlive-setup";
import { focusField } from "../../ui/focusField";
import { bigKeyboardChosen } from "../../ui/math/keyboardPolicy";
import { onVirtualReturn } from "../../ui/math/virtualReturn";
import {
  boxPlace,
  cellOf,
  fontSizeOf,
  nextCell,
  previousCell,
  verticalCell,
  withContent,
  type CellRef,
} from "../../doc/gridMath";
import type { GridMath } from "../../doc/types";
import { setGridEditing } from "./gridEditing";

/**
 * Writing in a block of grid math in place (Track P): one MathLive field laid over the current box, in the board's HTML
 * layer so it moves and zooms with the board. What is typed goes into the block at once (one checked command, as a table
 * cell does), so Ctrl + Z undoes it while still writing. Tab and Shift + Tab, and the arrow keys at the edge of a box,
 * move from box to box; Escape or clicking away finishes. The key hint is shown at the top of the screen
 * (src/ui/hints.ts), not here.
 */

export interface GridMathEditorProps {
  /** The block as it is now (or, for one not yet on the board, as it would be). */
  block: GridMath;
  at: CellRef;
  /** The block changed: `coalesce` joins a run of typing in one box into one undo step. */
  onChange(next: GridMath, coalesce: string): boolean;
  onMove(to: CellRef): void;
  /** `byKeyboard`: finished with the keyboard, so the focus goes back to the board. */
  onFinish(byKeyboard: boolean): void;
}

export function GridMathEditor(props: GridMathEditorProps) {
  const { block, at } = props;
  const field = useRef<MathfieldElement | null>(null);
  const latest = useRef(props);
  useLayoutEffect(() => {
    latest.current = props;
  });
  const finished = useRef(false);
  // The block as the last keystroke left it: the board may not have drawn it yet when the next one arrives.
  const working = useRef(block);
  useLayoutEffect(() => {
    working.current = block;
  }, [block]);
  // The box being written in, kept as soon as it changes (a key typed straight after Tab goes in the new box, before
  // the board has drawn it).
  const where = useRef(at);
  const { row: atRow, index: atIndex } = at;
  useLayoutEffect(() => {
    where.current = { row: atRow, index: atIndex };
  }, [atRow, atIndex]);
  const cell = cellOf(block, at.row, at.index);
  const cellKey = cell?.id ?? `end-${at.row}-${at.index}`;
  const place = boxPlace(block, at);
  const font = fontSizeOf(block.box);

  // The field shows the box it is over: when it moves to another box, that box's writing, the caret at its end.
  useEffect(() => {
    const el = field.current;
    if (!el) return;
    const text = cell?.kind === "math" ? cell.content : "";
    if (el.value !== text) el.value = text;
    el.position = el.lastOffset;
    setGridEditing(block.id, at.row, at.index, cell?.id ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the box changes
  }, [cellKey]);
  // What is writing here, said to the chrome layer (for the outline) and the block (to hide this box's own writing).
  useEffect(() => () => setGridEditing(null), []);

  useEffect(() => {
    const el = field.current;
    if (!el) return;
    plainLetters(el);
    el.mathVirtualKeyboardPolicy = bigKeyboardChosen() ? "manual" : "auto";
    const current = () => latest.current;
    const onInput = () => {
      const a = where.current;
      const b = working.current;
      const next = withContent(b, a.row, a.index, "math", el.value);
      if (next === b) return;
      const c = cellOf(next, a.row, a.index);
      if (current().onChange(next, `grid:${b.id}:${c?.id ?? "new"}`)) working.current = next;
      else {
        // Refused (no room): the box goes back to what it held.
        el.value = cellOf(b, a.row, a.index)?.content ?? "";
        el.position = el.lastOffset;
      }
    };
    const go = (to: CellRef) => {
      // What was typed is taken in first: MathLive tells the page of a key a moment after it has taken it in.
      onInput();
      where.current = to;
      const c = cellOf(working.current, to.row, to.index);
      el.value = c?.kind === "math" ? c.content : "";
      el.position = el.lastOffset;
      current().onMove(to);
    };
    const finish = (byKeyboard: boolean) => {
      if (finished.current) return;
      onInput();
      finished.current = true;
      current().onFinish(byKeyboard);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
      const a = where.current;
      const b = working.current;
      const stop = () => {
        e.preventDefault();
        e.stopPropagation();
      };
      if (e.key === "Escape" || (e.key === "Enter" && !e.shiftKey)) {
        stop();
        // A frame later, once the field has taken in every key typed before this one.
        requestAnimationFrame(() => finish(true));
      } else if (e.key === "Tab") {
        stop();
        const written = Boolean(el.value.trim());
        if (e.shiftKey) go(previousCell(b, a));
        else {
          const next = nextCell(b, a);
          const last = next.row === a.row && next.index === a.index;
          // After the last box of the last row, Tab goes on to a fresh box, once this one has something in it.
          const row = b.gridRows[a.row]!;
          const atEnd = a.row === b.gridRows.length - 1 && a.index >= row.cells.length - 1;
          if (last && atEnd && written && a.index < row.cells.length) go({ row: a.row, index: row.cells.length });
          else go(next);
        }
      } else if (e.key === "ArrowLeft" && el.position === 0 && el.selection.ranges.every(([s, f]) => s === f)) {
        const to = previousCell(b, a);
        if (to.row !== a.row || to.index !== a.index) {
          stop();
          go(to);
        }
      } else if (e.key === "ArrowRight" && el.position === el.lastOffset) {
        const to = nextCell(b, a);
        if (to.row !== a.row || to.index !== a.index) {
          stop();
          go(to);
        }
      } else if ((e.key === "ArrowUp" || e.key === "ArrowDown") && !/\\[dt]?frac/.test(el.value)) {
        const to = verticalCell(b, a, e.key === "ArrowUp" ? -1 : 1);
        if (to.row !== a.row || to.index !== a.index) {
          stop();
          go(to);
        }
      }
    };
    const onFocusOut = () => {
      // MathLive's on-screen keyboard and the big keyboard keep the focus in the field; anything else is clicking away.
      requestAnimationFrame(() => {
        const now = document.activeElement;
        if (finished.current || now === el || el.contains(now) || now?.closest("[data-big-keyboard]")) return;
        if (now?.closest(".ML__keyboard, .mc-grid-editor")) return;
        finish(false);
      });
    };
    el.addEventListener("input", onInput);
    el.addEventListener("keydown", onKeyDown, true);
    el.addEventListener("focusout", onFocusOut);
    const stopReturn = onVirtualReturn(el, () => finish(true));
    const stopFocusing = focusField(el, () => finished.current);
    return () => {
      stopFocusing();
      stopReturn();
      el.removeEventListener("input", onInput);
      el.removeEventListener("keydown", onKeyDown, true);
      el.removeEventListener("focusout", onFocusOut);
    };
  }, []);

  const label = `Box ${at.index + 1} of row ${at.row + 1}`;
  return (
    <div
      className="mc-grid-editor"
      data-testid="grid-editor"
      style={{
        position: "absolute",
        left: block.position.x + place.x,
        top: block.position.y + place.y,
        width: place.width,
        height: place.height,
        pointerEvents: "auto",
      }}
    >
      <math-field
        ref={(el) => {
          field.current = el;
        }}
        aria-label={`${label} of grid math. Type one term. Tab for the next box.`}
        className="mc-grid-field"
        style={{ fontSize: font }}
      />
    </div>
  );
}
