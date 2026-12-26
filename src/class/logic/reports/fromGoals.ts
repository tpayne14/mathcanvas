/**
 * The goals' data (`shared/goals.ts`, with a student's marked work) turned into what the report engine reads
 * (types.ts). Times become calendar dates in the device's own time zone (the school's), so a point made in the evening
 * stays on the day it was made.
 */
import type { GoalLink, GoalWithData, GoalPoint, Measure } from "../../../../shared/goals";
import type { ProfileBody } from "../../../../shared/work";
import type { StaffWork } from "../../../../shared/replies";
import { answerWords } from "../live/answerWords";
import { latestOf } from "../live/latest";
import {
  HELP_LEVELS,
  type GoalInput,
  type MistakeInput,
  type PointInput,
  type ReportInput,
  type SampleInput,
} from "./types";

/** "2027-03-05" for a time in milliseconds, in this device's time zone. */
export function localDay(time: number): string {
  const date = new Date(time);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

export function goalInput(goal: Pick<GoalWithData, "body">): GoalInput {
  const { text, measure, start, target } = goal.body;
  return {
    text,
    measure: {
      kind: measure.kind,
      ...(measure.max !== undefined && { max: measure.max }),
      ...(measure.rubric?.rows.length && { rows: measure.rubric.rows }),
    },
    start: { ...start },
    target: { ...target },
  };
}

export function pointInput(point: GoalPoint, measure: Measure): PointInput {
  const { value, outOf, help, seconds, note } = point.body;
  // A help goal's value is the position in the help scale; say it in words too.
  const level = help ?? (measure.kind === "help" ? HELP_LEVELS[value] : undefined);
  return {
    at: localDay(point.at),
    value,
    source: point.source,
    ...(outOf !== undefined && { outOf }),
    ...(level && { help: level }),
    ...(seconds !== undefined && { seconds }),
    ...(note && { note }),
  };
}

/** The supports a student's profile gives, named as a report says them. */
export function supportNames(profile: ProfileBody | null): string[] {
  if (!profile) return [];
  return [
    profile.extraTime > 1 ? `extra time (${profile.extraTime} times as long)` : "",
    profile.calculator ? "calculator" : "",
    profile.hints ? "hints" : "",
    profile.fewerQuestions ? "fewer questions" : "",
  ].filter(Boolean);
}

/** The student's works the goal's linked questions gave points from, within these dates (ids, newest first). */
export function linkedWorkIds(goal: Pick<GoalWithData, "points">, range: { from: string; to: string }): string[] {
  const inside = goal.points.filter((p) => p.workId && localDay(p.at) >= range.from && localDay(p.at) <= range.to);
  return [...new Set([...inside].reverse().map((p) => p.workId!))];
}

/** The linked questions of this work's assignment, in the assignment's order. */
function linkedQuestions(work: StaffWork, links: readonly GoalLink[], givenOf: (workId: string) => string | undefined) {
  const given = givenOf(work.id);
  const wanted = new Set(links.filter((l) => l.givenId === given).map((l) => l.questionId));
  return work.questions.filter((q) => wanted.has(q.id));
}

const givenOfWorks = (goal: Pick<GoalWithData, "points">) => {
  const map = new Map(goal.points.flatMap((p) => (p.workId && p.givenId ? [[p.workId, p.givenId] as const] : [])));
  return (workId: string) => map.get(workId);
};

/** The teacher's and aides' comments on the linked questions and on the whole of those works. */
export function commentsOf(goal: Pick<GoalWithData, "points" | "links">, works: readonly StaffWork[]): string[] {
  const givenOf = givenOfWorks(goal);
  return works.flatMap((work) =>
    ["", ...linkedQuestions(work, goal.links, givenOf).map((q) => q.id)].flatMap((id) => {
      const comment = work.marks[id]?.comment?.trim();
      return comment ? [`${work.title}: ${comment}`] : [];
    }),
  );
}

/** This student's wrong answers to the linked questions, the same answer to the same question counted together. */
export function mistakesOf(goal: Pick<GoalWithData, "points" | "links">, works: readonly StaffWork[]): MistakeInput[] {
  const givenOf = givenOfWorks(goal);
  const counted = new Map<string, number>();
  for (const work of works) {
    const { answers, results } = latestOf(work);
    for (const question of linkedQuestions(work, goal.links, givenOf)) {
      const answer = answers[question.id];
      const verdict = results[question.id]?.verdict;
      if (!answer || (verdict !== "wrong" && verdict !== "partly")) continue;
      const words = `“${answerWords(question, answer) || "nothing written"}” to “${question.prompt}”`;
      counted.set(words, (counted.get(words) ?? 0) + 1);
    }
  }
  return [...counted].map(([answer, count]) => ({ answer, count }));
}

export interface ReportExtras {
  student: string;
  profile: ProfileBody | null;
  comments?: string[];
  samples?: SampleInput[];
  mistakes?: MistakeInput[];
}

export function reportInput(goal: GoalWithData, extras: ReportExtras): ReportInput {
  return {
    goal: goalInput(goal),
    points: goal.points.map((p) => pointInput(p, goal.body.measure)),
    student: extras.student,
    supports: supportNames(extras.profile),
    comments: extras.comments ?? [],
    samples: extras.samples ?? [],
    mistakes: extras.mistakes ?? [],
  };
}
