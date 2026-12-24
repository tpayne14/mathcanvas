/** Adding students: what was typed or uploaded, which of them may be students one already teaches, what to send. */
import { nameKey, parseRoster, type Roster } from "../../../shared/roster";
import { api } from "./endpoints";

export interface Candidate {
  name: string;
  /** The same name appears earlier in the list. */
  duplicate: boolean;
  /** Students one already teaches with this name, not in this class. Never joined without being asked. */
  matches: string[];
  /** The one chosen as being this student, or null: a new student. */
  sameAs: string | null;
}

export const readRoster = (input: string): Roster => parseRoster(input);

/** The list may be sent: some names, no line that couldn't be read, and not too many. */
export const sendable = (roster: Roster) => roster.rows.length > 0 && !roster.tooMany && roster.problems.length === 0;

export async function findCandidates(classId: string, roster: Roster): Promise<Candidate[]> {
  const { matches } = await api.matches(
    classId,
    roster.rows.map((row) => row.name),
  );
  const byName = new Map(matches.map((m) => [nameKey(m.name), m.students.map((s) => s.id)]));
  return roster.rows.map(({ name, duplicate }) => ({
    name,
    duplicate,
    matches: byName.get(nameKey(name)) ?? [],
    sameAs: null,
  }));
}

/** What to send. A student chosen for two lines is added once, and the other line is a new student. */
export function toAdd(candidates: readonly Candidate[]): ({ name: string } | { studentId: string })[] {
  const used = new Set<string>();
  return candidates.map((candidate) => {
    const studentId = candidate.sameAs;
    if (studentId && !used.has(studentId)) {
      used.add(studentId);
      return { studentId };
    }
    return { name: candidate.name };
  });
}
