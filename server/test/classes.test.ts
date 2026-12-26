// Classes, students and staff (docs/phase3-plan.md, step B3), on the deployed bundle in workerd.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { parseErrorBody } from "../../shared/api";
import type { Browser, Reply } from "./client";
import { TEST_SITE_APPROVAL_VERSION } from "../../shared/classes";
import { addStudents, APPROVAL_VERSION, makeClass, startSchool, type School } from "./school";

let school: School;
let org: string;
let tess: Awaited<ReturnType<School["teacher"]>>;
let cole: typeof tess;
let ada: typeof tess;

beforeAll(async () => {
  school = await startSchool();
});
afterAll(() => school?.mf.dispose());

beforeEach(async () => {
  await school.reset();
  org = await school.organization();
  [tess, cole, ada] = [
    await school.teacher(org, "tess"),
    await school.teacher(org, "cole"),
    await school.teacher(org, "ada"),
  ];
});

const code = (reply: Reply) => [reply.status, parseErrorBody(reply.json).error.code];
const names = async (who: Browser, classId: string) =>
  ((await who.get(`/api/classes/${classId}/students`)).json as { students: { name: string }[] }).students.map(
    (s) => s.name,
  );
const rows = async (sql: string) => (await school.db.prepare(sql).all()).results;

describe("classes", () => {
  it("lets any staff member of a school make one, and makes them its teacher", async () => {
    const made = await makeClass(tess.browser, org, "  Period 2  ");
    expect(made).toMatchObject({ name: "Period 2", role: "teacher", version: 1 });
    expect(made.deleteOn).toMatch(/-08-31$/);
    expect((await tess.browser.get("/api/classes")).json).toEqual({ classes: [made] });
    expect((await cole.browser.get("/api/classes")).json).toEqual({ classes: [] });
  });

  it("asks an individual teacher to confirm their school's approval first", async () => {
    const own = await school.organization("individual");
    await school.join(own, tess.id, true);
    await school.join(own, ada.id);
    const ask = () => tess.browser.post("/api/classes", { organizationId: own, name: "Mine" });
    expect(code(await ask())).toEqual([409, "approval_needed"]);
    const approve = (who: Browser, version: string) => who.post(`/api/organizations/${own}/approval`, { version });
    expect(code(await approve(tess.browser, "old words"))).toEqual([409, "conflict"]);
    // The statement of a test site is not this site's: the page can't choose it.
    expect(code(await approve(tess.browser, TEST_SITE_APPROVAL_VERSION))).toEqual([409, "conflict"]);
    expect(code(await approve(ada.browser, APPROVAL_VERSION))).toEqual([404, "not_found"]);
    expect(code(await approve(cole.browser, APPROVAL_VERSION))).toEqual([404, "not_found"]);
    expect((await approve(tess.browser, APPROVAL_VERSION)).status).toBe(200);
    expect((await ask()).status).toBe(201);
    const [record] = await rows("SELECT * FROM approvals");
    expect(record).toMatchObject({ organization_id: own, user_id: tess.id, version: APPROVAL_VERSION });
    expect(record!.confirmed_at).toBeGreaterThan(0);
    // Their aide can't make a class in their space.
    expect(code(await ada.browser.post("/api/classes", { organizationId: own, name: "No" }))).toEqual([
      404,
      "not_found",
    ]);
  });

  it("renames and ends a class, without one co-teacher overwriting another", async () => {
    const made = await makeClass(tess.browser, org);
    await tess.browser.post(`/api/classes/${made.id}/staff`, { email: cole.email, role: "co-teacher" });
    const rename = (who: Browser, name: string, version: number) =>
      who.send("PATCH", `/api/classes/${made.id}`, { name, version });
    expect((await rename(tess.browser, "First", 1)).json).toMatchObject({ name: "First", version: 2 });
    expect(code(await rename(cole.browser, "Second", 1))).toEqual([409, "conflict"]);
    expect((await rename(cole.browser, "Second", 2)).status).toBe(200);
    expect(code(await tess.browser.post(`/api/classes/${made.id}/end`, { version: 1 }))).toEqual([409, "conflict"]);
    expect((await tess.browser.post(`/api/classes/${made.id}/end`, { version: 3 })).json).toMatchObject({
      status: "ended",
    });
    // Ended: read only, and it can still be deleted.
    expect(code(await rename(tess.browser, "Third", 4))).toEqual([404, "not_found"]);
    expect((await tess.browser.send("DELETE", `/api/classes/${made.id}`)).status).toBe(200);
  });

  it("checks what is sent", async () => {
    const made = await makeClass(tess.browser, org);
    const bad: [string, string, unknown][] = [
      ["POST", "/api/classes", { organizationId: org, name: "" }],
      ["POST", "/api/classes", { organizationId: org, name: "A", endsOn: "2027-02-30" }],
      ["POST", "/api/classes", { organizationId: org, name: "A", startsOn: "2027-05-01", endsOn: "2027-04-01" }],
      ["PATCH", `/api/classes/${made.id}`, { name: "B" }],
      ["POST", `/api/classes/${made.id}/students`, { students: [] }],
      ["POST", `/api/classes/${made.id}/students`, { students: [{ name: "a\u0007b" }] }],
      ["POST", `/api/classes/${made.id}/students`, { students: [{ name: "x".repeat(81) }] }],
      ["POST", `/api/classes/${made.id}/students`, { students: Array.from({ length: 201 }, () => ({ name: "A" })) }],
      ["POST", `/api/classes/${made.id}/staff`, { email: cole.email, role: "teacher" }],
    ];
    for (const [method, path, body] of bad) {
      expect(code(await tess.browser.send(method, path, body)), JSON.stringify(body).slice(0, 80)).toEqual([
        400,
        "bad_request",
      ]);
    }
  });
});

describe("students", () => {
  it("adds, renames and takes out students, and holds a class to 200", async () => {
    const [a, b] = [await makeClass(tess.browser, org, "A"), await makeClass(tess.browser, org, "B")];
    const [cy, bo] = await addStudents(tess.browser, a.id, "Cy  D.", "bo A.");
    expect(await names(tess.browser, a.id)).toEqual(["bo A.", "Cy D."]);

    const rename = (version: number) =>
      tess.browser.send("PATCH", `/api/students/${cy!.id}`, { name: "Cyrus D.", version });
    expect((await rename(1)).status).toBe(200);
    expect(code(await rename(1))).toEqual([409, "conflict"]);

    const takeOut = () => tess.browser.send("DELETE", `/api/classes/${a.id}/students/${bo!.id}`);
    expect(code(await takeOut())).toEqual([409, "last_class"]);
    await addStudents(tess.browser, b.id, { studentId: bo!.id });
    expect((await takeOut()).status).toBe(200);
    expect(code(await takeOut())).toEqual([404, "not_found"]);
    expect(await names(tess.browser, a.id)).toEqual(["Cyrus D."]);
    expect(await names(tess.browser, b.id)).toEqual(["bo A."]);

    const many = Array.from({ length: 199 }, (_, i) => `Student ${i}`);
    await addStudents(tess.browser, a.id, ...many);
    const over = await tess.browser.post(`/api/classes/${a.id}/students`, { students: [{ name: "One more" }] });
    expect(code(over)).toEqual([409, "limit"]);
  });

  it("suggests a match only among one's own students, and never joins them by itself", async () => {
    const mine = await makeClass(tess.browser, org, "Mine");
    const second = await makeClass(tess.browser, org, "Second");
    const theirs = await makeClass(cole.browser, org, "Theirs");
    const [sam] = await addStudents(tess.browser, mine.id, "Sam K.");
    const [other] = await addStudents(cole.browser, theirs.id, "Sam K.");

    const ask = await tess.browser.post(`/api/classes/${second.id}/students/matches`, { names: ["sam  k.", "Nobody"] });
    expect(ask.json).toEqual({ matches: [{ name: "sam k.", students: [{ id: sam!.id, name: "sam k." }] }] });
    expect(ask.text).not.toContain(other!.id);
    // Another teacher's student can't be added by id either.
    const take = await tess.browser.post(`/api/classes/${second.id}/students`, {
      students: [{ studentId: other!.id }],
    });
    expect(code(take)).toEqual([404, "not_found"]);
    await addStudents(tess.browser, second.id, "Sam K.");
    expect((await rows("SELECT COUNT(*) AS n FROM students"))[0]!.n).toBe(3);
  });

  it("keeps a student who has another teacher from being deleted by one of them", async () => {
    const mine = await makeClass(tess.browser, org);
    const theirs = await makeClass(cole.browser, org);
    const [sam] = await addStudents(tess.browser, mine.id, "Sam K.");
    await tess.browser.post(`/api/classes/${mine.id}/staff`, { email: cole.email, role: "co-teacher" });
    await addStudents(cole.browser, theirs.id, { studentId: sam!.id });
    const remove = (who: Browser) => who.send("DELETE", `/api/students/${sam!.id}`);
    expect(code(await remove(tess.browser))).toEqual([404, "not_found"]);
    expect((await remove(cole.browser)).status).toBe(200);
  });

  it("writes the class list as CSV, formulas as text, and records the export", async () => {
    const made = await makeClass(tess.browser, org);
    await addStudents(tess.browser, made.id, '=HYPERLINK("x")', "Ana, B.");
    const file = await tess.browser.get(`/api/classes/${made.id}/export`);
    expect(file.headers.get("Content-Type")).toBe("text/csv; charset=utf-8");
    expect(file.headers.get("Content-Disposition")).toContain("attachment");
    expect(file.headers.get("Cache-Control")).toBe("no-store");
    expect(file.text.replace(/^\uFEFF/, "")).toBe('Name\r\n"\'=HYPERLINK(""x"")"\r\n"Ana, B."\r\n');
    expect(await rows("SELECT actor_id, action, target_kind, target_id, class_id FROM access_log")).toEqual([
      { actor_id: tess.id, action: "export", target_kind: "class", target_id: made.id, class_id: made.id },
    ]);
  });

  it("records one student's record download, for the class's teachers only and the class's students only", async () => {
    const made = await makeClass(tess.browser, org);
    const other = await makeClass(tess.browser, org, "Geometry");
    const [sam] = await addStudents(tess.browser, made.id, "Sam K.");
    const [ivy] = await addStudents(tess.browser, other.id, "Ivy Q.");
    await tess.browser.post(`/api/classes/${made.id}/staff`, { email: ada.email, role: "aide" });
    const at = (classId: string, studentId: string) => `/api/classes/${classId}/students/${studentId}/export`;
    expect(code(await ada.browser.get(at(made.id, sam!.id)))).toEqual([404, "not_found"]);
    expect(code(await cole.browser.get(at(made.id, sam!.id)))).toEqual([404, "not_found"]);
    expect(code(await tess.browser.get(at(made.id, ivy!.id)))).toEqual([404, "not_found"]);
    expect((await tess.browser.get(at(made.id, sam!.id))).status).toBe(200);
    expect(await rows("SELECT actor_id, action, target_kind, target_id, class_id FROM access_log")).toEqual([
      { actor_id: tess.id, action: "export", target_kind: "student", target_id: sam!.id, class_id: made.id },
    ]);
  });
});

describe("people", () => {
  it("adds co-teachers and aides of the same organization, and always keeps a teacher", async () => {
    const made = await makeClass(tess.browser, org);
    const staff = `/api/classes/${made.id}/staff`;
    const outsider = await school.teacher(await school.organization(), "olive");
    expect(code(await tess.browser.post(staff, { email: outsider.email, role: "aide" }))).toEqual([404, "not_found"]);
    expect(code(await tess.browser.post(staff, { email: tess.email, role: "aide" }))).toEqual([409, "last_teacher"]);
    expect(code(await tess.browser.send("DELETE", `${staff}/${tess.id}`))).toEqual([409, "last_teacher"]);

    expect((await tess.browser.post(staff, { email: ada.email.toUpperCase(), role: "aide" })).status).toBe(201);
    // An aide sees the class and changes nothing.
    expect((await ada.browser.get(`/api/classes/${made.id}/students`)).status).toBe(200);
    expect(code(await ada.browser.post(`/api/classes/${made.id}/students`, { students: [{ name: "A" }] }))).toEqual([
      404,
      "not_found",
    ]);
    expect(code(await ada.browser.get(staff))).toEqual([404, "not_found"]);

    await tess.browser.post(staff, { email: cole.email, role: "co-teacher" });
    expect((await cole.browser.send("DELETE", `${staff}/${tess.id}`)).status).toBe(200);
    expect(code(await tess.browser.get(`/api/classes/${made.id}`))).toEqual([404, "not_found"]);
    expect(((await cole.browser.get(staff)).json as { staff: { role: string }[] }).staff.map((s) => s.role)).toEqual([
      "co-teacher",
      "aide",
    ]);
  });

  it("links a case manager to students, who then sees those students and no others", async () => {
    const made = await makeClass(tess.browser, org);
    const [sam] = await addStudents(tess.browser, made.id, "Sam K.", "Lee M.");
    const links = `/api/students/${sam!.id}/case-managers`;
    expect((await tess.browser.post(links, { email: ada.email })).status).toBe(201);
    expect(await names(ada.browser, made.id)).toEqual(["Sam K."]);
    expect((await ada.browser.get("/api/classes")).json).toMatchObject({ classes: [{ id: made.id, role: null }] });
    expect(code(await ada.browser.get(links))).toEqual([404, "not_found"]);
    expect((await tess.browser.get(links)).json).toMatchObject({ caseManagers: [{ userId: ada.id }] });
    expect((await tess.browser.send("DELETE", `${links}/${ada.id}`)).status).toBe(200);
    expect(code(await ada.browser.get(`/api/classes/${made.id}/students`))).toEqual([404, "not_found"]);
  });
});

describe("the approval step on a test site", () => {
  let preview: School;
  beforeAll(async () => {
    preview = await startSchool({ TEST_SITE: "on" });
  });
  afterAll(() => preview?.mf.dispose());

  it("asks for its own statement, and records which was confirmed", async () => {
    const own = await preview.organization("individual");
    const teacher = await preview.teacher(own, "tess", { admin: true });
    const ask = () => teacher.browser.post("/api/classes", { organizationId: own, name: "Mine" });
    const approve = (version: string) => teacher.browser.post(`/api/organizations/${own}/approval`, { version });
    expect((await teacher.browser.get("/api/auth/providers")).json).toMatchObject({ testSite: true });
    // A school's approval recorded before (say, by another site on this storage) doesn't stand in for this one.
    await preview.db
      .prepare("INSERT INTO approvals VALUES (?1, ?2, ?3, 1)")
      .bind(own, teacher.id, APPROVAL_VERSION)
      .run();
    expect(code(await ask())).toEqual([409, "approval_needed"]);
    expect(code(await approve(APPROVAL_VERSION))).toEqual([409, "conflict"]);
    expect((await approve(TEST_SITE_APPROVAL_VERSION)).status).toBe(200);
    expect((await ask()).status).toBe(201);
    const { results } = await preview.db.prepare("SELECT version FROM approvals ORDER BY confirmed_at").all();
    expect(results).toEqual([{ version: APPROVAL_VERSION }, { version: TEST_SITE_APPROVAL_VERSION }]);
  });

  it("is not a school's approval anywhere else", async () => {
    const own = await school.organization("individual");
    await school.join(own, tess.id, true);
    await school.db
      .prepare("INSERT INTO approvals VALUES (?1, ?2, ?3, 1)")
      .bind(own, tess.id, TEST_SITE_APPROVAL_VERSION)
      .run();
    const reply = await tess.browser.post("/api/classes", { organizationId: own, name: "Real" });
    expect(code(reply)).toEqual([409, "approval_needed"]);
    expect((await tess.browser.get("/api/auth/providers")).json).not.toHaveProperty("testSite");
  });
});
