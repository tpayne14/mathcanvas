import { describe, expect, it } from "vitest";
import { parsePath, pathOf } from "../router";
import { parseGoals, parsePoint } from "../../../../shared/goals";
import { parseServerMessage } from "../../../../shared/live";
import * as replies from "../../../../shared/replies";
import { parseProfile } from "../../../../shared/work";
import { decodeUpdates } from "../../../../shared/boards";
import { ApiFailure } from "../api";
import { licensed } from "../license";
import { demoFetch } from "./install";
import { DEMO_CLASS } from "./names";
import { createDemoServer } from "./server";

const server = createDemoServer();
const get = async (path: string, query = "") =>
  server.respond("GET", path, new URLSearchParams(query), undefined).json() as Promise<unknown>;
const bytes = async (path: string, query = "") =>
  decodeUpdates(new Uint8Array(await server.respond("GET", path, new URLSearchParams(query), undefined).arrayBuffer()));
const change = (method: string, path: string, body?: unknown) =>
  server.respond(method, path, new URLSearchParams(), body);

describe("the demo class's server", () => {
  it("answers every screen's question in the server's own shapes", async () => {
    const me = replies.parseMe(await get("auth/me"));
    expect(licensed(me)).toBe(true);
    const { classes } = replies.parseClasses(await get("classes"));
    expect(classes.map((c) => c.id)).toEqual([DEMO_CLASS]);
    const { students } = replies.parseStudents(await get(`classes/${DEMO_CLASS}/students`));
    expect(students.map((s) => s.name)).toContain("Maximiliano-Alexander V.");
    replies.parseStaffList(await get(`classes/${DEMO_CLASS}/staff`));
    replies.parseClassCodeOpen(await get(`classes/${DEMO_CLASS}/code`));
    replies.parseWaiting(await get(`classes/${DEMO_CLASS}/waiting`));
    replies.parseJoins(await get(`classes/${DEMO_CLASS}/joins`));
    replies.parseBoards(await get("boards"));
    const { given } = replies.parseGivenList(await get(`classes/${DEMO_CLASS}/given`));
    expect(given).toHaveLength(3);
    for (const g of given) {
      const detail = replies.parseGivenDetail(await get(`given/${g.id}`));
      replies.parseKeys(detail.questions, await get(`given/${g.id}/key`));
      for (const s of detail.students) replies.parseStaffWork(await get(`work/${s.workId}`));
    }
    for (const s of students) {
      parseProfile(await get(`students/${s.id}/profile`));
      replies.parseCaseManagers(await get(`students/${s.id}/case-managers`));
      parseGoals(await get(`students/${s.id}/goals`));
    }
    expect((await bytes("work/demo-given-1-demo-student-1/updates", "after=0")).updates).toHaveLength(1);
    expect((await bytes("work/demo-given-1-demo-student-1/updates", "after=0&layer=help")).latest).toBe(0);
  });

  it("changes its own copy for marking, the live screens and a data point", async () => {
    const workId = "demo-given-2-demo-student-2";
    change("PUT", `work/${workId}/marks`, {
      marks: [{ questionId: null, done: false, points: null, comment: "Look again" }],
    });
    const work = replies.parseStaffWork(await get(`work/${workId}`));
    expect(work.marks[""]!.comment).toBe("Look again");
    expect(work.mark.done).toBe(false);

    const states: string[] = [];
    server.listen((state) => states.push(JSON.stringify(state)));
    change("POST", `classes/${DEMO_CLASS}/live/pause`, { paused: true, words: "Eyes up" });
    change("POST", `classes/${DEMO_CLASS}/live/clear-stuck`, { studentId: "demo-student-1" });
    const last = parseServerMessage(states.at(-1));
    expect(last).toMatchObject({ type: "state", paused: true, words: "Eyes up" });
    expect(last.type === "state" && last.role === "staff" && last.students.some((s) => s.stuck)).toBe(false);

    const before = parseGoals(await get("students/demo-student-1/goals")).goals[0]!.points.length;
    parsePoint(
      await change("POST", "students/demo-student-1/goals/demo-goal-1/points", {
        at: Date.now(),
        body: { value: 90, outOf: 100 },
      }).json(),
    );
    expect(parseGoals(await get("students/demo-student-1/goals")).goals[0]!.points).toHaveLength(before + 1);
  });

  it("keeps nothing of any other change, and says so", () => {
    for (const [method, path] of [
      ["POST", "classes"],
      ["DELETE", `classes/${DEMO_CLASS}`],
      ["POST", `classes/${DEMO_CLASS}/students`],
      ["POST", "auth/sign-out"],
    ] as const)
      expect(() => change(method, path, {})).toThrow(new ApiFailure("demo"));
  });

  it("stands between the page and this site's /api only", async () => {
    const real: string[] = [];
    const fetch = demoFetch(createDemoServer(), (async (input: string) => {
      real.push(input);
      return new Response("");
    }) as typeof globalThis.fetch);
    await fetch("/api/classes");
    await fetch("/sre-mathmaps/en.json");
    expect(real).toEqual(["/sre-mathmaps/en.json"]);
  });

  it("has addresses of its own, and no whole boards", () => {
    expect(parsePath("/class/demo")).toEqual({ name: "classes" });
    expect(parsePath(`/class/demo/${DEMO_CLASS}/live`)).toEqual({ name: "live", classId: DEMO_CLASS });
    for (const path of ["/class/demo/boards", "/class/demo/board/b1", `/class/demo/${DEMO_CLASS}/live/w1`])
      expect(parsePath(path)).toEqual({ name: "not-in-demo" });
    expect(parsePath("/class/license")).toEqual({ name: "license" });
    window.history.replaceState(null, "", "/class/demo");
    expect(pathOf({ name: "goals", classId: DEMO_CLASS })).toBe(`/class/demo/${DEMO_CLASS}/goals`);
    window.history.replaceState(null, "", "/class");
    expect(pathOf({ name: "classes" })).toBe("/class");
  });
});
