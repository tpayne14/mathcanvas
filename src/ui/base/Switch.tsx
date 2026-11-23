import { useId, type ComponentPropsWithRef } from "react";
import { guardedClick, isUnavailable } from "./behaviour";
import { FOCUS_RING, TARGET, TRANSITION, UNAVAILABLE } from "./styles";

export type SwitchProps = Omit<
  ComponentPropsWithRef<"button">,
  "children" | "role" | "aria-checked" | "aria-pressed" | "aria-label" | "aria-labelledby" | "value"
> & {
  /** The setting's name, always shown, and the switch's name ("High contrast"). */
  label: string;
  /** A sentence under the name saying what the setting does, linked with aria-describedby. */
  description?: string;
  /** On or off. Controlled: the switch only asks for a change, through `onCheckedChange`. */
  checked: boolean;
  /** Called with the new state when the switch is pressed (click, Space or Enter). It takes effect at once. */
  onCheckedChange: (checked: boolean) => void;
};

/**
 * A setting that's on or off and takes effect at once, like High contrast (docs/design-system.md, section 9).
 *
 * ARIA: a native `<button role="switch" aria-checked>`, not `<input type="checkbox" role="switch">`. A button
 * is fully controlled by `checked` (a checkbox flips itself before React puts it back), stays focusable and
 * inert with `aria-disabled` through the same click guard as the other base buttons (a checkbox with
 * aria-disabled still toggles), takes Enter as well as Space, and can hold the whole row as its content.
 *
 * The whole row, name and description included, is the button, so all of it is the target, at least
 * --mc-size-target tall. On and off differ by the thumb's side and the word On or Off, as well as color.
 * The thumb slides in --mc-duration-fast; Reduce motion makes that instant (index.css, data-motion).
 */
export function Switch(props: SwitchProps) {
  const {
    label,
    description,
    checked,
    onCheckedChange,
    className = "",
    type = "button",
    disabled,
    "aria-disabled": ariaDisabled,
    "aria-describedby": describedBy,
    onClick,
    ...rest
  } = props;
  const id = useId();
  const labelId = `${id}-label`;
  const descriptionId = `${id}-description`;
  const unavailable = isUnavailable(disabled, ariaDisabled);
  return (
    <button
      type={type}
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelId}
      aria-describedby={[description ? descriptionId : "", describedBy ?? ""].join(" ").trim() || undefined}
      aria-disabled={unavailable || undefined}
      onClick={guardedClick(unavailable, onClick, () => onCheckedChange(!checked))}
      className={`group flex w-full items-center justify-between gap-4 rounded-(--mc-radius) px-3 py-2 text-start font-sans leading-tight text-(length:--mc-text-base) text-fg ${TARGET} ${TRANSITION} ${FOCUS_RING} ${UNAVAILABLE} not-aria-disabled:hover:bg-surface-2 ${className}`}
      {...rest}
    >
      <span className="flex flex-col gap-1">
        <span id={labelId}>{label}</span>
        {description ? (
          <span id={descriptionId} className="text-(length:--mc-text-sm) text-muted">
            {description}
          </span>
        ) : null}
      </span>
      {/* The state, seen: the word and the track. aria-checked says it to screen readers. */}
      <span aria-hidden="true" className="flex shrink-0 items-center gap-2">
        <span className="min-w-[3ch] text-end group-aria-checked:font-bold">{checked ? "On" : "Off"}</span>
        <span
          data-testid="switch-track"
          className={`box-content flex h-4 w-8 items-center rounded-(--mc-radius-full) border-(length:--mc-border-width) border-solid border-border bg-surface-2 p-0.5 ${TRANSITION} group-aria-checked:border-accent group-aria-checked:bg-accent`}
        >
          <span
            data-testid="switch-thumb"
            className="size-4 rounded-(--mc-radius-full) bg-border transition-[transform,background-color] duration-(--mc-duration-fast) ease-(--mc-ease) group-aria-checked:translate-x-4 group-aria-checked:bg-accent-fg rtl:group-aria-checked:-translate-x-4"
          />
        </span>
      </span>
    </button>
  );
}
