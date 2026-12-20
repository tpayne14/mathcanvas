import { useSyncExternalStore } from "react";
import type { MenuItem } from "../base/Menu";

/**
 * The object's More menu (the context bar's ···), shared with the Board panel's list: the context bar publishes
 * the items it shows for the selection, and a row's More button in the list opens the same ones (Track Q, Q5; Q8
 * makes the menu itself one shared piece). `key` names the selection they are for, so a row never opens a menu built
 * for something else.
 */
interface Published {
  key: string;
  items: readonly MenuItem[];
}

let current: Published | null = null;
const listeners = new Set<() => void>();

/** The key of a selection: its ids in order. */
export const selectionKey = (ids: readonly string[]) => ids.join("|");

/** Called by the context bar while it shows a More menu; `null` when it goes. */
export function publishObjectMenu(next: Published | null) {
  if (current === next || (current && next && current.key === next.key && current.items === next.items)) return;
  current = next;
  for (const listener of listeners) listener();
}

/** The items the context bar has for this selection, or none while it isn't showing one. */
export function useObjectMenu(ids: readonly string[]): readonly MenuItem[] | null {
  const published = useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    () => current,
    () => null,
  );
  return published && published.key === selectionKey(ids) ? published.items : null;
}
