/**
 * What the goal screens read besides one student's goals (goals.ts): every student's goals for the class's tab, the
 * work a class was given (to link questions from) and the marked work behind a goal's points (for a report). Held in
 * the page's memory only. Logic only.
 */
import type { GoalWithData } from "../../../../shared/goals";
import type { StudentBody } from "../../../../shared/classes";
import type { StaffWork } from "../../../../shared/replies";
import { api } from "../endpoints";
import { goalInput, localDay, pointInput } from "../reports/fromGoals";
import { formatValue, numbersOf, type Status } from "../reports/numbers";

/** At most this many reads at once, so a full class doesn't ask for everything together. */
const AT_ONCE = 4;

export async function inTurns<T, R>(items: readonly T[], run: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(AT_ONCE, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        results[i] = await run(items[i]!);
      }
    }),
  );
  return results;
}

export interface GoalSummary {
  points: number;
  /** The latest result, in words ("80% correct"), and its day; null with no result yet. */
  latest: { value: string; on: string } | null;
  status: Status;
}

/** Every date there is, so the whole of a goal's data is looked at. */
const ALL = { from: "0001-01-01", to: "9999-12-31" };

export function summarize(goal: GoalWithData): GoalSummary {
  const input = goalInput(goal);
  const numbers = numbersOf(
    input,
    goal.points.map((p) => pointInput(p, goal.body.measure)),
    ALL,
  );
  return {
    points: goal.points.length,
    latest: numbers.now ? { value: formatValue(input.measure, numbers.now.value), on: numbers.now.at } : null,
    status: numbers.status,
  };
}

export interface StudentGoals {
  student: StudentBody;
  goals: GoalWithData[];
}

export async function loadClassGoals(userId: string, classId: string): Promise<StudentGoals[]> {
  const { students } = await api.students(classId);
  return inTurns(students, async (student) => ({
    student,
    goals: (await api.goals(userId, student.id)).goals,
  }));
}

/** The marked work behind these ids, for the comments and mistakes of a report. */
export const loadWorks = (userId: string, workIds: readonly string[]): Promise<StaffWork[]> =>
  inTurns(workIds, (workId) => api.staffWork(userId, workId));

export interface GivenToStudent {
  givenId: string;
  title: string;
  /** The day it was given. */
  on: string;
  workId: string;
  questions: { id: string; prompt: string }[];
}

/** What this class was given and this student has, newest first. */
export async function loadGivenTo(classId: string, studentId: string): Promise<GivenToStudent[]> {
  const { given } = await api.given(classId);
  const newest = [...given].sort((a, b) => b.givenAt - a.givenAt);
  const found = await inTurns(newest, async (g) => {
    const detail = await api.givenDetail(g.id);
    const mine = detail.students.find((s) => s.studentId === studentId);
    return mine
      ? {
          givenId: g.id,
          title: g.title,
          on: localDay(g.givenAt),
          workId: mine.workId,
          questions: detail.questions.map((q) => ({ id: q.id, prompt: q.prompt })),
        }
      : null;
  });
  return found.filter((g) => g !== null);
}
