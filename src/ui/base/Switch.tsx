import { useId, type ComponentPropsWithRef } from "react";
import { guardedClick, isUnavailable } from "./behaviour";
import { Tooltip } from "./Tooltip";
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
    title,
    ...rest
  } = props;
  const id = useId();
  const labelId = `${id}-label`;
  const descriptionId = `${id}-description`;
  const unavailable = isUnavailable(disabled, ariaDisabled);
  const control = (
    <button
      type={type}
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelId}
      aria-describedby={[description ? descriptionId : "", describedBy ?? ""].join(" ").trim() || undefined}
      aria-disabled={unavailable || undefined}
      onClick={guardedClick(unavailable, onClick, () => onCheckedChange(!checked))}
      className={`group flex w-full shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-(--mc-radius) px-3 py-2 text-start font-sans leading-tight text-(length:--mc-text-base) text-fg ${TARGET} ${TRANSITION} ${FOCUS_RING} ${UNAVAILABLE} not-aria-disabled:hover:bg-surface-2 ${className}`}
      {...rest}
    >
      {/* Beside the track while its longest word fits there; otherwise the track goes under the words. */}
      <span className="flex min-w-min grow basis-0 flex-col gap-1">
        <span id={labelId} className="font-bold">
          {label}
        </span>
        {description ? (
          <span id={descriptionId} className="text-(length:--mc-text-sm) leading-snug text-muted">
            {description}
          </span>
        ) : null}
      </span>
      {/* The state, seen: the knob's side and the track's fill (the Direction C design). aria-checked says it
          to screen readers. */}
      <span
        aria-hidden="true"
        data-testid="switch-track"
        className={`relative box-border h-7.5 w-13 shrink-0 rounded-(--mc-radius-full) border-(length:--mc-border-width) border-solid border-border bg-bg ${TRANSITION} group-aria-checked:border-accent group-aria-checked:bg-accent`}
      >
        <span
          data-testid="switch-thumb"
          className="absolute top-[0.1875rem] left-[0.1875rem] size-5.25 rounded-(--mc-radius-full) bg-border transition-[transform,background-color] duration-(--mc-duration-fast) ease-(--mc-ease) group-aria-checked:translate-x-5.5 group-aria-checked:bg-accent-fg rtl:group-aria-checked:-translate-x-5.5"
        />
      </span>
    </button>
  );
  // `title` is the tooltip's words, never the browser's own `title` tooltip.
  return title ? <Tooltip label={title}>{control}</Tooltip> : control;
}
