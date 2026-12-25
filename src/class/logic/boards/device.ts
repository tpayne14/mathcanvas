/** Where one person's online boards are kept on this device, and the way to the server for each. */
import { studentStorageName, UNSENT } from "../../../persistence/studentDevice";
import type { Names, SyncOptions } from "../sync/sync";
import { transportTo } from "../sync/transport";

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

/** Where a student's work is read (and a teacher's marks on it, in their own layer). */
export const workTransport = (as: string, workId: string, layer?: "marks") =>
  transportTo({ path: `work/${encodeURIComponent(workId)}`, as, clocks: true, ...(layer && { layer }) });

/** The way to the server for anything in a teacher's queue: one of their boards, or their marks on a work. */
export const boardTransport = (userId: string, boardId: string) =>
  boardId.startsWith(MARKS)
    ? workTransport(userId, boardId.slice(MARKS.length), "marks")
    : transportTo({ path: `boards/${encodeURIComponent(boardId)}`, as: userId });
