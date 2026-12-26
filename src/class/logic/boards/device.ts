/** Where one person's online boards are kept on this device, and the way to the server for each. */
import { studentStorageName, UNSENT } from "../../../persistence/studentDevice";
import type { Names, SyncOptions } from "../sync/sync";
import { transportTo, type Address } from "../sync/transport";

/**
 * A teacher's two databases. A student's unsent changes are kept under the name that stays when the device is cleared,
 * and the copies of boards under one that goes.
 */
export const namesFor = (userId: string): Names => ({
  queue: `mathcanvas-queue:${userId}`,
  cache: `mathcanvas-cache:${userId}`,
});

export const studentNames = (studentId: string): Names => ({
  queue: studentStorageName(studentId, `${UNSENT}:queue`),
  cache: studentStorageName(studentId, "boards"),
});

/** What the browser gives the queue; tests run without it. */
export function browserParts(): Pick<SyncOptions, "backup" | "locks"> {
  let backup: Storage | null = null;
  try {
    backup = localStorage;
  } catch {
    // Blocked: there is no page-close backup.
  }
  return { backup, locks: typeof navigator !== "undefined" && "locks" in navigator ? navigator.locks : null };
}

/** A teacher's marks on a student's work wait in the teacher's queue under this id, apart from their own boards. */
const MARKS = "marks-";
export const marksBoard = (workId: string) => `${MARKS}${workId}`;

/** A teacher's help written on a student's work from the live screens, on its own layer, waits under this id. */
const HELP = "helplayer-";
export const helpBoard = (workId: string) => `${HELP}${workId}`;

/** A teacher's layers over a student's work, kept apart from it. */
type Layer = "marks" | "help";

/** Where a student's work is (and the teacher's marks and help on it, each in its own layer). */
export const workAddress = (as: string, workId: string, layer?: Layer): Address => ({
  path: `work/${encodeURIComponent(workId)}`,
  as,
  clocks: true,
  ...(layer && { layer }),
});

export const workTransport = (as: string, workId: string, layer?: Layer) => transportTo(workAddress(as, workId, layer));

/** Where anything in a teacher's queue is: one of their boards, or their marks or help on a student's work. */
export const boardAddress = (userId: string, boardId: string): Address =>
  boardId.startsWith(MARKS)
    ? workAddress(userId, boardId.slice(MARKS.length), "marks")
    : boardId.startsWith(HELP)
      ? workAddress(userId, boardId.slice(HELP.length), "help")
      : { path: `boards/${encodeURIComponent(boardId)}`, as: userId };

export const boardTransport = (userId: string, boardId: string) => transportTo(boardAddress(userId, boardId));
