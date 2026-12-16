import type { ComponentPropsWithRef } from "react";
import { checkIconOnlyLabel, guardedClick, isUnavailable, type Labelled } from "./behaviour";
import { ButtonContent } from "./ButtonContent";
import { Tooltip } from "./Tooltip";
import { BUTTON_BASE, TARGET } from "./styles";

export type ButtonVariant = "default" | "primary" | "danger" | "quiet";

const VARIANTS: Record<ButtonVariant, string> = {
  // A `border` edge on the page's background, as in the prototype (.btn).
  default: "border-border bg-bg text-fg not-aria-disabled:hover:bg-surface-2",
  // The main action, in `accent`. The design system gives no hover for it, and a surface-2 fill would
  // drop the accent, so hover underlines the words instead (contrast stays as tested).
  primary: "border-accent bg-accent text-accent-fg not-aria-disabled:hover:underline",
  // Deleting: `danger` words and edge. The words say what happens ("Delete the graph"), so not color alone.
  danger: "border-danger bg-bg text-danger not-aria-disabled:hover:bg-surface-2",
  // No edge: Cancel beside a primary action, and Close in a dialog's corner (the Dialog design).
  quiet: "border-transparent bg-transparent text-fg not-aria-disabled:hover:bg-surface-2",
};

const SIZES = {
  /** --mc-size-target: 44px at Standard. */
  target: TARGET,
  /** --mc-size-target-key: 48px at Standard. Done, and the main action in a bar. */
  key: "min-h-(--mc-size-target-key) min-w-(--mc-size-target-key)",
} as const;

export type ButtonProps = Omit<ComponentPropsWithRef<"button">, "children"> &
  Labelled & {
    variant?: ButtonVariant;
    size?: keyof typeof SIZES;
    /** The button's key ("Ctrl + Z"), shown in its tooltip when it's icon-only. */
    shortcut?: string;
    /** What its tooltip says when that is more than its aria-label ("Undo: Resized Oval"). */
    tooltip?: string;
  };

/**
 * A button: words, with an icon if it helps (docs/design-system.md, section 9). At least --mc-size-target
 * tall and wide, so it follows Settings → Button size. `disabled` makes it unavailable with `aria-disabled`
 * (section 7): it stays focusable, ignores clicks, and is shown at 50% opacity.
 */
export function Button(props: ButtonProps) {
  const {
    variant = "default",
    size = "target",
    icon,
    iconOnly,
    children,
    className = "",
    type = "button",
    disabled,
    "aria-disabled": ariaDisabled,
    onClick,
    title,
    shortcut,
    tooltip,
    ...rest
  } = props;
  const label = rest["aria-label"];
  checkIconOnlyLabel("Button", iconOnly, label);
  const unavailable = isUnavailable(disabled, ariaDisabled);
  const button = (
    <button
      type={type}
      className={`${BUTTON_BASE} gap-2 text-(length:--mc-text-base) ${iconOnly ? "px-0" : "px-4"} ${SIZES[size]} ${VARIANTS[variant]} ${className}`}
      aria-disabled={unavailable || undefined}
      onClick={guardedClick(unavailable, onClick)}
      {...rest}
    >
      <ButtonContent icon={icon}>{iconOnly ? null : children}</ButtonContent>
    </button>
  );
  // An icon-only button names itself in a tooltip, on hover and on keyboard focus (Compact UI, Step 2).
  // `title` is the tooltip's words, never the browser's own `title` tooltip.
  const words = title ?? (iconOnly && label ? (tooltip ?? label) : undefined);
  return words ? (
    <Tooltip label={words} shortcut={shortcut}>
      {button}
    </Tooltip>
  ) : (
    button
  );
}
