import { createContext, useContext } from "react";

/** What a color flyout gives what is inside it: how to close itself once a color is chosen. */
export const CloseFlyout = createContext<() => void>(() => undefined);

/** Closes the color flyout it is in and returns the focus to its button: call it when a color is chosen. */
export function useCloseColorFlyout() {
  return useContext(CloseFlyout);
}
