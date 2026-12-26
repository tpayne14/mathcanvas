import { describe, expect, it } from "vitest";
import type { GoalWithData } from "../../../../shared/goals";
import { inTurns, summarize } from "./load";

const goal = (points: GoalWithData["points"]): GoalWithData => ({
  id: "g1",
  studentId: "s1",
  madeBy: "u1",
  madeAt: 1,
  endedAt: null,
  version: 1,
  body: {
    text: "Solve",
    measure: { kind: "percent" },
    start: { value: 20, at: "2027-01-01" },
    target: { value: 80, by: "2027-06-01" },
    notes: "",
  },
  points,
  links: [],
});

const point = (day: number, value: number) => ({
  id: `p${day}`,
  goalId: "g1",
  at: new Date(2027, 1, day, 12).getTime(),
  by: "u1",
  source: "typed" as const,
  body: { value, outOf: 10 },
});

describe("a goal at a glance", () => {
  it("says there is nothing yet", () => {
    expect(summarize(goal([]))).toEqual({ points: 0, latest: null, status: "noData" });
  });

  it("says the latest result and whether the goal is met", () => {
    expect(summarize(goal([point(3, 5), point(4, 9)]))).toEqual({
      points: 2,
      latest: { value: "90% correct", on: "2027-02-04" },
      status: "met",
    });
  });
});

describe("reading in turns", () => {
  it("keeps the order and never runs more than four at once", async () => {
    let running = 0;
    let most = 0;
    const out = await inTurns([1, 2, 3, 4, 5, 6, 7, 8, 9], async (n) => {
      most = Math.max(most, ++running);
      await Promise.resolve();
      running--;
      return n * 2;
    });
    expect(out).toEqual([2, 4, 6, 8, 10, 12, 14, 16, 18]);
    expect(most).toBe(4);
  });
});
