import { describe, expect, it } from "vitest";
import type { GoalBody, GoalPoint } from "../../../../shared/goals";
import { checkGoal, checkPoint, emptyGoal, emptyPoint, goalForm, pointForm } from "./form";

const filled = {
  ...emptyGoal("2027-01-05"),
  text: "Solve",
  startValue: "20",
  targetValue: "80",
  targetBy: "2027-06-01",
};

const body = (measure: GoalBody["measure"]): GoalBody => ({
  text: "Solve",
  measure,
  start: { value: 0, at: "2027-01-05" },
  target: { value: 0, by: "2027-06-01" },
  notes: "",
});

describe("the goal form", () => {
  it("makes a goal from what is typed, and reads it back", () => {
    const checked = checkGoal(filled);
    expect(checked).toMatchObject({ body: { measure: { kind: "percent" }, start: { value: 20 } } });
    if ("body" in checked) expect(checkGoal(goalForm(checked.body))).toEqual(checked);
  });

  it("says which box is wrong", () => {
    const problem = (more: object) => {
      const out = checkGoal({ ...filled, ...more });
      return "problem" in out ? out.problem : null;
    };
    expect(problem({ text: "  " })).toBe("text");
    expect(problem({ startValue: "101" })).toBe("startValue");
    expect(problem({ targetValue: "" })).toBe("targetValue");
    expect(problem({ targetBy: "2027-01-01" })).toBe("order");
    expect(problem({ kind: "count", max: "0" })).toBe("max");
    expect(problem({ kind: "help", startValue: "1.5" })).toBe("startValue");
  });

  it("keeps a rubric's rows, one a line", () => {
    const out = checkGoal({
      ...filled,
      kind: "rubric",
      max: "4",
      rows: "Shows work\n\n Answers ",
      targetValue: "4",
      startValue: "1",
    });
    expect(out).toMatchObject({ body: { measure: { max: 4, rubric: { rows: ["Shows work", "Answers"] } } } });
  });
});

describe("the data point form", () => {
  const percent = body({ kind: "percent" });

  it("makes a point at noon on its day", () => {
    const out = checkPoint({ ...emptyPoint("2027-02-03", percent), value: "4", outOf: "5" }, percent);
    expect(out).toEqual({ write: { at: new Date(2027, 1, 3, 12).getTime(), body: { value: 4, outOf: 5 } } });
  });

  it("asks for help on a help goal, seconds on a time goal, and no more right than asked", () => {
    const help = body({ kind: "help" });
    expect(checkPoint(emptyPoint("2027-02-03", help), help)).toEqual({ problem: "help" });
    const time = body({ kind: "time" });
    expect(checkPoint({ ...emptyPoint("2027-02-03", time), value: "90" }, time)).toMatchObject({
      write: { body: { value: 90 } },
    });
    expect(checkPoint({ ...emptyPoint("2027-02-03", percent), value: "6", outOf: "5" }, percent)).toEqual({
      problem: "value",
    });
    const count = body({ kind: "count", max: 8 });
    expect(emptyPoint("2027-02-03", count).outOf).toBe("8");
  });

  it("changes only the help and note of a point from a question", () => {
    const point: GoalPoint = {
      id: "p",
      goalId: "g",
      at: 123,
      by: null,
      source: "question",
      body: { value: 1, outOf: 1 },
    };
    const out = checkPoint({ ...pointForm(point), note: "Guessed", help: "hint", value: "0" }, percent, point);
    expect(out).toEqual({ write: { at: 123, body: { value: 1, outOf: 1, help: "hint", note: "Guessed" } } });
  });
});
