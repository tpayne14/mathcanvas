/**
 * Not losing what the server doesn't have yet. A screen holding something unsaved says so here, and everything that
 * would take that screen away asks first: moving within the class area (router.ts), signing out and a sign-in that
 * ended (session.ts), and the page's links and the browser's own leaving (screens/LeaveGuard.tsx, which also asks the
 * question).
 */
import { create } from "zustand";

export interface Holder {
  /** What would be lost, as a value that changes when it does; null when nothing would be. */
  what(): object | null;
  /** Tries to save it now. */
  save(): Promise<unknown>;
  /** Why it isn't saved, in the screen's words. */
  why(): string;
  /** Told when `what` may have changed; returns what stops it. */
  subscribe(listener: () => void): () => void;
}

export const useLeave = create<{ asking: { why: string; answer(leave: boolean): void } | null }>(() => ({
  asking: null,
}));

let holder: Holder | null = null;
/** What they have said may be lost: not asked about again unless it changes. */
let agreed: object | null = null;
let busy = false;
const waiting = new Set<() => void>();

/** Whether leaving now would lose something they haven't agreed to lose. */
export function unsaved(): boolean {
  const what = holder?.what() ?? null;
  return what !== null && what !== agreed;
}

function check() {
  if (unsaved()) return;
  for (const then of waiting) {
    waiting.delete(then);
    then();
  }
}

/** Calls `then` once, as soon as nothing would be lost. */
export function whenNothingUnsaved(then: () => void): void {
  waiting.add(then);
  check();
}

/** For a screen with something to lose, while it is shown. Returns what lets go. */
export function hold(next: Holder): () => void {
  holder = next;
  agreed = null;
  const stop = next.subscribe(check);
  return () => {
    stop();
    if (holder !== next) return;
    holder = null;
    useLeave.getState().asking?.answer(true);
    check();
  };
}

/**
 * Whether to go on with leaving. What is unsaved is saved first; only if some still isn't are they asked. While a
 * question is already open the answer is no.
 */
export async function mayLeave(): Promise<boolean> {
  if (!unsaved()) return true;
  if (busy) return false;
  busy = true;
  try {
    const asked = holder!;
    await asked.save().catch(() => {});
    if (holder !== asked || !unsaved()) return true;
    const leave = await new Promise<boolean>((answer) => useLeave.setState({ asking: { why: asked.why(), answer } }));
    useLeave.setState({ asking: null });
    if (leave) {
      agreed = asked.what();
      check();
    }
    return leave;
  } finally {
    busy = false;
  }
}

/** They didn't leave after all (signing out failed): ask again next time. */
export function stayed(): void {
  agreed = null;
}
