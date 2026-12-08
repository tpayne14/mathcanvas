import type { ComponentPropsWithRef, ReactNode } from "react";

type Variant = "default" | "primary" | "danger" | "tool" | "ghost";

const VARIANTS: Record<Variant, string> = {
  default: "border-border bg-bg text-fg hover:bg-surface-2",
  primary: "border-accent bg-accent text-accent-fg hover:opacity-90",
  danger: "border-danger bg-bg text-danger hover:bg-surface-2",
  // Toggle buttons on a floating toolbar: no border until pressed. The pressed state shows a
  // border, filled background and bold text, so it is never conveyed by color alone.
  tool: "border-transparent bg-transparent text-fg hover:bg-surface-2 aria-pressed:border-fg aria-pressed:bg-selected aria-pressed:font-bold aria-pressed:outline-2 aria-pressed:outline-fg aria-pressed:-outline-offset-4",
  // Plain buttons on a floating toolbar (the icon identifies them, as in Excalidraw).
  ghost: "border-transparent bg-transparent text-fg hover:bg-surface-2",
};

export interface ButtonProps extends ComponentPropsWithRef<"button"> {
  variant?: Variant;
  icon?: ReactNode;
  /** Visually hide the text label (it stays the accessible name). */
  iconOnly?: boolean;
}

/** Every button is at least 44×44 px (WCAG 2.5.5 / SPEC section 7). */
export function Button({
  variant = "default",
  icon,
  iconOnly,
  className = "",
  children,
  type = "button",
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex min-h-(--mc-size-target) min-w-(--mc-size-target) items-center justify-center gap-2 rounded-(--mc-radius) border-(length:--mc-border-width) border-solid px-3 py-1 leading-tight disabled:cursor-not-allowed disabled:opacity-50 ${VARIANTS[variant]} ${className}`}
      {...rest}
    >
      {icon ? (
        <span aria-hidden="true" className="shrink-0">
          {icon}
        </span>
      ) : null}
      {iconOnly ? <span className="sr-only">{children}</span> : children}
    </button>
  );
}
