/**
 * The class's grid: the students the viewer may see against what was given to the class, and where each student
 * stands on each (docs/phase3-plan.md, "The class page"). Built from what the server answers; no wording here.
 */
import type { StudentBody } from "../../../../shared/classes";
import type { Mark } from "../../../../shared/marking";
import type { GivenDetail } from "../../../../shared/replies";
import type { WorkStatus } from "../../../../shared/work";

export type Flag = "late" | "offline" | "after_time" | "needs_look";

export interface Column {
  givenId: string;
  title: string;
  due: number | null;
  test: boolean;
  givenAt: number;
}

export interface Cell {
  workId: string;
  status: WorkStatus;
  mark: Mark;
  flags: Flag[];
}

export interface Row {
  studentId: string;
  name: string;
  /** One for each column; null where this student wasn't given it. */
  cells: (Cell | null)[];
}

export interface Grid {
  /** Newest given first. */
  columns: Column[];
  rows: Row[];
}

export type Shown = { kind: "points"; points: number; outOf: number } | { kind: "done" } | { kind: "not_yet" };

const handed = (status: WorkStatus) => status === "handed_in" || status === "returned";

/**
 * The mark as the grid shows it, or null while there is nothing to say (not handed in, and nothing typed). The server's
 * `mark` already has the teacher's marks in it.
 */
export function shownMark({ mark, status }: Pick<Cell, "mark" | "status">): Shown | null {
  const { points, outOf, done } = mark;
  if (points !== null && outOf !== null && (handed(status) || done || points > 0))
    return { kind: "points", points, outOf };
  if (done) return { kind: "done" };
  // Handed in, and yet not done: the teacher said so.
  return status === "handed_in" ? { kind: "not_yet" } : null;
}

export function buildGrid(students: readonly StudentBody[], given: readonly GivenDetail[]): Grid {
  const newest = [...given].sort((a, b) => b.givenAt - a.givenAt || (a.id < b.id ? -1 : 1));
  const works = newest.map((g) => new Map(g.students.map((s) => [s.studentId, s])));
  return {
    columns: newest.map((g) => ({ givenId: g.id, title: g.title, due: g.due, test: g.test, givenAt: g.givenAt })),
    rows: students.map((student) => ({
      studentId: student.id,
      name: student.name,
      cells: works.map((byStudent) => {
        const work = byStudent.get(student.id);
        if (!work) return null;
        const flags: Flag[] = [
          ...(work.late ? (["late"] as const) : []),
          ...(work.offline ? (["offline"] as const) : []),
          ...(work.afterTime ? (["after_time"] as const) : []),
          ...(work.mark.needsLook ? (["needs_look"] as const) : []),
        ];
        return { workId: work.workId, status: work.status, mark: work.mark, flags };
      }),
    })),
  };
}
