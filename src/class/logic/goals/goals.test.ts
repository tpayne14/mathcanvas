import { afterEach, describe, expect, it, vi } from "vitest";
import { parseGoalBody, parseGoals, parseLinksWrite, parsePointBody, type GoalsBody } from "../../../../shared/goals";
import { ApiFailure, type Failure } from "../api";
import { createGoals, goalsApi, type GoalsApi } from "./goals";

const goal = {
  id: "g1",
  studentId: "s1",
  madeBy: "u1",
  madeAt: 1,
  endedAt: null,
  version: 1,
  body: {
    text: "Solve equations",
    measure: { kind: "percent" as const },
    start: { value: 20, at: "2027-01-10" },
    target: { value: 80, by: "2027-06-10" },
    notes: "",
  },
  points: [{ id: "p1", goalId: "g1", at: 5, by: null, source: "question" as const, body: { value: 1, outOf: 2 } }],
  links: [{ givenId: "given1", questionId: "question-one" }],
};

/** A server that answers as told, and remembers what was asked. */
function server() {
  const state: { fail: Failure | null; did: string[] } = { fail: null, did: [] };
  const run = async (what: string) => {
    state.did.push(what);
    if (state.fail && what !== "load") throw new ApiFailure(state.fail);
  };
  const api: GoalsApi = {
    async load() {
      await run("load");
      return { goals: [goal] };
    },
    make: () => run("make"),
    change: () => run("change"),
    end: () => run("end"),
    remove: () => run("remove"),
    addPoint: () => run("addPoint"),
    changePoint: () => run("changePoint"),
    removePoint: () => run("removePoint"),
    link: () => run("link"),
    unlink: () => run("unlink"),
    exported: () => run("exported"),
  };
  return { api, state };
}

afterEach(() => vi.unstubAllGlobals());

describe("a student's goals", () => {
  it("reads them, and again after each change", async () => {
    const { api, state } = server();
    const goals = createGoals(api);
    expect(goals.store.getState().status).toBe("loading");
    await goals.load({ from: 3 });
    expect(goals.store.getState()).toMatchObject({ status: "ready", range: { from: 3 }, goals: [{ id: "g1" }] });
    await goals.addPoint("g1", { at: 1, body: { value: 1, outOf: 1 } });
    await goals.link("g1", { givenId: "given1", questionIds: ["question-one"] });
    expect(state.did).toEqual(["load", "addPoint", "load", "link", "load"]);
    expect(goals.store.getState()).toMatchObject({ busy: false, failure: null, range: { from: 3 } });
  });

  it("says what went wrong, keeps what was read, and reads again after a conflict", async () => {
    const { api, state } = server();
    const goals = createGoals(api);
    await goals.load();
    state.fail = "offline";
    expect(await goals.remove("g1")).toBe("offline");
    expect(goals.store.getState()).toMatchObject({ failure: "offline", status: "ready", goals: [{ id: "g1" }] });
    state.fail = "conflict";
    state.did.length = 0;
    expect(await goals.end("g1", 1)).toBe("conflict");
    expect(state.did).toEqual(["end", "load"]);
    expect(goals.store.getState().failure).toBe("conflict");
    expect(await goals.exported()).toBe("conflict");
    state.fail = null;
    expect(await goals.exported()).toBeNull();
  });

  it("fails the screen only when nothing was ever read, and shows only the latest read", async () => {
    const { api } = server();
    const answers: ((value: GoalsBody) => void)[] = [];
    const goals = createGoals({ ...api, load: () => new Promise((resolve) => answers.push(resolve)) });
    const first = goals.load();
    const second = goals.load({ to: 9 });
    answers[1]!({ goals: [] });
    answers[0]!({ goals: [goal] });
    await Promise.all([first, second]);
    expect(goals.store.getState()).toMatchObject({ status: "ready", goals: [], range: { to: 9 } });

    const broken = createGoals({ ...api, load: () => Promise.reject(new ApiFailure("not_found")) });
    await broken.load();
    expect(broken.store.getState()).toMatchObject({ status: "failed", failure: "not_found" });
  });

  it("asks the server as the signed-in person", async () => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      asked.push(`${init.method} ${url}`);
      return Response.json(url.includes("exports") || init.method === "DELETE" ? { status: "ok" } : { goals: [] });
    });
    const api = goalsApi("u1", "s1");
    await api.load({ from: 1, to: 2 });
    await api.unlink("g1", { givenId: "given1", questionIds: ["question-one"] });
    await api.exported();
    expect(asked).toEqual([
      "GET /api/students/s1/goals?as=u1&from=1&to=2",
      "DELETE /api/students/s1/goals/g1/links?as=u1",
      "POST /api/students/s1/goal-exports?as=u1",
    ]);
  });
});

describe("what crosses the network", () => {
  it("is read back as it was sent", () => {
    expect(parseGoals(JSON.parse(JSON.stringify({ goals: [goal] })))).toEqual({ goals: [goal] });
  });

  it("is refused when it isn't a goal, a point or a link", () => {
    const body = goal.body;
    for (const bad of [
      { ...body, text: "  " },
      { ...body, measure: { kind: "speed" } },
      { ...body, measure: { kind: "count" } },
      { ...body, start: { value: 101, at: "2027-01-10" } },
      { ...body, target: { value: 80, by: "2027-02-30" } },
      { ...body, target: { value: 80, by: "2026-01-01" } },
    ])
      expect(() => parseGoalBody(bad), JSON.stringify(bad)).toThrow();
    expect(parsePointBody({ value: 3 }, { kind: "rubric", max: 4 })).toEqual({ value: 3, outOf: 4 });
    expect(parsePointBody({ value: 90, seconds: 90, extra: "x" }, { kind: "time" })).toEqual({
      value: 90,
      seconds: 90,
    });
    expect(() => parsePointBody({ value: 1 }, { kind: "help" })).toThrow();
    expect(() => parsePointBody({ value: 5 }, { kind: "rubric", max: 4 })).toThrow();
    expect(() => parseLinksWrite({ givenId: "g", questionIds: [] })).toThrow();
  });
});
