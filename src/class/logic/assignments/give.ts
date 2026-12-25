/**
 * Giving an assignment to a class: what has to be right first (with why not), who answers fewer questions, and a
 * preview of what a student will see. The server freezes what it has saved, so nothing is given until this device's
 * work is all there.
 */
import { parseQuestions, type Question, type Settings } from "../../../../shared/questions";
import { variation } from "../../../../shared/variation";
import type { LeaveOut } from "../../../../shared/work";
import type { Status } from "../sync/sync";
import type { Audit } from "./board";
import { toServer, type Content } from "./content";
import type { AssignmentState } from "./open";

export type NotReady =
  "no-questions" | "clash" | "unplaced" | "empty-box" | "missing-key" | "questions-not-saved" | "board-not-saved";

export function notReady(content: Content, audit: Audit, state: AssignmentState, board: Status): NotReady[] {
  const out: NotReady[] = [];
  const { questions, keys } = toServer(content);
  if (questions.length === 0) out.push("no-questions");
  if (state.saved.clashes.length) out.push("clash");
  if (audit.unplaced.length) out.push("unplaced");
  if (audit.empty.length) out.push("empty-box");
  try {
    parseQuestions(questions, keys);
  } catch {
    out.push("missing-key");
  }
  if (state.outcome !== "saved" || state.notKept) out.push("questions-not-saved");
  // Only an answer from the server, with nothing waiting, is saved online.
  if (board.server !== "synced" || board.unsent > 0 || board.bad > 0 || board.device === "failed")
    out.push("board-not-saved");
  return out;
}

/** Every other question, as the server does for a student with fewer questions. */
export const everyOther = (questions: readonly Question[]) => questions.filter((_, i) => i % 2 === 1).map((q) => q.id);

/**
 * What to send as left out: for each student being given fewer (or whose support says so, and the teacher chose none),
 * exactly the questions chosen.
 */
export function leaveOut(
  students: readonly string[],
  withSupport: ReadonlySet<string>,
  chosen: Readonly<Record<string, readonly string[]>>,
  questions: readonly Question[],
): LeaveOut {
  const known = new Set(questions.map((q) => q.id));
  return Object.fromEntries(
    students.flatMap((student) => {
      const picked = chosen[student];
      if (!picked && !withSupport.has(student)) return [];
      return [[student, (picked ?? everyOther(questions)).filter((id) => known.has(id))]];
    }),
  );
}

/**
 * An example of a student's copy: their questions, numbers and order, and never a key. The real numbers and order are
 * drawn by the server when it is given.
 */
export function previewFor(content: Content, seed: number, left: readonly string[]): Question[] {
  const { questions, keys, settings } = toServer(content) as ReturnType<typeof toServer> & { settings: Settings };
  return variation(questions, keys, settings, seed, left).questions;
}
