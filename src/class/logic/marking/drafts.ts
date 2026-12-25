/**
 * Marks typed and not yet saved, kept in this tab (sessionStorage) under the teacher's id, so they survive going to
 * another screen, a reload, or signing in again. Removed when saved, and at sign-out.
 */
export interface Draft {
  done: boolean | null;
  /** As typed. */
  points: string;
  comment: string;
}

export type Drafts = Record<string, Draft>;

export type DraftStorage = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

const PREFIX = "mathcanvas-marks:";
const keyOf = (userId: string, workId: string) => `${PREFIX}${userId}:${workId}`;

/** The tab's own storage, or null where the browser refuses it. */
export function tabStorage(): DraftStorage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

const isDraft = (value: unknown): value is Draft => {
  const d = value as Draft | null;
  return (
    !!d &&
    (d.done === null || typeof d.done === "boolean") &&
    typeof d.points === "string" &&
    typeof d.comment === "string"
  );
};

export function readDrafts(storage: DraftStorage | null, userId: string, workId: string): Drafts {
  try {
    const read: unknown = JSON.parse(storage?.getItem(keyOf(userId, workId)) ?? "{}");
    return Object.fromEntries(Object.entries(read as object).filter(([, d]) => isDraft(d))) as Drafts;
  } catch {
    return {};
  }
}

export function writeDrafts(storage: DraftStorage | null, userId: string, workId: string, drafts: Drafts): void {
  try {
    if (Object.keys(drafts).length) storage?.setItem(keyOf(userId, workId), JSON.stringify(drafts));
    else storage?.removeItem(keyOf(userId, workId));
  } catch {
    // Full or refused: what is on the screen is still there.
  }
}

export function clearDrafts(userId: string, storage: DraftStorage | null = tabStorage()): void {
  if (!storage) return;
  const prefix = keyOf(userId, "");
  const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i)!);
  for (const key of keys) if (key.startsWith(prefix)) storage.removeItem(key);
}
