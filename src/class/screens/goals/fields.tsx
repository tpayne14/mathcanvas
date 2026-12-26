/** A box for more than one line, with its name and what is wrong with it. Looks are plain on purpose. */
import { useId } from "react";
import { FOCUS_RING } from "../../../ui/base/styles";
import type { HintContext } from "../../../ui/hints";
import { ShellKeyHint } from "../../../ui/shell/KeyHint";

/** The key hint as a line of the page, which gives way (with an ellipsis) where there isn't room. */
export function Hint({ context }: { context: HintContext }) {
  return (
    <div className="w-full min-w-0 [&>p]:mx-0 [&>p]:w-full">
      <ShellKeyHint context={context} />
    </div>
  );
}

export function TextBox({
  label,
  value,
  onChange,
  error,
  rows = 3,
  maxLength,
}: {
  label: string;
  value: string;
  onChange(value: string): void;
  error?: string;
  rows?: number;
  maxLength?: number;
}) {
  const id = useId();
  return (
    <div className="flex w-full flex-col gap-1">
      <label htmlFor={id} className="text-(length:--mc-text-sm) text-muted">
        {label}
      </label>
      <textarea
        id={id}
        data-text-entry=""
        rows={rows}
        value={value}
        maxLength={maxLength}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={(e) => onChange(e.target.value)}
        className={`field-sizing-content w-full min-h-(--mc-size-target) rounded-(--mc-radius) border-(length:--mc-border-width) border-solid border-border bg-bg px-3 py-2 font-sans text-(length:--mc-text-base) leading-(--mc-leading) text-fg aria-invalid:border-danger ${FOCUS_RING}`}
      />
      {error ? (
        <span id={`${id}-error`} className="text-danger">
          {error}
        </span>
      ) : null}
    </div>
  );
}
