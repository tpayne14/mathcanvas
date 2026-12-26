/**
 * The demo class: a made-up class with made-up students, made afresh each time it is opened and held in the page's
 * memory only. Shapes are the server's own, so the screens read them through shared/ as they read the server's.
 */
import type { MeBody } from "../../../../shared/auth";
import type { ClassBody, StudentBody } from "../../../../shared/classes";
import type { GoalWithData } from "../../../../shared/goals";
import { DEFAULT_SETTINGS, type Keys, type Question, type Settings } from "../../../../shared/questions";
import type { LiveStudent } from "../../../../shared/live";
import type { Mark, TeacherMark } from "../../../../shared/marking";
import type { GivenDetail, StaffWork } from "../../../../shared/replies";
import { DEMO_CLASS, DEMO_TEACHER } from "./names";

const SCHOOL = "demo-school";

const DAY = 86_400_000;

/** A date as "2027-06-10", `days` from `now`. */
const date = (now: number, days: number) => new Date(now + days * DAY).toISOString().slice(0, 10);

export const DEMO_ME: MeBody = {
  user: { id: DEMO_TEACHER, name: "Demo Teacher", email: "demo@example.com", owner: false },
  organizations: [
    { id: SCHOOL, name: "Demo School", kind: "school", admin: false, license: { live: true, until: null } },
  ],
};

const NAMES = [
  "Maximiliano-Alexander V.",
  "Anastasia-Guinevere O.",
  "Bo K.",
  "Priya R.",
  "Jamal T.",
  "Wren L.",
  "Mateo-Sebastián G.",
  "Lin Z.",
];

interface Ask {
  prompt: string;
  answer: string;
}

const ASSIGNMENTS: { id: string; title: string; days: number; points: boolean; asks: Ask[] }[] = [
  {
    id: "demo-given-1",
    title: "Linear equations: solve, check and explain each step",
    days: 2,
    points: true,
    asks: [
      { prompt: "Solve 2x + 5 = 13", answer: "4" },
      { prompt: "Solve 3x − 4 = 11", answer: "5" },
      { prompt: "Solve x/2 + 7 = 10", answer: "6" },
    ],
  },
  {
    id: "demo-given-2",
    title: "Slope from two points",
    days: 6,
    points: false,
    asks: [{ prompt: "What is the slope through (1, 2) and (3, 8)?", answer: "3" }],
  },
  {
    id: "demo-given-3",
    title: "Exit ticket: intercepts",
    days: 9,
    points: true,
    asks: [{ prompt: "Where does y = 2x − 6 cross the x-axis? x =", answer: "3" }],
  },
];

/** What each student has done with each assignment: wrong answers are by question number. */
type Done = "none" | "started" | "handed" | "returned";
const PROGRESS: [Done, Done, Done][] = [
  ["started", "handed", "handed"],
  ["handed", "handed", "started"],
  ["handed", "returned", "none"],
  ["handed", "handed", "handed"],
  ["started", "none", "none"],
  ["handed", "handed", "handed"],
  ["none", "started", "none"],
  ["handed", "handed", "started"],
];
const WRONG: Record<number, number[]> = { 1: [2], 3: [1], 7: [3] };
const LIVE: ["stuck" | "here" | "away"][number][] = ["stuck", "here", "here", "here", "away", "here", "away", "here"];

export interface DemoWork {
  work: StaffWork;
  givenId: string;
  offline: boolean;
}

export interface Demo {
  now: number;
  c: ClassBody;
  students: StudentBody[];
  given: GivenDetail[];
  works: Map<string, DemoWork>;
  goals: Map<string, GoalWithData[]>;
  live: LiveStudent[];
}

export const workId = (givenId: string, studentId: string) => `${givenId}-${studentId}`;

const settingsOf = (points: boolean, due: number): Settings => ({ ...DEFAULT_SETTINGS, points, due });

const questionId = (givenId: string, n: number) => `${givenId}-question-${n}`;

function workOf(
  given: (typeof ASSIGNMENTS)[number],
  student: StudentBody,
  index: number,
  done: Done,
  now: number,
): DemoWork {
  const questions: Question[] = given.asks.map((a, i) => ({
    id: questionId(given.id, i + 1),
    type: "number",
    prompt: a.prompt,
    points: given.points ? 2 : null,
  }));
  const keys: Keys = Object.fromEntries(questions.map((q, i) => [q.id, { answer: given.asks[i]!.answer }]));
  const answered = done === "none" ? 0 : done === "started" ? 1 : questions.length;
  const results: StaffWork["results"] = {};
  const entries: StaffWork["entries"] = [];
  let points = 0;
  questions.slice(0, answered).forEach((q, i) => {
    const wrong = WRONG[index]?.includes(i + 1) ?? false;
    const answer = { text: wrong ? "7" : given.asks[i]!.answer };
    const entryId = `${student.id}-${q.id}`;
    entries.push({
      id: entryId,
      questionId: q.id,
      answer,
      check: true,
      deviceAt: now - DAY,
      n: i + 1,
      madeAt: now - DAY,
      receivedAt: now - DAY,
      by: null,
    });
    results[q.id] = {
      verdict: wrong ? "wrong" : "right",
      share: wrong ? 0 : 1,
      answer,
      entryId,
      triesUsed: 1,
      notCounted: {},
    };
    if (!wrong && given.points) points += 2;
  });
  const handed = done === "handed" || done === "returned";
  const mark: Mark = {
    done: handed && questions.every((q) => results[q.id]?.verdict === "right"),
    points: given.points ? points : null,
    outOf: given.points ? questions.length * 2 : null,
    needsLook: false,
  };
  const marks: Record<string, TeacherMark> =
    done === "returned"
      ? {
          "": {
            done: false,
            points: null,
            comment: "Check the second point again.",
            by: DEMO_TEACHER,
            at: now - DAY,
          },
        }
      : {};
  return {
    givenId: given.id,
    offline: false,
    work: {
      id: workId(given.id, student.id),
      studentId: student.id,
      title: given.title,
      status: done === "none" ? "not_started" : done === "handed" ? "handed_in" : done,
      locked: false,
      settings: settingsOf(given.points, now + given.days * DAY),
      questions,
      keys,
      entries,
      results,
      mark,
      marks,
      late: index === 5 && given.id === "demo-given-1",
      offline: false,
      afterTime: false,
      acceptLate: false,
      openedAt: done === "none" ? null : now - 2 * DAY,
      handedInAt: handed ? now - DAY : null,
      handedInDeviceAt: handed ? now - DAY : null,
      round: handed ? 1 : 0,
      returnedAt: done === "returned" ? now - DAY / 2 : null,
    },
  };
}

function goalsOf(studentId: string, now: number): GoalWithData[] {
  const goal = (n: number, text: string, values: number[], target: number): GoalWithData => ({
    id: `demo-goal-${n}`,
    studentId,
    madeBy: DEMO_TEACHER,
    madeAt: now - 60 * DAY,
    endedAt: null,
    version: 1,
    body: {
      text,
      measure: { kind: "percent" },
      start: { value: values[0]!, at: date(now, -60) },
      target: { value: target, by: date(now, 90) },
      notes: "",
    },
    points: values.map((value, i) => ({
      id: `demo-goal-${n}-point-${i + 1}`,
      goalId: `demo-goal-${n}`,
      at: now - (values.length - i) * 7 * DAY,
      by: DEMO_TEACHER,
      source: "typed" as const,
      body: { value, outOf: 100 },
    })),
    links: [],
  });
  if (studentId === "demo-student-1")
    return [
      goal(1, "Solves two-step linear equations with 80% correct.", [40, 55, 60, 70, 75], 80),
      goal(2, "Finds the slope from two points with 75% correct.", [30, 40], 75),
    ];
  if (studentId === "demo-student-4")
    return [goal(3, "Writes each step of a solution with 90% correct.", [60, 80, 85], 90)];
  return [];
}

export function makeDemo(now = Date.now()): Demo {
  const c: ClassBody = {
    id: DEMO_CLASS,
    organizationId: SCHOOL,
    name: "Algebra 1, Period 2",
    status: "active",
    startsOn: date(now, -120),
    endsOn: date(now, 150),
    deleteOn: date(now, 220),
    role: "teacher",
    version: 1,
  };
  const students = NAMES.map((name, i) => ({ id: `demo-student-${i + 1}`, name, version: 1 }));
  const works = new Map<string, DemoWork>();
  const given: GivenDetail[] = ASSIGNMENTS.map((a, at) => {
    const rows = students.map((s, i) => {
      const made = workOf(a, s, i, PROGRESS[i]![at]!, now);
      works.set(made.work.id, made);
      return {
        workId: made.work.id,
        studentId: s.id,
        name: s.name,
        status: made.work.status,
        mark: made.work.mark,
        late: made.work.late,
        offline: false,
        afterTime: false,
      };
    });
    const first = works.get(workId(a.id, students[0]!.id))!.work;
    return {
      id: a.id,
      classId: c.id,
      title: a.title,
      due: now + a.days * DAY,
      test: false,
      givenAt: now - (at + 1) * DAY,
      releasedAt: null,
      settings: first.settings,
      questions: first.questions,
      students: rows,
    };
  });
  return {
    now,
    c,
    students,
    given,
    works,
    goals: new Map(students.map((s) => [s.id, goalsOf(s.id, now)])),
    live: students.map((s, i) => ({
      id: s.id,
      here: LIVE[i] !== "away",
      stuck: LIVE[i] === "stuck",
      answer: null,
    })),
  };
}
