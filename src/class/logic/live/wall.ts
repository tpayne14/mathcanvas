/** The wall of boards: who is on it, in what order, and what each is doing. Logic only. */
import type { LiveStudent } from "../../../../shared/live";

export type Presence = "stuck" | "here" | "away";

export interface Tile {
  studentId: string;
  name: string;
  /** Null: the student doesn't have the work on the wall. */
  workId: string | null;
  presence: Presence;
}

export interface Person {
  id: string;
  name: string;
}

export const presenceOf = (student: LiveStudent | undefined): Presence =>
  !student?.here ? "away" : student.stuck ? "stuck" : "here";

/** One tile for each student of the class: those stuck first, then by name. */
export function wallTiles(
  roster: readonly Person[],
  given: readonly { studentId: string; workId: string }[],
  live: readonly LiveStudent[],
): Tile[] {
  const work = new Map(given.map((s) => [s.studentId, s.workId]));
  const now = new Map(live.map((s) => [s.id, s]));
  return roster
    .map((s) => ({
      studentId: s.id,
      name: s.name,
      workId: work.get(s.id) ?? null,
      presence: presenceOf(now.get(s.id)),
    }))
    .sort((a, b) => Number(b.presence === "stuck") - Number(a.presence === "stuck") || a.name.localeCompare(b.name));
}

/**
 * The students who have answered, in the order they first did (so a list without names doesn't follow the alphabet):
 * `before` with those gone taken out and new ones at the end.
 */
export function answerOrder(before: readonly string[], live: readonly LiveStudent[]): string[] {
  const answered = live.filter((s) => s.answer).map((s) => s.id);
  const kept = before.filter((id) => answered.includes(id));
  return [...kept, ...answered.filter((id) => !kept.includes(id))];
}
