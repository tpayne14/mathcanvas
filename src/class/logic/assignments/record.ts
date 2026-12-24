/**
 * The assignment as this device holds it, under its teacher's own name, keys included: what the server had, and what
 * has been changed here and not yet saved. Written to localStorage as each change is made, so closing the page at any
 * moment loses nothing. Every change reads what is stored first, so two tabs don't write over each other.
 */
import { apply, checked, equal, resolve, type Change, type Choice, type Clash, type Content } from "./content";

export interface Meta {
  id: string;
  boardId: string;
  organizationId: string;
}

export interface Saved extends Meta {
  version: number;
  /** As the server had it at `version`. */
  base: Content;
  mine: Content;
  clashes: Clash[];
  /** Sent and not yet answered: our own save is known again by these if its answer was lost. */
  sent?: Content[];
}

const PREFIX = "mathcanvas-assignment:";
export const recordKey = (userId: string, assignmentId: string) => `${PREFIX}${userId}:${assignmentId}`;

export const unsaved = (saved: Saved) => saved.clashes.length > 0 || !equal(saved.base, saved.mine);

function read(text: string | null): Saved | null {
  if (!text) return null;
  try {
    const value = JSON.parse(text) as Saved;
    return {
      ...value,
      base: checked(value.base),
      mine: checked(value.mine),
      ...(value.sent && { sent: value.sent.map(checked) }),
    };
  } catch (error) {
    console.warn("An assignment kept on this device could not be read.", error);
    return null;
  }
}

export interface Records {
  read(): Saved | null;
  /** False when this device couldn't write it: it is held for as long as the page is open. */
  write(saved: Saved): boolean;
  forget(): void;
  /** True while what is held couldn't be written. */
  failed(): boolean;
  change(change: Change): Saved | null;
  settle(index: number, choice: Choice): Saved | null;
}

export function records(userId: string, assignmentId: string, storage: Storage = localStorage): Records {
  const key = recordKey(userId, assignmentId);
  // Only while the device can't write.
  let held: Saved | null = null;
  const self: Records = {
    read: () => held ?? read(storage.getItem(key)),
    write(saved) {
      try {
        storage.setItem(key, JSON.stringify(saved));
        held = null;
        return true;
      } catch (error) {
        console.warn("An assignment could not be written on this device.", error);
        held = saved;
        return false;
      }
    },
    forget() {
      held = null;
      storage.removeItem(key);
    },
    failed: () => held !== null,
    change(change) {
      const saved = self.read();
      if (!saved) return null;
      const done = apply(saved.mine, change);
      const next = {
        ...saved,
        mine: done.content,
        clashes: done.clash ? [...saved.clashes, done.clash] : saved.clashes,
      };
      self.write(next);
      return next;
    },
    settle(index, choice) {
      const saved = self.read();
      const clash = saved?.clashes[index];
      if (!saved || !clash) return saved;
      const next = {
        ...saved,
        mine: resolve(saved.mine, clash, choice),
        clashes: saved.clashes.filter((_, i) => i !== index),
      };
      self.write(next);
      return next;
    },
  };
  return self;
}

const mine = (userId: string, storage: Storage) =>
  Object.keys(storage).filter((key) => key.startsWith(recordKey(userId, "")));

/** The assignments kept on this device for this teacher, for when the list can't be fetched. */
export const kept = (userId: string, storage: Storage = localStorage): Saved[] =>
  mine(userId, storage).flatMap((key) => read(storage.getItem(key)) ?? []);

/** On signing out: what is all saved goes, keys and all. What isn't stays until its teacher is back. */
export function clearSaved(userId: string, storage: Storage = localStorage): void {
  for (const key of mine(userId, storage)) {
    const saved = read(storage.getItem(key));
    if (saved && !unsaved(saved)) storage.removeItem(key);
  }
}
