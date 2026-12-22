// Deleting a student or a class leaves nothing about them in any table (docs/phase3-plan.md, step B3). The whole
// schema is walked, so a table added by a later step is covered without changing this test.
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
  return { org, tess, made, sam: sam!, lee: lee! };
}

describe("deleting", () => {
  it("leaves nothing about a student", async () => {
    const { tess, made, sam, lee } = await setUp();
    expect(await mentions(sam.id, "Zebedee")).toEqual([
      "access_log.target_id",
      "case_links.student_id",
      "enrollments.student_id",
      "join_cards.student_id",
      "join_requests.student_id",
      "personal_codes.student_id",
      "sessions.student_id",
      "student_joins.student_id",
      "student_notices.student_id",
      "students.display_name",
      "students.id",
    ]);
    expect((await tess.browser.send("DELETE", `/api/students/${sam.id}`)).status).toBe(200);
    expect(await mentions(sam.id, "Zebedee")).toEqual([]);
    expect(await mentions(lee.id)).not.toEqual([]);
    const log = await school.db.prepare("SELECT * FROM access_log WHERE action = 'delete'").all();
    expect(log.results).toMatchObject([
      { actor_id: tess.id, class_id: made.id, target_kind: "student", target_id: null },
    ]);
  });

  it("leaves nothing about a class, nor its students who were in no other", async () => {
    const { tess, org, made, sam, lee } = await setUp();
    const kept = await makeClass(tess.browser, org, "Kept");
    await addStudents(tess.browser, kept.id, { studentId: lee.id });
    expect((await tess.browser.send("DELETE", `/api/classes/${made.id}`)).status).toBe(200);
    expect(await mentions(made.id, "Unmistakable", sam.id, "Zebedee")).toEqual([]);
    expect(await mentions(lee.id)).toEqual(["enrollments.student_id", "students.id"]);
    const log = await school.db.prepare("SELECT * FROM access_log").all();
    expect(log.results).toMatchObject([
      { actor_id: tess.id, action: "delete", target_kind: "class", target_id: null, class_id: null },
    ]);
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
