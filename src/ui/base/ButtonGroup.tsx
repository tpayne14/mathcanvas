import type { ComponentPropsWithRef } from "react";

export type ButtonGroupProps = Omit<ComponentPropsWithRef<"div">, "role" | "aria-label"> & {
  /** What the buttons are for, read by screen readers ("Text style", "Tools"). */
  label: string;
  orientation?: "horizontal" | "vertical";
};

/**
 * A row or column of separate buttons, --mc-size-gap apart (8px at Standard, more at Large and Largest), so
 * neighbors never touch (docs/design-system.md, section 5). Not a joined group: that's the segmented control.
 */
export function ButtonGroup({ label, orientation = "horizontal", className = "", ...rest }: ButtonGroupProps) {
  return (
    <div
      role="group"
      aria-label={label}
      className={`flex gap-(--mc-size-gap) ${orientation === "vertical" ? "flex-col" : "flex-wrap items-center"} ${className}`}
      {...rest}
    />
  );
}
