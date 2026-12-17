import { X } from "lucide-react";
import { Button, type ButtonProps } from "./Button";

export type CloseButtonProps = Omit<ButtonProps, "children" | "icon" | "iconOnly" | "variant"> & {
  /** Only for a menu that has more than one close (its name starts with "Close", e.g. "Close settings"). */
  "aria-label"?: `Close${string}`;
};

/**
 * The one Close button of every dialog, drawer and floating menu: an X icon with the accessible name and the
 * tooltip "Close" (the owner, 17 December 2026, T23, undoing item 59's text button), at the top right of its
 * menu on every screen size, the iPhone included. It is always the last thing in the header's row. Quiet, at
 * --mc-size-target like every button.
 */
export function CloseButton({ "aria-label": label = "Close", tooltip = "Close", ...props }: CloseButtonProps) {
  return (
    <Button
      variant="quiet"
      data-close-button=""
      iconOnly
      icon={<X size={20} aria-hidden="true" />}
      aria-label={label}
      tooltip={tooltip}
      {...props}
    />
  );
}
