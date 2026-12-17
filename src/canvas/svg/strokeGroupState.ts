import { create } from "zustand";
import type { ObjectId } from "../../doc/types";

/**
 * The pen-stroke groups opened on the board (owner list item 32): a group is one Tab stop and one description until
 * Enter opens it, then each stroke is a stop of its own right after the group's first, until Escape closes it again.
 * Keyed by the group's first stroke. Only how this person walks the board: never saved in it.
 */
export const useOpenStrokeGroups = create<{ open: ReadonlySet<ObjectId> }>(() => ({ open: new Set() }));

export function setStrokeGroupOpen(lead: ObjectId, open: boolean): void {
  useOpenStrokeGroups.setState((s) => {
    if (s.open.has(lead) === open) return s;
    const next = new Set(s.open);
    if (open) next.add(lead);
    else next.delete(lead);
    return { open: next };
  });
}
