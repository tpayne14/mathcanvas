import type { ComponentPropsWithRef } from "react";
import { checkIconOnlyLabel, guardedClick, isUnavailable, type Labelled } from "./behaviour";
import { ButtonContent } from "./ButtonContent";
import { BUTTON_BASE, TARGET, HOVER, PRESSED } from "./styles";

export type ToggleButtonVariant = "default" | "quiet";

const VARIANTS: Record<ToggleButtonVariant, string> = {
  // A `border` edge on the page's background, like Button.
  default: "border-border bg-bg text-fg",
  // No edge until pressed, for a row of toggles inside a bar that has its own edge (the prototype's
  // contextual and top bars). The design system doesn't say; this follows the prototype.
  quiet: "border-transparent bg-transparent text-fg",
};

export type ToggleButtonProps = Omit<ComponentPropsWithRef<"button">, "children" | "aria-pressed"> &
  Labelled & {
    /** On or off. Controlled: the button only asks for a change, through `onPressedChange`. */
    pressed: boolean;
    /** Called with the new state when the button is pressed (click, Space or Enter). */
    onPressedChange: (pressed: boolean) => void;
    variant?: ToggleButtonVariant;
  };

/**
 * A button that's on or off, like Bold (docs/design-system.md, section 9): `aria-pressed`, and when on, the
 * `selected` fill, a 2px `accent` outline and bold text (section 7), so never color alone.
 */
export function ToggleButton(props: ToggleButtonProps) {
  const {
    pressed,
    onPressedChange,
    variant = "default",
    icon,
    iconOnly,
    children,
    className = "",
    type = "button",
    disabled,
    "aria-disabled": ariaDisabled,
    onClick,
    title,
    ...rest
  } = props;
  const label = rest["aria-label"];
  checkIconOnlyLabel("ToggleButton", iconOnly, label);
  const unavailable = isUnavailable(disabled, ariaDisabled);
  return (
    <button
      type={type}
      className={`${BUTTON_BASE} ${TARGET} gap-2 text-(length:--mc-text-base) ${iconOnly ? "px-0" : "px-4"} ${VARIANTS[variant]} ${HOVER} ${PRESSED} ${className}`}
      aria-pressed={pressed}
      aria-disabled={unavailable || undefined}
      title={title ?? (iconOnly ? label : undefined)}
      onClick={guardedClick(unavailable, onClick, () => onPressedChange(!pressed))}
      {...rest}
    >
      <ButtonContent icon={icon}>{iconOnly ? null : children}</ButtonContent>
    </button>
  );
}
