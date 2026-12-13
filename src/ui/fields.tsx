import { useId, useState, type InputHTMLAttributes, type KeyboardEvent, type ReactNode } from "react";

/** The one field look: the `--mc-border-width` border, `--mc-radius`, `border`, `bg` and the base text size. */
export const FIELD_LOOK =
  "rounded-(--mc-radius) border-(length:--mc-border-width) border-solid border-border bg-bg text-(length:--mc-text-base) text-fg placeholder:text-muted";
/** Where the field sits: at least --mc-size-target tall, padded. Add a width. */
export const FIELD_SIZE = "min-h-(--mc-size-target) px-3 py-1";
const INPUT = `${FIELD_SIZE} w-full ${FIELD_LOOK}`;

/**
 * A field whose value only reaches the document when the student finishes
 * (Enter or leaving the field), so each edit is one undo step. Escape restores
 * the current value. While not focused it always shows the document's value.
 */
function useCommitted(value: string, commit: (draft: string) => void) {
  const [draft, setDraft] = useState<string | null>(null);
  const finish = () => {
    if (draft !== null && draft !== value) commit(draft);
    setDraft(null);
  };
  return {
    value: draft ?? value,
    onFocus: () => setDraft(value),
    onChange: (e: { target: { value: string } }) => setDraft(e.target.value),
    onBlur: finish,
    cancel: () => setDraft(value),
    finish,
  };
}

interface FieldShellProps {
  label: string;
  hint?: string;
  children: (ids: { inputId: string; hintId?: string }) => ReactNode;
}

function FieldShell({ label, hint, children }: FieldShellProps) {
  const inputId = useId();
  const hintId = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={inputId} className="text-(length:--mc-text-sm) text-muted">
        {label}
      </label>
      {children({ inputId, hintId: hint ? hintId : undefined })}
      {hint ? (
        <p id={hintId} className="m-0 text-(length:--mc-text-sm) text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function TextField(props: {
  label: string;
  value: string;
  onCommit(value: string): void;
  placeholder?: string;
  hint?: string;
  inputRef?: (el: HTMLInputElement | null) => void;
  /** Called with what is in the field when Enter is pressed, after it is committed (the calculator works its sum out). */
  onEnter?(value: string): void;
  maxLength?: number;
}) {
  const field = useCommitted(props.value, props.onCommit);
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      field.finish();
      props.onEnter?.(e.currentTarget.value);
    }
    if (e.key === "Escape" && field.value !== props.value) {
      field.cancel();
      e.stopPropagation();
    }
  };
  return (
    <FieldShell label={props.label} hint={props.hint}>
      {({ inputId, hintId }) => (
        <input
          id={inputId}
          ref={props.inputRef}
          type="text"
          className={INPUT}
          maxLength={props.maxLength}
          placeholder={props.placeholder}
          aria-describedby={hintId}
          value={field.value}
          onFocus={field.onFocus}
          onChange={field.onChange}
          onBlur={field.onBlur}
          onKeyDown={onKeyDown}
        />
      )}
    </FieldShell>
  );
}

export function TextAreaField(props: {
  label: string;
  value: string;
  onCommit(value: string): void;
  hint?: string;
  inputRef?: (el: HTMLTextAreaElement | null) => void;
}) {
  const field = useCommitted(props.value, props.onCommit);
  return (
    <FieldShell label={props.label} hint={props.hint ?? "Ctrl + Enter or leaving the box applies the change."}>
      {({ inputId, hintId }) => (
        <textarea
          id={inputId}
          ref={props.inputRef}
          rows={3}
          className={`${INPUT} resize-y`}
          aria-describedby={hintId}
          value={field.value}
          onFocus={field.onFocus}
          onChange={field.onChange}
          onBlur={field.onBlur}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) field.finish();
            if (e.key === "Escape" && field.value !== props.value) {
              field.cancel();
              e.stopPropagation();
            }
          }}
        />
      )}
    </FieldShell>
  );
}

export function NumberField(
  props: {
    label: string;
    value: number;
    onCommit(value: number): void;
    min?: number;
    max?: number;
    step?: number;
    hint?: string;
  } & Pick<InputHTMLAttributes<HTMLInputElement>, "inputMode">,
) {
  const shown = String(Math.round(props.value * 100) / 100);
  const field = useCommitted(shown, (draft) => {
    const n = Number(draft);
    if (draft.trim() !== "" && Number.isFinite(n)) props.onCommit(n);
  });
  return (
    <FieldShell label={props.label} hint={props.hint}>
      {({ inputId, hintId }) => (
        <input
          id={inputId}
          type="number"
          inputMode={props.inputMode ?? "decimal"}
          className={INPUT}
          min={props.min}
          max={props.max}
          step={props.step ?? 1}
          aria-describedby={hintId}
          value={field.value}
          onFocus={field.onFocus}
          onChange={field.onChange}
          onBlur={field.onBlur}
          onKeyDown={(e) => {
            if (e.key === "Enter") field.finish();
            if (e.key === "Escape" && field.value !== shown) {
              field.cancel();
              e.stopPropagation();
            }
          }}
        />
      )}
    </FieldShell>
  );
}

export function SelectField<T extends string>(props: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange(value: T): void;
  hint?: string;
}) {
  return (
    <FieldShell label={props.label} hint={props.hint}>
      {({ inputId, hintId }) => (
        <select
          id={inputId}
          className={INPUT}
          aria-describedby={hintId}
          value={props.value}
          onChange={(e) => props.onChange(e.target.value as T)}
        >
          {props.options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      )}
    </FieldShell>
  );
}
