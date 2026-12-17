import type { MathfieldElement } from "mathlive";
import { Check, Minus, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { newId } from "../doc/factories";
import { SYSTEM_FUNCTIONS_MAX, type SystemFunction } from "../doc/types";
import { plainLetters } from "../math/mathlive-setup";
import { announce } from "../a11y/announcer";
import { Button } from "./base";
import { setEquationDraft } from "./canvasEditing";
import { focusField } from "./focusField";
import { bigKeyboardChosen } from "./math/keyboardPolicy";
import { MathInsertKeys } from "./math/InsertKeys";
import { onVirtualReturn } from "./math/virtualReturn";
import { useKeyboardInset } from "./math/useKeyboardInset";
import type { SystemEdit } from "./inlineEdit";
import { rememberFocusedFunction } from "./system/functionKind";

/** A press this soon after the editor opens is the second click of a double-click, not clicking away. */
const DOUBLE_CLICK_MS = 500;

/**
 * Types a system right where it goes: a left brace, then one math field for each function, stacked. Enter goes to
 * the next function (and finishes after the last), Escape or clicking away finishes. Under the fields: the math
 * keys, Add function, Delete function (not offered with one left) and Done. A graph the system is linked to
 * follows each function as it is typed. Every key does the same by keyboard, voice, switch or dwell as a pointer.
 */
export function InlineSystemEditor(props: {
  edit: SystemEdit;
  at: { x: number; y: number };
  zoom: number;
  /** Finishes with the functions as typed; `byKeyboard` hands the focus back to the board. */
  onDone(rows: readonly SystemFunction[], byKeyboard: boolean): void;
}) {
  const { edit, at, zoom } = props;
  const keyboardInset = useKeyboardInset();
  const [rows, setRows] = useState<readonly SystemFunction[]>(edit.rows);
  const [openedAt] = useState(() => performance.now());
  const holder = useRef<HTMLDivElement>(null);
  const fields = useRef(new Map<string, MathfieldElement>());
  const [startRow] = useState(() => edit.focusRow ?? edit.rows[0]!.id);
  const current = useRef<string>(startRow);
  const finished = useRef(false);
  const typed = useRef(new Map(edit.rows.map((r) => [r.id, r.latex])));
  const onDone = useRef(props.onDone);
  const rowsRef = useRef(rows);
  useEffect(() => {
    onDone.current = props.onDone;
    rowsRef.current = rows;
  });
  const shield = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = shield.current;
    if (!el) return;
    const stop = (e: WheelEvent) => e.preventDefault();
    el.addEventListener("wheel", stop, { passive: false });
    return () => el.removeEventListener("wheel", stop);
  }, []);

  /** The rows with what is in each field now (a field may not have said "input" yet for the last keys typed). */
  const collect = () =>
    rowsRef.current.map((r) => ({
      id: r.id,
      latex: fields.current.get(r.id)?.value ?? typed.current.get(r.id) ?? r.latex,
    }));
  const finish = (byKeyboard: boolean) => {
    if (finished.current) return;
    finished.current = true;
    onDone.current(collect(), byKeyboard);
  };
  const finishRef = useRef(finish);
  useEffect(() => {
    finishRef.current = finish;
  });

  const focusRow = (id: string) => {
    const field = fields.current.get(id);
    if (field) focusField(field, () => finished.current);
  };

  // A graph linked to the system shows each function as it's typed; the drafts go when the editor does.
  const draftIds = useRef(new Set<string>());
  useEffect(() => {
    const ids = draftIds.current;
    return () => ids.forEach((id) => setEquationDraft(id, null));
  }, []);

  const add = () => {
    if (rows.length >= SYSTEM_FUNCTIONS_MAX) return;
    const row = { id: newId(), latex: "" };
    typed.current.set(row.id, "");
    const at =
      Math.max(
        0,
        rows.findIndex((r) => r.id === current.current),
      ) + 1;
    setRows([...rows.slice(0, at), row, ...rows.slice(at)]);
    current.current = row.id;
    announce(`Added function ${at + 1}`);
    requestAnimationFrame(() => focusRow(row.id));
  };
  const remove = () => {
    if (rows.length <= 1) return;
    const at = Math.max(
      0,
      rows.findIndex((r) => r.id === current.current),
    );
    const next = rows.filter((_, i) => i !== at);
    typed.current.delete(rows[at]!.id);
    setRows(next);
    const to = next[Math.min(at, next.length - 1)]!.id;
    current.current = to;
    announce(`Deleted function ${at + 1}. ${next.length} left`);
    requestAnimationFrame(() => focusRow(to));
  };

  const isDouble = (e: { clientX: number; clientY: number }) =>
    performance.now() - openedAt < DOUBLE_CLICK_MS && Math.hypot(e.clientX - at.x, e.clientY - at.y) < 16;

  return (
    <>
      <div
        aria-hidden="true"
        ref={shield}
        data-testid="inline-math-shield"
        className="absolute inset-0 z-[5] touch-none"
        onPointerDown={(e) => {
          e.preventDefault();
          if (!isDouble(e)) finishRef.current(true);
        }}
        onMouseDown={(e) => e.preventDefault()}
      />
      {/* Escape is caught here for the island's buttons; the div itself isn't a control. */}
      {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions */}
      <div
        ref={holder}
        data-testid="inline-system"
        className="fixed z-[7] flex flex-col items-start gap-2"
        onKeyDown={(e) => {
          if (e.key === "Escape" && !(e.target as Element).matches("math-field")) {
            e.preventDefault();
            finishRef.current(true);
          }
        }}
        style={{ left: at.x, top: keyboardInset ? Math.min(at.y, window.innerHeight - keyboardInset - 160) : at.y }}
      >
        <div role="group" aria-label="System of equations" className="flex items-stretch gap-1">
          <span
            aria-hidden="true"
            className="w-3 shrink-0 rounded-l-full border-y-2 border-l-2 border-solid border-accent"
          />
          <div className="flex flex-col gap-1">
            {rows.map((row, i) => (
              <SystemRow
                key={row.id}
                row={row}
                index={i}
                fontSize={Math.max(16, edit.fontSize * zoom)}
                register={(el) => {
                  if (el) fields.current.set(row.id, el);
                  else fields.current.delete(row.id);
                }}
                startHere={row.id === startRow}
                last={i === rows.length - 1}
                onFocus={() => {
                  current.current = row.id;
                  if (edit.id) rememberFocusedFunction(edit.id, row.id);
                }}
                onTyped={(latex) => {
                  typed.current.set(row.id, latex);
                  draftIds.current.add(row.id);
                  setEquationDraft(row.id, latex);
                }}
                onEnter={() => {
                  const next = rowsRef.current[i + 1];
                  if (next) focusRow(next.id);
                  else requestAnimationFrame(() => finishRef.current(true));
                }}
                onFinish={(byKeyboard) => finishRef.current(byKeyboard)}
                onLeave={() =>
                  requestAnimationFrame(() => {
                    if (!holder.current?.contains(document.activeElement)) finishRef.current(false);
                  })
                }
              />
            ))}
          </div>
        </div>
        <div
          role="toolbar"
          aria-label="System of equations"
          className="flex flex-wrap items-center gap-(--mc-size-gap) rounded-(--mc-radius-lg) border border-solid border-line bg-bg p-1 shadow-(--mc-shadow)"
          style={{ maxWidth: Math.max(160, window.innerWidth - at.x - 8) }}
          onMouseDown={(e) => e.preventDefault()}
        >
          <MathInsertKeys target={() => fields.current.get(current.current) ?? null} />
          <span aria-hidden="true" className="mx-0.5 w-px self-stretch bg-line" />
          <Button
            variant="quiet"
            icon={<Plus size={18} />}
            disabled={rows.length >= SYSTEM_FUNCTIONS_MAX}
            data-testid="system-add-function"
            onClick={add}
            onBlur={() =>
              requestAnimationFrame(() => {
                if (!holder.current?.contains(document.activeElement)) finishRef.current(false);
              })
            }
          >
            Add function
          </Button>
          {rows.length > 1 ? (
            <Button
              variant="quiet"
              icon={<Minus size={18} />}
              data-testid="system-delete-function"
              onClick={remove}
              onBlur={() =>
                requestAnimationFrame(() => {
                  if (!holder.current?.contains(document.activeElement)) finishRef.current(false);
                })
              }
            >
              Delete function
            </Button>
          ) : null}
          <Button variant="primary" icon={<Check size={18} />} onClick={() => finishRef.current(false)}>
            Done
          </Button>
        </div>
      </div>
    </>
  );
}

/** One function's math field. */
function SystemRow(props: {
  row: SystemFunction;
  index: number;
  fontSize: number;
  /** The cursor starts in this one when the editor opens. */
  startHere: boolean;
  last: boolean;
  register(el: MathfieldElement | null): void;
  onFocus(): void;
  onTyped(latex: string): void;
  onEnter(): void;
  onFinish(byKeyboard: boolean): void;
  onLeave(): void;
}) {
  const { row, index } = props;
  const field = useRef<MathfieldElement | null>(null);
  const callbacks = useRef(props);
  useEffect(() => {
    callbacks.current = props;
  });
  useEffect(() => {
    const el = field.current;
    if (!el) return;
    props.register(el);
    el.value = row.latex;
    el.placeholder = "y=";
    plainLetters(el);
    el.mathVirtualKeyboardPolicy = bigKeyboardChosen() ? "manual" : "auto";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        requestAnimationFrame(() => callbacks.current.onEnter());
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        requestAnimationFrame(() => callbacks.current.onFinish(true));
      }
    };
    const onInput = () => callbacks.current.onTyped(el.value);
    const onFocusIn = () => callbacks.current.onFocus();
    const onFocusOut = () => callbacks.current.onLeave();
    el.addEventListener("keydown", onKeyDown, true);
    el.addEventListener("input", onInput);
    el.addEventListener("focusin", onFocusIn);
    el.addEventListener("focusout", onFocusOut);
    const stopReturn = onVirtualReturn(el, () => callbacks.current.onEnter());
    const stopFocusing = props.startHere ? focusField(el) : () => {};
    return () => {
      stopFocusing();
      stopReturn();
      el.removeEventListener("keydown", onKeyDown, true);
      el.removeEventListener("input", onInput);
      el.removeEventListener("focusin", onFocusIn);
      el.removeEventListener("focusout", onFocusOut);
      props.register(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one field for each row
  }, []);
  return (
    <math-field
      ref={field}
      aria-label={`Function ${index + 1}${props.last ? ", the last. Enter to finish" : ". Enter for the next function"}`}
      data-testid="inline-system-row"
      className="min-w-24 rounded-(--mc-radius) border-0 bg-bg px-2 py-0.5 text-fg shadow-[0_0_0_2px_var(--mc-accent),var(--mc-shadow)]"
      style={{ fontSize: props.fontSize }}
    />
  );
}
