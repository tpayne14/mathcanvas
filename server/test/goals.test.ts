// Goals over HTTP, on the deployed bundle with a local D1 (docs/phase3-plan.md, "Goals and reports"): who may, the
// points that linked questions give and how they follow the marks, what stays when things are removed, the access log,
// and that nothing about a goal is readable outside its body.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { parseGoal, parseGoals, parsePoint, type Goal, type GoalWithData, type Measure } from "../../shared/goals";
import { NOTICE_VERSION } from "../../shared/join";
import { sessionFor, type Browser, type Reply } from "./client";
import { addStudents, makeClass, startSchool, type School } from "./school";

let school: School;

beforeAll(async () => {
  school = await startSchool();
});
afterAll(() => school?.mf.dispose());

type Teacher = { id: string; email: string; browser: Browser };
type Student = { id: string; browser: Browser };
let org: string;
let tess: Teacher;
let aide: Teacher;
let casey: Teacher;
let klass: string;
let sam: Student;
let lee: Student;

const ok = <T = Record<string, unknown>>(reply: Reply): T => {
  if (reply.status >= 300) throw new Error(`${reply.status} ${reply.text}`);
  return reply.json as T;
};

async function student(id: string) {
  const browser = await sessionFor(school.mf, school.db, { studentId: id });
  ok(await browser.post("/api/student/notice", { version: NOTICE_VERSION }));
  return { id, browser };
}

beforeEach(async () => {
  await school.reset();
  org = await school.organization();
  tess = await school.teacher(org, "tess");
  aide = await school.teacher(org, "ada");
  casey = await school.teacher(org, "casey");
  klass = (await makeClass(tess.browser, org)).id;
  ok(await tess.browser.post(`/api/classes/${klass}/staff`, { email: aide.email, role: "aide" }));
  const [a, b] = await addStudents(tess.browser, klass, "Sam S.", "Lee M.");
  ok(await tess.browser.post(`/api/students/${a!.id}/case-managers`, { email: casey.email }));
  sam = await student(a!.id);
  lee = await student(b!.id);
});

const goalsOf = (studentId: string) => `/api/students/${studentId}/goals`;
const body = (measure: Measure = { kind: "percent" }, text = "Solve one-step equations") => ({
  text,
  measure,
  start: { value: 0, at: "2027-01-10" },
  target: { value: measure.kind === "time" ? 60 : 1, by: "2027-06-10" },
  notes: "",
});
const makeGoal = async (who: Browser = tess.browser, measure?: Measure, studentId = sam.id) =>
  parseGoal(ok(await who.post(goalsOf(studentId), { body: body(measure) })));
const read = async (who: Browser = tess.browser, studentId = sam.id, query = "") =>
  parseGoals(ok(await who.get(`${goalsOf(studentId)}${query}`))).goals;
const only = async () => (await read())[0]!;
const typed = (who: Browser, goal: Goal, at: number, value: object = { value: 1, outOf: 2 }) =>
  who.post(`${goalsOf(goal.studentId)}/${goal.id}/points`, { at, body: value });
const link = (who: Browser, goal: Goal, givenId: string, ...questions: string[]) =>
  who.post(`${goalsOf(goal.studentId)}/${goal.id}/links`, { givenId, questionIds: questions.map(qid) });
const unlink = (who: Browser, goal: Goal, givenId: string, ...questions: string[]) =>
  who.send("DELETE", `${goalsOf(goal.studentId)}/${goal.id}/links`, { givenId, questionIds: questions.map(qid) });

const qid = (name: string) => `question-${name}`;
const QUESTIONS = [
  { id: qid("number"), type: "number", prompt: "What is it?", points: 4 },
  { id: qid("open"), type: "open", prompt: "Explain", points: 2 },
];
const KEYS = { [qid("number")]: { answer: "5" } };

/** Given to the class. */
async function give(settings: object = {}, questions: object[] = QUESTIONS, classId = klass) {
  const made = ok<{ id: string }>(
    await tess.browser.post("/api/assignments", {
      organizationId: org,
      title: "Lines",
      settings: { points: true, ...settings },
      questions,
      keys: KEYS,
    }),
  );
  const given = ok<{ id: string }>(await tess.browser.post(`/api/assignments/${made.id}/give`, { classId }));
  const grid = ok<{ students: { workId: string; studentId: string }[] }>(
    await tess.browser.get(`/api/given/${given.id}`),
  );
  const workOf = (who: { id: string }) => grid.students.find((s) => s.studentId === who.id)?.workId as string;
  return { given: given.id, work: workOf(sam), workOf };
}

let entries = 0;
const entry = (question: string, text: string) => ({
  id: `entry-${String(++entries).padStart(8, "0")}`,
  questionId: qid(question),
  answer: { text },
  check: false,
  deviceAt: Date.now(),
  n: entries,
});
const open = (who: Browser, work: string) => who.post(`/api/work/${work}/open`);
const answer = (who: Browser, work: string, ...list: object[]) =>
  who.post(`/api/work/${work}/answers`, { entries: list, sentAt: Date.now() });
const handIn = (who: Browser, work: string, ...answers: object[]) =>
  who.post(`/api/work/${work}/hand-in`, {
    id: `handin-${++entries}-x`,
    round: 1,
    deviceAt: Date.now(),
    sentAt: Date.now(),
    answers,
  });
const mark = (work: string, question: string | null, value: object) =>
  tess.browser.send("PUT", `/api/work/${work}/marks`, {
    marks: [{ questionId: question && qid(question), ...value }],
  });
const points = async () => (await only()).points;

describe("who may", () => {
  it("lets staff and a linked case manager see and add data, and only leads and the case manager set goals", async () => {
    const goal = await makeGoal();
    for (const who of [tess, aide, casey]) {
      expect((await read(who.browser)).map((g) => g.id)).toEqual([goal.id]);
      ok(await typed(who.browser, goal, 1000));
    }
    expect((await points()).map((p) => p.by).sort()).toEqual([tess.id, aide.id, casey.id].sort());
    await makeGoal(casey.browser);
    // An aide records data; they don't set goals.
    const at = goalsOf(sam.id);
    for (const reply of [
      await aide.browser.post(at, { body: body() }),
      await aide.browser.send("PATCH", `${at}/${goal.id}`, { body: body(), version: 1 }),
      await aide.browser.post(`${at}/${goal.id}/end`, { version: 1 }),
      await aide.browser.send("DELETE", `${at}/${goal.id}`),
      await link(aide.browser, goal, (await give()).given, "number"),
    ])
      expect(reply.status).toBe(404);
  });

  it("refuses everyone else with the same answer as for nothing", async () => {
    const goal = await makeGoal();
    const at = goalsOf(sam.id);
    const elsewhere = await school.organization();
    const other = await school.teacher(elsewhere, "otto");
    const admin = await school.teacher(org, "amy", { admin: true });
    // A teacher of a class Sam isn't in, and a case manager not linked to Sam.
    const bea = await school.teacher(org, "bea");
    const beas = (await makeClass(bea.browser, org, "Other")).id;
    const [kim] = await addStudents(bea.browser, beas, "Kim");
    const unlinked = await school.teacher(org, "uma");
    ok(await bea.browser.post(`/api/students/${kim!.id}/case-managers`, { email: unlinked.email }));
    const nothing = (await tess.browser.get(goalsOf("nobody0000000000000000"))).text;
    for (const who of [other, admin, bea, unlinked, sam, lee]) {
      for (const reply of [
        await who.browser.get(at),
        await who.browser.post(at, { body: body() }),
        await typed(who.browser, goal, 1),
        await who.browser.send("DELETE", `${at}/${goal.id}`),
        await who.browser.post(`/api/students/${sam.id}/goal-exports`),
      ]) {
        expect(reply.status).toBe(404);
        expect(reply.text).toBe(nothing);
      }
    }
    expect((await read())[0]!.points).toEqual([]);
  });

  it("keeps one student's goal out of another's address", async () => {
    const goal = await makeGoal();
    expect((await tess.browser.send("DELETE", `${goalsOf(lee.id)}/${goal.id}`)).status).toBe(404);
    expect((await typed(tess.browser, { ...goal, studentId: lee.id }, 1)).status).toBe(404);
    expect(await read(tess.browser, lee.id)).toEqual([]);
  });

  it("links only work given to this student, in a class whose work the person may see", async () => {
    const goal = await makeGoal();
    const bea = await school.teacher(org, "bea");
    const beas = (await makeClass(bea.browser, org, "Other")).id;
    ok(await bea.browser.post(`/api/classes/${beas}/staff`, { email: tess.email, role: "co-teacher" }));
    ok(await tess.browser.post(`/api/classes/${beas}/students`, { students: [{ studentId: sam.id }] }));
    const { given } = await give({}, QUESTIONS, beas);
    // Bea teaches Sam too, so may link it; a teacher of only the first class may not.
    const cole = await school.teacher(org, "cole");
    ok(await tess.browser.post(`/api/classes/${klass}/staff`, { email: cole.email, role: "co-teacher" }));
    expect((await link(cole.browser, goal, given, "number")).status).toBe(404);
    expect((await link(tess.browser, goal, given, "nope-nope")).status).toBe(404);
    const theirs = await give();
    expect((await link(tess.browser, await makeGoal(tess.browser, undefined, lee.id), given, "number")).status).toBe(
      404,
    );
    ok(await link(cole.browser, goal, theirs.given, "number"));
  });
});

describe("points from linked questions", () => {
  it("counts a question once when handed in, follows the mark, and leaves it removed", async () => {
    const goal = await makeGoal();
    const { given, work } = await give();
    ok(await link(tess.browser, goal, given, "number", "open"));
    ok(await open(sam.browser, work));
    ok(await answer(sam.browser, work, entry("number", "5"), entry("open", "because")));
    // Right, but not handed in: nothing yet.
    expect(await points()).toEqual([]);
    ok(await handIn(sam.browser, work));
    // The open answer is the teacher's to mark.
    expect(await points()).toMatchObject([
      { source: "question", by: null, workId: work, givenId: given, body: { value: 4, outOf: 4 } },
    ]);
    const first = (await points())[0]!;
    expect(await points()).toEqual([first]);

    ok(await mark(work, "open", { points: 1 }));
    ok(await mark(work, "number", { points: 3 }));
    const marked = (await points()).sort((a, b) => a.questionId!.localeCompare(b.questionId!));
    expect(marked.map((p) => [p.questionId, p.body.value, p.by])).toEqual([
      [qid("number"), 3, tess.id],
      [qid("open"), 1, tess.id],
    ]);
    expect(marked[0]!.id).toBe(first.id);
    // The mark taken away: the computer's again, and nothing for what only the teacher could judge.
    ok(await mark(work, "number", {}));
    ok(await mark(work, "open", {}));
    expect(await points()).toMatchObject([{ id: first.id, by: null, body: { value: 4 } }]);

    // A note can be added; the value is the question's.
    const at = `${goalsOf(sam.id)}/${goal.id}/points/${first.id}`;
    const change = (value: object, when = first.at) => aide.browser.send("PATCH", at, { at: when, body: value });
    expect((await change({ value: 1, outOf: 4 })).status).toBe(409);
    expect((await change({ value: 4, outOf: 4 }, 5)).status).toBe(409);
    ok(await change({ value: 4, outOf: 4, help: "hint", note: "with the chart" }));
    ok(await mark(work, "number", { points: 2 }));
    expect(await points()).toMatchObject([{ body: { value: 2, help: "hint", note: "with the chart" } }]);

    ok(await aide.browser.send("DELETE", at));
    expect(await points()).toEqual([]);
    ok(await mark(work, "number", { points: 4 }));
    expect(await points()).toEqual([]);
    // Unlinking forgets that it was removed.
    ok(await unlink(tess.browser, goal, given, "number"));
    ok(await link(tess.browser, goal, given, "number"));
    expect(await points()).toMatchObject([{ body: { value: 4 } }]);
    ok(await unlink(tess.browser, goal, given, "number", "open"));
    expect((await only()).links).toEqual([]);
    expect(await points()).toEqual([]);
  });

  it("counts marks without a hand-in, and right or not where there are no points", async () => {
    const goal = await makeGoal();
    const { given, work } = await give({ points: false }, [{ ...QUESTIONS[0], points: undefined }]);
    ok(await link(tess.browser, goal, given, "number"));
    expect(await points()).toEqual([]);
    ok(await mark(work, "number", { done: false }));
    expect(await points()).toMatchObject([{ by: tess.id, body: { value: 0, outOf: 1 } }]);
    ok(await mark(work, "number", { done: true }));
    expect(await points()).toMatchObject([{ body: { value: 1, outOf: 1 } }]);
    ok(await mark(work, "number", {}));
    expect(await points()).toEqual([]);
  });

  it("never gives a student anything about a held-back test, before or after the point is made", async () => {
    const goal = await makeGoal();
    const { given, work } = await give({ test: { minutes: 30 } });
    ok(await link(tess.browser, goal, given, "number"));
    const opened = await open(sam.browser, work);
    ok(await answer(sam.browser, work, entry("number", "5")));
    expect(await points()).toEqual([]);
    const handed = await handIn(sam.browser, work);
    expect(await points()).toHaveLength(1);
    const seen = await sam.browser.get(`/api/work/${work}`);
    for (const reply of [opened, handed, seen]) expect(reply.text).not.toMatch(/verdict|"share"|"right"|"goal/);
    expect((seen.json as { mark: unknown }).mark).toBeNull();
    for (const path of [goalsOf(sam.id), `${goalsOf(sam.id)}?from=0`]) {
      const reply = await sam.browser.get(path);
      expect(reply.status).toBe(404);
      expect(reply.text).not.toContain("value");
    }
  });

  it("records the time of work with one question, for a goal about time, and counts a test whose time ran out", async () => {
    const goal = await makeGoal(tess.browser, { kind: "time" });
    const one = await give({ test: { minutes: 1 } }, [QUESTIONS[0]!]);
    const two = await give();
    ok(await link(tess.browser, goal, one.given, "number"));
    ok(await link(tess.browser, goal, two.given, "number"));
    for (const { work } of [one, two]) {
      ok(await open(sam.browser, work));
      ok(await answer(sam.browser, work, entry("number", "5")));
    }
    ok(await handIn(sam.browser, two.work));
    // Two questions: how long each took isn't known.
    expect(await points()).toEqual([]);
    // Sam's test ran out without a hand-in: it took as long as it was open for, at most.
    await school.db.prepare("UPDATE works SET opened_at = opened_at - 600000 WHERE id = ?1").bind(one.work).run();
    expect(await points()).toEqual([]);
    ok(await handIn(sam.browser, one.work));
    const [point] = await points();
    expect(point!.body.value).toBeGreaterThanOrEqual(600);
    expect(point!.body.seconds).toBe(point!.body.value);
    expect(point!.body.outOf).toBeUndefined();
  });

  it("takes no links for a goal about help, and no new points once the goal has ended", async () => {
    const help = await makeGoal(tess.browser, { kind: "help" });
    const goal = await makeGoal();
    const { given, work } = await give();
    expect((await link(tess.browser, help, given, "number")).status).toBe(400);
    ok(await link(tess.browser, goal, given, "number"));
    const ended = parseGoal(ok(await tess.browser.post(`${goalsOf(sam.id)}/${goal.id}/end`, { version: 1 })));
    expect(ended.endedAt).toEqual(expect.any(Number));
    await new Promise((resolve) => setTimeout(resolve, 20));
    ok(await open(sam.browser, work));
    ok(await handIn(sam.browser, work, entry("number", "5")));
    expect((await read()).flatMap((g) => g.points)).toEqual([]);
  });

  it("keeps the points, without the ids, when what was given is taken back", async () => {
    const goal = await makeGoal();
    const { given, work } = await give();
    ok(await link(tess.browser, goal, given, "number"));
    ok(await mark(work, "number", { points: 2 }));
    const [before] = await points();
    ok(await tess.browser.send("DELETE", `/api/given/${given}`));
    const after = await only();
    expect(after.links).toEqual([]);
    expect(after.points).toEqual([
      {
        id: before!.id,
        goalId: goal.id,
        at: before!.at,
        by: tess.id,
        source: "question",
        questionId: qid("number"),
        body: before!.body,
      },
    ]);
    ok(await tess.browser.send("DELETE", `${goalsOf(sam.id)}/${goal.id}/points/${before!.id}`));
    expect(await points()).toEqual([]);
  });
});

describe("goals and points", () => {
  it("are changed against their version, kept to their measure, and listed by date", async () => {
    const goal = await makeGoal();
    const at = `${goalsOf(sam.id)}/${goal.id}`;
    const patch = (value: object, version: number) => tess.browser.send("PATCH", at, { body: value, version });
    const changed = parseGoal(ok(await patch(body({ kind: "count", max: 5 }), 1)));
    expect(changed).toMatchObject({ version: 2, body: { measure: { kind: "count", max: 5 } } });
    expect((await patch(body(), 1)).status).toBe(409);
    for (const at_ of [100, 200, 300]) ok(await typed(tess.browser, changed, at_, { value: 3, outOf: 5 }));
    // Another kind of measure would change what the points mean; the words can still be changed.
    expect((await patch(body(), 2)).status).toBe(409);
    ok(await patch(body({ kind: "count", max: 5 }, "Other words"), 2));
    expect((await read(tess.browser, sam.id, "?from=150&to=300"))[0]!.points.map((p) => p.at)).toEqual([200, 300]);
    expect(await read(tess.browser, sam.id, "?from=x").catch((e: Error) => e.message)).toContain("400");
    for (const bad of [{ value: 6, outOf: 5 }, { value: 1 }, { value: 1, outOf: 0 }, { value: -1, outOf: 5 }, {}])
      expect((await typed(tess.browser, changed, 1, bad)).status, JSON.stringify(bad)).toBe(400);
    const help = await makeGoal(tess.browser, { kind: "help" });
    expect(parsePoint(ok(await typed(aide.browser, help, 1, { help: "adult" }))).body).toEqual({
      value: 4,
      help: "adult",
    });
    const point = (await read())[0]!.points[0]!;
    const changedPoint = parsePoint(
      ok(await aide.browser.send("PATCH", `${at}/points/${point.id}`, { at: 500, body: { value: 5, outOf: 5 } })),
    );
    expect(changedPoint).toMatchObject({ at: 500, by: aide.id, body: { value: 5 } });
    ok(await tess.browser.send("DELETE", at));
    expect((await read()).map((g: GoalWithData) => g.id)).toEqual([help.id]);
    expect(await school.db.prepare("SELECT COUNT(*) AS n FROM goal_points").first("n")).toBe(1);
  });

  it("logs opening a student's goals once an hour, each export and a deletion", async () => {
    const goal = await makeGoal();
    await read();
    await read();
    await read(aide.browser);
    ok(await casey.browser.post(`/api/students/${sam.id}/goal-exports`));
    ok(await casey.browser.post(`/api/students/${sam.id}/goal-exports`));
    ok(await tess.browser.send("DELETE", `${goalsOf(sam.id)}/${goal.id}`));
    const { results } = await school.db
      .prepare(
        "SELECT actor_id, action, target_kind, target_id FROM access_log WHERE action <> 'open_work' ORDER BY at, rowid",
      )
      .all();
    expect(results).toEqual([
      { actor_id: tess.id, action: "open_goals", target_kind: "student", target_id: sam.id },
      { actor_id: aide.id, action: "open_goals", target_kind: "student", target_id: sam.id },
      { actor_id: casey.id, action: "export_goals", target_kind: "student", target_id: sam.id },
      { actor_id: casey.id, action: "export_goals", target_kind: "student", target_id: sam.id },
      { actor_id: tess.id, action: "delete", target_kind: "goal", target_id: null },
    ]);
  });

  it("keeps what is readable about a goal or a point in its body and nowhere else", async () => {
    const words = "Quietly-Unmistakable";
    const goal = parseGoal(
      ok(
        await tess.browser.post(goalsOf(sam.id), {
          body: {
            text: `${words} text`,
            measure: { kind: "rubric", max: 4, rubric: { rows: [`${words} row`] } },
            start: { value: 1, at: "2027-01-10" },
            target: { value: 3, by: "2027-06-10" },
            notes: `${words} notes`,
          },
        }),
      ),
    );
    ok(await typed(tess.browser, goal, 1, { value: 2, note: `${words} note` }));
    await read();
    ok(await tess.browser.post(`/api/students/${sam.id}/goal-exports`));
    const tables = await school.db
      .prepare("SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\'")
      .all<{ name: string }>();
    const found = new Set<string>();
    for (const { name } of tables.results.filter((t) => !t.name.startsWith("_cf_"))) {
      const { results } = await school.db.prepare(`SELECT * FROM "${name}"`).all<Record<string, unknown>>();
      for (const row of results)
        for (const [column, cell] of Object.entries(row))
          if (/Quietly|2027-01-10|2027-06-10|rubric/.test(String(cell))) found.add(`${name}.${column}`);
    }
    expect([...found].sort()).toEqual(["goal_points.body", "goals.body"]);
  });
});
