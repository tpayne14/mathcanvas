// Deleting a student or a class leaves nothing about them in any table (docs/phase3-plan.md, step B3). The whole
// schema is walked, so a table added by a later step is covered without changing this test.
import * as Y from "yjs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { logOpenWork } from "../src/accessLog";
import { NOTICE_VERSION } from "../../shared/join";
import { Browser, sessionFor } from "./client";
import { addStudents, makeClass, startSchool, type School } from "./school";

let school: School;

beforeAll(async () => {
  school = await startSchool();
});
afterAll(() => school?.mf.dispose());

/** Every table and column that still holds any of these. */
async function mentions(...values: string[]): Promise<string[]> {
  const { db } = school;
  const tables = await db
    .prepare("SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\'")
    .all<{ name: string }>();
  const names = tables.results.map((t) => t.name).filter((name) => !name.startsWith("_cf_"));
  const contents = await db.batch<Record<string, unknown>>(names.map((name) => db.prepare(`SELECT * FROM "${name}"`)));
  const found = contents.flatMap(({ results }, i) =>
    results.flatMap((row) =>
      Object.entries(row)
        .filter(([, cell]) => values.some((value) => String(cell).includes(value)))
        .map(([column]) => `${names[i]}.${column}`),
    ),
  );
  return [...new Set(found)].sort();
}

/** A class with two students; the first has everything that can hang off a student. */
async function setUp() {
  await school.reset();
  const org = await school.organization();
  const tess = await school.teacher(org, "tess");
  const ada = await school.teacher(org, "ada");
  const made = await makeClass(tess.browser, org, "Unmistakable Algebra");
  const [sam, lee] = await addStudents(tess.browser, made.id, "Zebedee Q.", "Lee M.");
  await tess.browser.post(`/api/students/${sam!.id}/case-managers`, { email: ada.email });
  await sessionFor(school.mf, school.db, { studentId: sam!.id });
  const opened = { organizationId: org, classId: made.id, userId: tess.id };
  await logOpenWork(school.db, { ...opened, targetKind: "student", targetId: sam!.id }, 1);
  await logOpenWork(school.db, { ...opened, targetKind: "student", targetId: lee!.id }, 2);
  await tess.browser.get(`/api/classes/${made.id}/export`);
  // Everything joining keeps about a student.
  const own = `/api/classes/${made.id}/students/${sam!.id}`;
  await tess.browser.post(`${own}/card`, { kind: "shared" });
  await tess.browser.post(`${own}/code`);
  const { secret } = (await tess.browser.post(`${own}/card`, { kind: "own" })).json as { secret: string };
  const phone = new Browser(school.mf, "198.51.100.9");
  await phone.post("/api/join/card", { secret });
  await phone.post("/api/student/notice", { version: NOTICE_VERSION });
  const { code } = (await tess.browser.post(`/api/classes/${made.id}/code`)).json as { code: string };
  await phone.post("/api/join/class", { code });
  // Everything assignments keep about a student.
  await tess.browser.send("PUT", `/api/students/${sam!.id}/profile`, {
    extraTime: 2,
    hints: true,
    calculator: true,
    fewerQuestions: false,
    version: 0,
  });
  const assignment = (
    await tess.browser.post("/api/assignments", {
      organizationId: org,
      title: "Homework",
      questions: [{ id: "question-one", type: "number", prompt: "?" }],
      keys: { "question-one": { answer: "1" } },
    })
  ).json as { id: string; boardId: string };
  const doc = new Y.Doc();
  doc.getMap("m").set("a", 1);
  const update = Y.encodeStateAsUpdate(doc);
  await tess.browser.send("POST", `/api/boards/${assignment.boardId}/updates?id=board-update-1`, update);
  const given = (await tess.browser.post(`/api/assignments/${assignment.id}/give`, { classId: made.id })).json as {
    id: string;
  };
  const grid = (await tess.browser.get(`/api/given/${given.id}`)).json as {
    students: { workId: string; studentId: string }[];
  };
  const workId = grid.students.find((s) => s.studentId === sam!.id)!.workId;
  const kid = await sessionFor(school.mf, school.db, { studentId: sam!.id });
  await kid.post(`/api/work/${workId}/open`);
  const answer = { id: "answer-000001", questionId: "question-one", answer: { text: "1" }, deviceAt: 1, n: 1 };
  await kid.post(`/api/work/${workId}/hand-in`, {
    id: "handin-000001",
    round: 1,
    deviceAt: 1,
    sentAt: 1,
    answers: [answer],
  });
  await kid.send("POST", `/api/work/${workId}/updates?id=work-update-1&deviceAt=1&sentAt=1`, update);
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 1]);
  await kid.send("POST", `/api/work/${workId}/pictures?id=picture-0000001`, png);
  await tess.browser.send("PUT", `/api/work/${workId}/marks`, { marks: [{ questionId: null, comment: "Zebedee" }] });
  await tess.browser.get(`/api/work/${workId}`);
  await tess.browser.post(`/api/classes/${made.id}/live/pause`, { paused: true, words: "" });
  // A goal with a typed point and a linked question's.
  const goals = `/api/students/${sam!.id}/goals`;
  const goal = (
    await tess.browser.post(goals, {
      body: {
        text: "Zebedee will solve equations",
        measure: { kind: "percent" },
        start: { value: 10, at: "2027-01-10" },
        target: { value: 80, by: "2027-06-10" },
        notes: "",
      },
    })
  ).json as { id: string };
  await tess.browser.post(`${goals}/${goal.id}/points`, { at: 1, body: { value: 1, outOf: 2, note: "Zebedee" } });
  await tess.browser.post(`${goals}/${goal.id}/links`, { givenId: given.id, questionIds: ["question-one"] });
  await tess.browser.get(goals);
  await tess.browser.post(`/api/students/${sam!.id}/goal-exports`);
  return { org, tess, made, sam: sam!, lee: lee!, workId, given: given.id, assignment: assignment.id };
}

const count = async (table: string) => school.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<number>("n");

/** No room or picture of this work is left, and nothing is still owed. */
async function cleared(id: string) {
  const bucket = await school.mf.getR2Bucket("PICTURES");
  expect((await bucket.list({ prefix: `boards/${id}/` })).objects).toEqual([]);
  expect((await school.db.prepare("SELECT * FROM board_cleanups").all()).results).toEqual([]);
}

describe("deleting", () => {
  it("leaves nothing about a student", async () => {
    const { tess, made, sam, lee, workId } = await setUp();
    expect(await mentions(sam.id, "Zebedee")).toEqual([
      "access_log.target_id",
      "case_links.student_id",
      "enrollments.student_id",
      "goal_points.body",
      "goals.body",
      "goals.student_id",
      "join_cards.student_id",
      "join_requests.student_id",
      "personal_codes.student_id",
      "sessions.student_id",
      "student_joins.student_id",
      "student_notices.student_id",
      "student_profiles.student_id",
      "students.display_name",
      "students.id",
      "work_marks.comment",
      "works.student_id",
    ]);
    expect((await tess.browser.send("DELETE", `/api/students/${sam.id}`)).status).toBe(200);
    expect(await mentions(sam.id, "Zebedee")).toEqual([]);
    expect(await mentions(lee.id)).not.toEqual([]);
    for (const table of [
      "work_answers",
      "work_handins",
      "work_marks",
      "work_pictures",
      "goals",
      "goal_points",
      "goal_links",
    ])
      expect(await count(table), table).toBe(0);
    await cleared(workId);
    const log = await school.db.prepare("SELECT * FROM access_log WHERE action = 'delete'").all();
    expect(log.results).toMatchObject([
      { actor_id: tess.id, class_id: made.id, target_kind: "student", target_id: null },
    ]);
  });

  it("leaves nothing about a class, nor its students who were in no other", async () => {
    const { tess, org, made, sam, lee, workId, given } = await setUp();
    const kept = await makeClass(tess.browser, org, "Kept");
    await addStudents(tess.browser, kept.id, { studentId: lee.id });
    expect((await tess.browser.send("DELETE", `/api/classes/${made.id}`)).status).toBe(200);
    expect(await mentions(made.id, "Unmistakable", sam.id, "Zebedee")).toEqual([]);
    expect(await mentions(lee.id)).toEqual(["enrollments.student_id", "students.id"]);
    for (const table of [
      "class_pauses",
      "givens",
      "given_keys",
      "works",
      "work_answers",
      "work_handins",
      "work_marks",
      "work_pictures",
      "goals",
      "goal_points",
      "goal_links",
    ])
      expect(await count(table), table).toBe(0);
    await cleared(workId);
    await cleared(given);
    const log = await school.db.prepare("SELECT * FROM access_log").all();
    expect(log.results).toMatchObject([
      { actor_id: tess.id, action: "delete", target_kind: "class", target_id: null, class_id: null },
    ]);
  });

  it("leaves nothing about a class whose assignment's original is already gone", async () => {
    const { tess, made, sam, workId, given, assignment } = await setUp();
    expect((await tess.browser.send("DELETE", `/api/assignments/${assignment}`)).status).toBe(200);
    expect(await count("givens")).toBe(1);
    expect(await mentions(assignment)).toEqual([]);
    expect((await tess.browser.send("DELETE", `/api/classes/${made.id}`)).status).toBe(200);
    expect(await mentions(made.id, sam.id, "Zebedee")).toEqual([]);
    for (const table of [
      "givens",
      "given_keys",
      "works",
      "work_answers",
      "work_handins",
      "work_marks",
      "work_pictures",
    ])
      expect(await count(table), table).toBe(0);
    await cleared(workId);
    await cleared(given);
  });

  it("does it all or not at all", async () => {
    const { tess, made, sam } = await setUp();
    // Something that makes the last part of the deletion fail.
    await school.db
      .prepare("CREATE TRIGGER no_delete BEFORE DELETE ON students BEGIN SELECT RAISE(ABORT, 'no'); END")
      .run();
    const before = await mentions(sam.id, made.id);
    expect((await tess.browser.send("DELETE", `/api/classes/${made.id}`)).status).toBe(500);
    expect((await tess.browser.send("DELETE", `/api/students/${sam.id}`)).status).toBe(500);
    expect(await mentions(sam.id, made.id)).toEqual(before);
    await school.db.prepare("DROP TRIGGER no_delete").run();
  });
});
