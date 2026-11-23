import type { ComponentPropsWithRef, ReactNode } from "react";
import { checkIconOnlyLabel, guardedClick, isUnavailable } from "./behaviour";
import { BUTTON_BASE, TARGET, HOVER, ICON, PRESSED } from "./styles";

export type ToolButtonProps = Omit<ComponentPropsWithRef<"button">, "children" | "aria-pressed" | "aria-label"> & {
  /** The tool's name, shown under its icon. Always given, so a tool always has a name. */
  label: string;
  /** The tool's icon, shown above its name. Hidden from screen readers: the name is the button's name. */
  icon: ReactNode;
  /** Whether this is the tool in use. One tool at a time is pressed. */
  pressed: boolean;
  /**
   * Called when the tool is chosen (click, Space or Enter). Choosing the tool already in use calls it too
   * and the tool stays pressed: one tool is always in use, so a tool can't be turned off by pressing it again.
   */
  onSelect: () => void;
  /**
   * Hides the name visually where space forces it (a phone held sideways, principle 2). It stays the
   * button's accessible name and becomes its tooltip.
   */
  iconOnly?: boolean;
};

/**
 * A tool in the tool dock (docs/design-system.md, section 9): its icon above its name, and `aria-pressed`
 * on the tool in use, as in the prototype's dock. Pressed looks as in section 7. No edge until pressed, as
 * in the prototype, since the dock is one area of tools. The dock sets the width; this sets the minimum.
 */
export function ToolButton(props: ToolButtonProps) {
  const {
    label,
    icon,
    pressed,
    onSelect,
    iconOnly,
    className = "",
    type = "button",
    disabled,
    "aria-disabled": ariaDisabled,
    onClick,
    title,
    ...rest
  } = props;
  checkIconOnlyLabel("ToolButton", iconOnly, label);
  const unavailable = isUnavailable(disabled, ariaDisabled);
  return (
    <button
      type={type}
      className={`${BUTTON_BASE} ${TARGET} flex-col gap-1 px-1 py-2 text-center text-(length:--mc-text-sm) border-transparent bg-transparent text-fg ${HOVER} ${PRESSED} ${className}`}
      aria-pressed={pressed}
      aria-disabled={unavailable || undefined}
      title={title ?? (iconOnly ? label : undefined)}
      onClick={guardedClick(unavailable, onClick, onSelect)}
      {...rest}
    >
      <span aria-hidden="true" className={ICON}>
        {icon}
      </span>
      <span className={iconOnly ? "sr-only" : undefined}>{label}</span>
    </button>
  );
}
