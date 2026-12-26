/**
 * What to offer, from the class's role and dates. Only for showing: the server decides (server/src/access), and a
 * button shown wrongly gets a refusal, never the thing.
 */
import type { ClassBody } from "../../../shared/classes";

/** The same day the server uses (server/src/access/dates.ts): the westernmost US states'. */
export const todayFor = (now: number) => new Date(now - 10 * 60 * 60 * 1000).toISOString().slice(0, 10);

export const leads = (c: ClassBody) => c.role === "teacher" || c.role === "co-teacher";

export const isOpen = (c: ClassBody, now = Date.now()) =>
  c.status === "active" && todayFor(now) <= c.deleteOn && (c.endsOn === null || todayFor(now) <= c.endsOn);

export const may = (c: ClassBody, now = Date.now()) => ({
  /** Change the class, its students and its staff list. */
  change: leads(c) && isOpen(c, now),
  /** Download the list, see and take away staff, delete the class: ended or not. */
  manage: leads(c),
  /** Run the live screens: watch, pause, show, ask, and write on a board to help. Not a case manager. */
  live: (leads(c) || c.role === "aide") && isOpen(c, now),
  /** Type marks and comments on students' work (an aide's are recorded as theirs). Not a case manager. */
  mark: (leads(c) || c.role === "aide") && isOpen(c, now),
  /** Make, change, end and delete a student's goals. Not an aide; a linked case manager (no role) may. */
  goalsChange: (leads(c) && isOpen(c, now)) || c.role === null,
  /** Add, change and remove a goal's data points: aides too. */
  goalsAdd: ((leads(c) || c.role === "aide") && isOpen(c, now)) || c.role === null,
});
