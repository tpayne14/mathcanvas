import type { ComponentPropsWithRef, ReactNode } from "react";
import { checkIconOnlyLabel, guardedClick, isUnavailable } from "./behaviour";
import { BUTTON_BASE, TARGET, HOVER, ICON, PRESSED } from "./styles";
import { RESERVE_BOLD } from "./ButtonContent";
import { Tooltip } from "./Tooltip";

export type ToolButtonProps = Omit<ComponentPropsWithRef<"button">, "children" | "aria-pressed" | "aria-label"> & {
  /** The tool's name, shown under its icon. Always given, so a tool always has a name. */
  label: string;
  /** The tool's icon, shown above its name. Hidden from screen readers: the name is the button's name. */
  icon: ReactNode;
  /** Whether this is the tool in use. One tool at a time is pressed. `null`: not a tool but an action (Add object). */
  pressed: boolean | null;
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
  /**
   * Shows the name under the icon only with Accessible sizes or Largest (the `names` variant, index.css);
   * in Compact the name is the accessible name and the tooltip. The dock sets this.
   */
  nameBySize?: boolean;
  /** The tool's key ("P"), shown in its tooltip. */
  shortcut?: string;
  /**
   * The bottom dock's look (Compact UI): the tool in use is filled with `accent`, its icon in `accent-fg`,
   * and lifted 4 px with a shadow (not lifted with Reduce motion), as well as `aria-pressed`.
   */
  look?: "default" | "dock";
};

const DOCK_PRESSED =
  "aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-accent-fg aria-pressed:font-bold aria-pressed:-translate-y-1 aria-pressed:shadow-[0_4px_10px_rgb(0_0_0/0.3)] [:root[data-motion=reduce]_&]:aria-pressed:translate-y-0 transition-[background-color,border-color,box-shadow,translate] duration-(--mc-duration-fast)";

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
    nameBySize,
    shortcut,
    look = "default",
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
  const named = !iconOnly && !nameBySize;
  const button = (
    <button
      type={type}
      className={`${BUTTON_BASE} ${TARGET} flex-col gap-1 px-1 py-2 text-center text-(length:--mc-text-sm) border-transparent bg-transparent text-fg ${HOVER} ${look === "dock" ? DOCK_PRESSED : PRESSED} ${className}`}
      aria-pressed={pressed ?? undefined}
      aria-disabled={unavailable || undefined}
      onClick={guardedClick(unavailable, onClick, onSelect)}
      {...rest}
    >
      <span aria-hidden="true" className={ICON}>
        {icon}
      </span>
      <span
        data-reserve={label}
        className={`${RESERVE_BOLD} ${iconOnly ? "sr-only" : nameBySize ? "sr-only names:not-sr-only" : ""}`}
      >
        {label}
      </span>
    </button>
  );
  // `title` is the tooltip's words, never the browser's own `title` tooltip.
  return named && !title ? (
    button
  ) : (
    <Tooltip label={title ?? label} shortcut={shortcut}>
      {button}
    </Tooltip>
  );
}
