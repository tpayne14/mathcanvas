import { CircleAlert } from "lucide-react";
import { useId, type ComponentPropsWithRef } from "react";
import { isUnavailable } from "./behaviour";
import { FOCUS_RING, ICON, TRANSITION } from "./styles";

export type FieldProps = Omit<
  ComponentPropsWithRef<"input">,
  "aria-label" | "aria-labelledby" | "aria-invalid" | "aria-errormessage" | "children"
> & {
  /** The field's name, always shown above it ("Name of the graph"). Never only a placeholder (section 9). */
  label: string;
  /** A short sentence under the name, saying what to type. Linked with aria-describedby. */
  hint?: string;
  /**
   * What went wrong and what to do, without blame (section 8): "Type a number, like 3 or 2.5." Shown under
   * the field in `danger` with an icon, so not color alone; the field gets aria-invalid, and the sentence is
   * its description. Leave it out, or empty, when the value is fine.
   */
  error?: string;
  /** Classes for the whole field (label, hint, input and error); `className` goes on the input. */
  containerClassName?: string;
  // Hyphenated props escape TypeScript's excess-property check, so these are refused by name: the label
  // is the name, and `error` sets the error state.
  "aria-label"?: never;
  "aria-labelledby"?: never;
  "aria-invalid"?: never;
  "aria-errormessage"?: never;
};

/**
 * A labelled text field (docs/design-system.md, section 9): text or numbers (`inputMode="decimal"`); math
 * goes in a MathLive field. One line: nothing in the design system or the prototype needs more, and a
 * multi-line variant would add a second shape to keep right, so it waits until a feature needs it.
 *
 * The visible label is the name (`<label for>`): types require it and refuse aria-label in its place.
 * The hint sits between the label and the input, so it's seen before typing and isn't hidden by an
 * on-screen keyboard; the error goes under the field, as section 9 says. Both describe the input, the
 * error first, then any aria-describedby given.
 *
 * The input is at least --mc-size-target tall, in --mc-text-base, with a `border` edge and the focus ring.
 * `disabled` follows section 7: 50% opacity and aria-disabled, and the field stays focusable but can't be
 * changed (it's made read-only), so a student can still reach it and hear why. `readOnly` alone shows a
 * `surface` fill: the value can be read and copied but not changed.
 */
export function Field(props: FieldProps) {
  const {
    label,
    hint,
    error,
    containerClassName = "",
    className = "",
    id: givenId,
    type = "text",
    disabled,
    readOnly,
    "aria-disabled": ariaDisabled,
    "aria-describedby": describedBy,
    ...rest
  } = props;
  const generatedId = useId();
  const id = givenId ?? generatedId;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const invalid = Boolean(error?.trim());
  const unavailable = isUnavailable(disabled, ariaDisabled);
  const describedByIds = [invalid ? errorId : "", hint ? hintId : "", describedBy ?? ""].join(" ").trim();
  return (
    <div className={`flex flex-col gap-1 font-sans leading-tight ${containerClassName}`}>
      <label htmlFor={id} className="text-(length:--mc-text-base) font-bold text-fg">
        {label}
      </label>
      {hint ? (
        <span id={hintId} className="text-(length:--mc-text-sm) text-muted">
          {hint}
        </span>
      ) : null}
      <input
        id={id}
        type={type}
        readOnly={readOnly || unavailable}
        aria-disabled={unavailable || undefined}
        aria-invalid={invalid || undefined}
        aria-describedby={describedByIds || undefined}
        className={[
          "w-full min-h-(--mc-size-target) px-3",
          "rounded-(--mc-radius) border-(length:--mc-border-width) border-solid border-border bg-bg",
          "font-sans text-(length:--mc-text-base) text-fg placeholder:text-muted",
          TRANSITION,
          FOCUS_RING,
          // Invalid: a `danger` edge as well, but the icon and sentence below are what say it.
          "aria-invalid:border-danger",
          "read-only:bg-surface",
          "aria-disabled:cursor-not-allowed aria-disabled:opacity-50",
          className,
        ].join(" ")}
        {...rest}
      />
      {invalid ? (
        <span id={errorId} className="flex items-start gap-2 text-(length:--mc-text-base) text-danger">
          <span aria-hidden="true" className={ICON}>
            <CircleAlert data-testid="field-error-icon" />
          </span>
          {error}
        </span>
      ) : null}
    </div>
  );
}
