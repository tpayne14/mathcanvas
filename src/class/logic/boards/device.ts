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

/** A student's board opened from the live screens: the teacher's changes to the work itself wait under this id. */
const HELP = "help-";
export const helpBoard = (workId: string) => `${HELP}${workId}`;

/** Where a student's work is (and a teacher's marks on it, in their own layer). */
export const workAddress = (as: string, workId: string, layer?: "marks"): Address => ({
  path: `work/${encodeURIComponent(workId)}`,
  as,
  clocks: true,
  ...(layer && { layer }),
});

export const workTransport = (as: string, workId: string, layer?: "marks") =>
  transportTo(workAddress(as, workId, layer));

/** Where anything in a teacher's queue is: one of their boards, their marks on a work, or their help on one. */
export const boardAddress = (userId: string, boardId: string): Address =>
  boardId.startsWith(MARKS)
    ? workAddress(userId, boardId.slice(MARKS.length), "marks")
    : boardId.startsWith(HELP)
      ? workAddress(userId, boardId.slice(HELP.length))
      : { path: `boards/${encodeURIComponent(boardId)}`, as: userId };

export const boardTransport = (userId: string, boardId: string) => transportTo(boardAddress(userId, boardId));
