import { Button, type ButtonProps } from "./Button";

export type CloseButtonProps = Omit<ButtonProps, "children" | "icon" | "iconOnly" | "variant"> & {
  /** Only for a menu that has more than one close (its name starts with "Close", e.g. "Close settings"). */
  "aria-label"?: `Close${string}`;
};

/**
 * The one Close button of every dialog, drawer and floating menu (owner's item 59): the word "Close", not an X,
 * so it reads the same on every screen size. It is always the last thing in the header's row, which puts it at
 * the top right of its menu. Quiet, at --mc-size-target like every button.
 */
export function CloseButton(props: CloseButtonProps) {
  return (
    <Button variant="quiet" data-close-button="" {...props}>
      Close
    </Button>
  );
}
