import { describe, expect, it } from "vitest";
import type { GoalBody, GoalPoint, GoalWithData, MeasureKind } from "../../../../shared/goals";
import type { StaffWork } from "../../../../shared/replies";
import { commentsOf, linkedWorkIds, localDay, mistakesOf, reportInput, supportNames } from "./fromGoals";
import { buildReport, layoutReport, pointsTable } from "./layout";
import { numbersOf } from "./numbers";

const at = (day: number, hour = 12) => new Date(2027, 2, day, hour).getTime();

const point = (id: string, body: GoalPoint["body"], more: Partial<GoalPoint> = {}): GoalPoint => ({
  id,
  goalId: "g1",
  at: at(5),
  by: "u1",
  source: "typed",
  body,
  ...more,
});

const goalOf = (measure: GoalBody["measure"], points: GoalPoint[], start = 1, target = 2): GoalWithData => ({
  id: "g1",
  studentId: "s1",
  madeBy: "u1",
  madeAt: 1,
  endedAt: null,
  version: 1,
  body: {
    text: "Solve",
    measure,
    start: { value: start, at: "2027-01-01" },
    target: { value: target, by: "2027-06-01" },
    notes: "private",
  },
  points,
  links: [{ givenId: "given1", questionId: "q1" }],
});

const RANGE = { from: "2027-01-01", to: "2027-12-31" };
const numbers = (goal: GoalWithData) => {
  const input = reportInput(goal, { student: "Ana R.", profile: null });
  return { input, data: numbersOf(input.goal, input.points, RANGE).data.map((d) => d.value) };
};

describe("goals to a report's input", () => {
  it("dates a time by the device's own day, late in the evening too", () => {
    expect(localDay(at(5, 23))).toBe("2027-03-05");
    expect(localDay(at(5, 0))).toBe("2027-03-05");
  });

  const cases: [MeasureKind, GoalBody["measure"], GoalPoint["body"], number][] = [
    ["percent", { kind: "percent" }, { value: 4, outOf: 5 }, 80],
    ["count", { kind: "count", max: 10 }, { value: 4, outOf: 5 }, 8],
    ["help", { kind: "help" }, { value: 2, help: "hint" }, 2],
    ["rubric", { kind: "rubric", max: 4, rubric: { rows: ["Shows work"] } }, { value: 3, outOf: 4 }, 3],
    ["time", { kind: "time" }, { value: 90 }, 90],
  ];
  it.each(cases)("measures a %s point", (_kind, measure, body, expected) => {
    expect(numbers(goalOf(measure, [point("p1", body)])).data).toEqual([expected]);
  });

  it("measures a question's points: right or wrong, and the time of the only question", () => {
    const from = { source: "question" as const, workId: "w1", givenId: "given1", questionId: "q1" };
    expect(numbers(goalOf({ kind: "percent" }, [point("p1", { value: 1, outOf: 1 }, from)])).data).toEqual([100]);
    const timed = goalOf({ kind: "time" }, [point("p1", { value: 45, seconds: 45 }, from)]);
    expect(numbers(timed).data).toEqual([45]);
  });

  it("keeps the rubric's rows, the help in words and notes, and leaves the goal's private notes out", () => {
    const goal = goalOf({ kind: "rubric", max: 4, rubric: { rows: ["Shows work"] } }, [
      point("p1", { value: 3, outOf: 4, help: "reminder", note: "Good day" }),
    ]);
    const input = reportInput(goal, { student: "Ana R.", profile: null });
    expect(input.goal.measure).toEqual({ kind: "rubric", max: 4, rows: ["Shows work"] });
    expect(input.points[0]).toMatchObject({ help: "reminder", note: "Good day", at: "2027-03-05" });
    expect(JSON.stringify(input)).not.toContain("private");
    const report = buildReport(input, { range: RANGE });
    expect(pointsTable(report).head).toEqual(["Date", "Result", "Help", "Note", "From"]);
    expect(JSON.stringify(layoutReport(report, { iep: false }))).toContain("Shows work");
  });

  it("names the supports of a student's profile", () => {
    expect(supportNames(null)).toEqual([]);
    expect(supportNames({ extraTime: 1, hints: false, calculator: false, fewerQuestions: false, version: 0 })).toEqual(
      [],
    );
    expect(supportNames({ extraTime: 1.5, hints: true, calculator: true, fewerQuestions: true, version: 2 })).toEqual([
      "extra time (1.5 times as long)",
      "calculator",
      "hints",
      "fewer questions",
    ]);
  });
});

const work = (verdict: "right" | "wrong", text: string, id = "w1"): StaffWork =>
  ({
    id,
    title: "Doubles",
    questions: [
      { id: "q1", type: "number", prompt: "Five and five?", points: null },
      { id: "q2", type: "number", prompt: "Not linked", points: null },
    ],
    entries: ["q1", "q2"].map((q) => ({
      id: `${id}-${q}`,
      questionId: q,
      answer: { text },
      deviceAt: 1,
      n: 0,
    })),
    results: {
      q1: { entryId: `${id}-q1`, verdict },
      q2: { entryId: `${id}-q2`, verdict: "wrong" },
    },
    marks: {
      "": { done: null, points: null, comment: "Count again.", by: "u1", at: 1 },
      q2: { done: null, points: null, comment: "Not linked comment", by: "u1", at: 1 },
    },
  }) as unknown as StaffWork;

describe("comments and mistakes of linked work", () => {
  const goal = goalOf(
    { kind: "percent" },
    ["w1", "w2", "w3"].map((w, i) =>
      point(w, { value: 0, outOf: 1 }, { source: "question", workId: w, givenId: "given1", at: at(5 + i) }),
    ),
  );

  it("lists the works with points in the dates, newest first", () => {
    expect(linkedWorkIds(goal, { from: "2027-03-06", to: "2027-03-31" })).toEqual(["w3", "w2"]);
  });

  it("counts the same wrong answer to a linked question together, and right answers not at all", () => {
    expect(mistakesOf(goal, [work("wrong", "11"), work("wrong", "11", "w2"), work("right", "10", "w3")])).toEqual([
      { answer: "“11” to “Five and five?”", count: 2 },
    ]);
  });

  it("takes comments on the whole work and linked questions only", () => {
    expect(commentsOf(goal, [work("wrong", "11")])).toEqual(["Doubles: Count again."]);
  });
});
