import type { HTMLAttributes } from "react";

/** A floating panel over the canvas, like Excalidraw's toolbars. */
export function Island({ className = "", ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={`pointer-events-auto flex items-center gap-1 rounded-lg border-2 border-border bg-bg p-1 shadow-md ${className}`}
      {...rest}
    />
  );
}
