/**
 * A class whose license has ended: read-only. `ReadOnly` (readOnly.tsx) says so for everything under it, and `useReadOnly` is what
 * every control that would change something asks: it stays where it is, switched off, and its description is the
 * notice (readOnly.tsx, `ReadOnlyNotice`).
 */
import { createContext, useContext } from "react";

export const ReadOnlyContext = createContext<string | null>(null);

/**
 * `ro`: the class is read-only. `off` goes on a button after its own props; an input takes `disabled={ro}` or
 * `readOnly={ro}` with the same description.
 */
export function useReadOnly() {
  const id = useContext(ReadOnlyContext);
  return {
    ro: id !== null,
    describedBy: id ?? undefined,
    off: id ? ({ "aria-disabled": true, "aria-describedby": id } as const) : {},
  };
}
