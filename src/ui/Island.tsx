import type { HTMLAttributes } from "react";

/** A floating panel over the canvas, like Excalidraw's toolbars. */
export function Island({ className = "", ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={`pointer-events-auto flex items-center gap-1 rounded-lg border border-border bg-bg p-1 text-sm shadow-md ${className}`}
      {...rest}
    />
  );
}
