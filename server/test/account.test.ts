// Deleting one's own account: when it is refused, and what is left.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseErrorBody } from "../../shared/api";
import type { Browser, Reply } from "./client";
import { keepingSchool, type KeepingSchool } from "./keepingSchool";
import { addStudents, APPROVAL_VERSION, makeClass, startSchool, type School } from "./school";
import { emailOf } from "./world";

let school: School;

beforeAll(async () => {
  school = await startSchool();
});
afterAll(() => school?.mf.dispose());

const code = (reply: Reply) => [reply.status, parseErrorBody(reply.json).error.code];
const remove = (who: Browser) => who.send("DELETE", "/api/me");
const count = (sql: string, ...values: unknown[]) =>
  school.db
    .prepare(`SELECT COUNT(*) AS n FROM ${sql}`)
    .bind(...values)
    .first<number>("n");

describe("deleting one's own account", () => {
  it("is refused to the only teacher of a class, and the only admin of a school", async () => {
    const s = await keepingSchool(school);
    // Cole is a co-teacher of the class; without them Tess is its only teacher.
    await s.tess.browser.send("DELETE", `/api/classes/${s.made.id}/staff/${s.cole.id}`);
    const before = await count("boards");
    expect(code(await remove(s.tess.browser))).toEqual([409, "last_teacher"]);
    expect(code(await remove(s.ada.browser))).toEqual([409, "last_admin"]);
    expect(await count("boards")).toBe(before);
    expect(await count("users")).toBe(4);
    expect((await s.tess.browser.get("/api/auth/me")).status).toBe(200);
    // Nobody else's say-so: not signed in, a student, or another site's page.
    expect(code(await remove(s.kid))).toEqual([404, "not_found"]);
    s.tess.browser.cookies.clear();
    expect(code(await remove(s.tess.browser))).toEqual([401, "signed_out"]);
    const forged = await s.cole.browser.send("DELETE", "/api/me", undefined, { Origin: "https://evil.test" });
    expect(code(forged)).toEqual([403, "forbidden"]);
  });

  it("removes what is theirs and keeps the class, with their lines in the log as a deleted account", async () => {
    const s: KeepingSchool = await keepingSchool(school);
    await s.cole.browser.get(`/api/work/${s.work}`);
    await s.tess.browser.get(`/api/work/${s.work}`);
    await school.db
      .prepare(
        "INSERT INTO invitations (id, email, created_at, expires_at) VALUES ('i'||hex(zeroblob(10))||'x', ?1, 0, 1)",
      )
      .bind(emailOf("tess"))
      .run();
    const reply = await remove(s.tess.browser);
    expect(reply.status).toBe(200);
    expect(reply.headers.get("Set-Cookie")).toContain("Max-Age=0");
    for (const table of ["users WHERE id", "organization_members WHERE user_id", "class_staff WHERE user_id"])
      expect(await count(`${table} = ?1`, s.tess.id), table).toBe(0);
    expect(await count("sessions WHERE user_id = ?1", s.tess.id)).toBe(0);
    expect(await count("invitations WHERE email = ?1", emailOf("tess"))).toBe(0);
    expect(await count("boards")).toBe(0);
    expect(await count("assignments")).toBe(0);
    expect(await count("assignment_shares")).toBe(0);
    expect(await count("board_cleanups")).toBe(0);
    // The class, what was given and the students' work stay with the co-teacher.
    expect(await count("givens WHERE assignment_id IS NULL")).toBe(1);
    expect(await count("works")).toBe(2);
    expect((await s.cole.browser.get(`/api/work/${s.work}`)).status).toBe(200);
    expect(await count("access_log WHERE actor_id = ?1", s.tess.id)).toBe(0);
    const log = (await s.cole.browser.get(`/api/classes/${s.made.id}/access-log`)).json as {
      lines: { actor: { kind: string; name: string | null }; action: string }[];
    };
    expect(log.lines).toContainEqual(
      expect.objectContaining({ action: "open_work", actor: { kind: "deleted", name: null } }),
    );
    expect(log.lines).toContainEqual(expect.objectContaining({ actor: { kind: "staff", name: "cole" } }));
  });

  it("is written to the log of each organization they belonged to, naming no one", async () => {
    const s = await keepingSchool(school);
    const elsewhere = await school.organization();
    await school.join(elsewhere, s.andy.id);
    const lines = () => count("access_log WHERE action = 'account_delete'");
    expect(code(await remove(s.ada.browser))).toEqual([409, "last_admin"]);
    expect(await lines()).toBe(0);
    expect((await remove(s.andy.browser)).status).toBe(200);
    expect(await lines()).toBe(2);
    expect(await count("access_log WHERE actor_id = ?1 OR target_id = ?1", s.andy.id)).toBe(0);
    const log = await s.ada.browser.get(`/api/organizations/${s.org}/access-log`);
    expect((log.json as { lines: unknown[] }).lines[0]).toMatchObject({
      actor: { kind: "deleted", name: null },
      action: "account_delete",
      target: { kind: "account", name: null },
    });
  });

  it("removes case links, and a member with no class at once", async () => {
    const s = await keepingSchool(school);
    expect((await remove(s.andy.browser)).status).toBe(200);
    expect(await count("case_links")).toBe(0);
    expect(await count("class_staff WHERE user_id = ?1", s.andy.id)).toBe(0);
  });

  /** A space of one's own with a second member who has a board there. */
  async function sharedSpace() {
    await school.reset();
    const own = await school.organization("individual");
    const solo = await school.teacher(own, "solo", { admin: true });
    const aide = await school.teacher(own, "aide");
    await solo.browser.post(`/api/organizations/${own}/approval`, { version: APPROVAL_VERSION });
    await solo.browser.post("/api/boards", { organizationId: own, name: "Solo's" });
    const board = (await aide.browser.post("/api/boards", { organizationId: own, name: "Aide's" })).json as {
      id: string;
    };
    return { own, solo, aide, board: board.id };
  }

  it("never deletes a space somebody else is in, or their board in it", async () => {
    const { own, solo, aide, board } = await sharedSpace();
    const made = await makeClass(solo.browser, own);
    await addStudents(solo.browser, made.id, "Pupil");
    expect(code(await remove(solo.browser))).toEqual([409, "last_teacher"]);
    // Even one a co-teacher runs.
    await solo.browser.post(`/api/classes/${made.id}/staff`, { email: aide.email, role: "co-teacher" });
    expect(code(await remove(solo.browser))).toEqual([409, "last_admin"]);
    await solo.browser.send("DELETE", `/api/classes/${made.id}`);
    // No class left, but the other member is still in it.
    expect(code(await remove(solo.browser))).toEqual([409, "last_admin"]);
    expect(await count("boards")).toBe(2);
    expect((await aide.browser.get(`/api/boards/${board}/updates?after=0`)).status).toBe(200);

    // Once they are taken out, the account goes; their board, and so the space, stay.
    await solo.browser.send("DELETE", `/api/organizations/${own}/members/${aide.id}`);
    await school.db
      .prepare("INSERT INTO invitations (id, email, organization_id, created_at, expires_at) VALUES (?1, ?2, ?3, 0, 1)")
      .bind("i".repeat(22), emailOf("new"), own)
      .run();
    expect((await remove(solo.browser)).status).toBe(200);
    expect(await count("boards WHERE id = ?1", board)).toBe(1);
    expect(await count("boards")).toBe(1);
    expect(await count("organizations WHERE id = ?1", own)).toBe(1);
    // Nobody is let into a space with no one to run it.
    expect(await count("invitations WHERE accepted_at IS NULL")).toBe(0);
    expect(await count("users")).toBe(1);
  });

  it("leaves the space when another admin has it", async () => {
    const { own, solo, aide, board } = await sharedSpace();
    await school.db.prepare("UPDATE organization_members SET is_admin = 1 WHERE user_id = ?1").bind(aide.id).run();
    expect((await remove(solo.browser)).status).toBe(200);
    expect(await count("organizations WHERE id = ?1", own)).toBe(1);
    expect(await count("boards WHERE id = ?1", board)).toBe(1);
    expect(await count("boards")).toBe(1);
  });

  it("takes a space of one's own with it when nobody else is in it", async () => {
    await school.reset();
    const own = await school.organization("individual");
    const solo = await school.teacher(own, "solo", { admin: true });
    await solo.browser.post(`/api/organizations/${own}/approval`, { version: APPROVAL_VERSION });
    await solo.browser.post("/api/boards", { organizationId: own, name: "Mine" });
    const made = await makeClass(solo.browser, own);
    await addStudents(solo.browser, made.id, "Pupil");
    await solo.browser.send("DELETE", `/api/classes/${made.id}`);
    expect((await remove(solo.browser)).status).toBe(200);
    for (const table of ["organizations", "licenses", "organization_members", "approvals", "boards", "students"])
      expect(await count(table), table).toBe(0);
    expect(await count("access_log")).toBe(0);
    expect(await count("board_cleanups")).toBe(0);
  });

  it("takes an expired class that the daily run has not reached yet", async () => {
    await school.reset();
    const own = await school.organization("individual");
    const solo = await school.teacher(own, "solo", { admin: true });
    await solo.browser.post(`/api/organizations/${own}/approval`, { version: APPROVAL_VERSION });
    await makeClass(solo.browser, own);
    await school.db.prepare("UPDATE classes SET delete_on = '2000-08-31'").run();
    expect((await remove(solo.browser)).status).toBe(200);
    expect(await count("classes")).toBe(0);
    expect(await count("board_cleanups")).toBe(0);
  });
});
