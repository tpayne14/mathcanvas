// Taking someone out of an organization, on the deployed bundle in workerd.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { parseErrorBody } from "../../shared/api";
import type { Reply } from "./client";
import { addStudents, makeClass, startSchool, type School } from "./school";
import { emailOf } from "./world";

let school: School;
let org: string;
let boss: Awaited<ReturnType<School["teacher"]>>;
let tess: typeof boss;
let cole: typeof boss;

beforeAll(async () => {
  school = await startSchool();
});
afterAll(() => school?.mf.dispose());

beforeEach(async () => {
  await school.reset();
  org = await school.organization();
  [boss, tess, cole] = [
    await school.teacher(org, "boss", { admin: true }),
    await school.teacher(org, "tess"),
    await school.teacher(org, "cole"),
  ];
});

const code = (reply: Reply) => [reply.status, parseErrorBody(reply.json).error.code];
const remove = (userId: string) => boss.browser.send("DELETE", `/api/organizations/${org}/members/${userId}`);
const rows = async (sql: string) => (await school.db.prepare(sql).all()).results;

describe("removing someone from an organization", () => {
  it("ends their roles and case links, and the very next request finds no access", async () => {
    const made = await makeClass(tess.browser, org);
    const [sam] = await addStudents(tess.browser, made.id, "Sam K.");
    await tess.browser.post(`/api/classes/${made.id}/staff`, { email: cole.email, role: "co-teacher" });
    await tess.browser.post(`/api/students/${sam!.id}/case-managers`, { email: tess.email });
    expect((await tess.browser.get(`/api/classes/${made.id}/students`)).status).toBe(200);

    expect((await remove(tess.id)).status).toBe(200);
    // The same session, straight away.
    expect(code(await tess.browser.get(`/api/classes/${made.id}/students`))).toEqual([404, "not_found"]);
    expect((await tess.browser.get("/api/classes")).json).toEqual({ classes: [] });
    expect((await tess.browser.get("/api/auth/me")).json).toMatchObject({ organizations: [] });
    expect(await rows("SELECT * FROM case_links")).toEqual([]);
    const staff = await school.db
      .prepare("SELECT removed_at FROM class_staff WHERE user_id = ?1")
      .bind(tess.id)
      .first<number>("removed_at");
    expect(staff).toBeGreaterThan(0);
    expect(code(await remove(tess.id))).toEqual([404, "not_found"]);

    // Invited back: a member again, with none of the old roles.
    await boss.browser.post("/api/invitations", { email: tess.email, organizationId: org });
    const { accountFor } = await import("../src/auth/accounts");
    const { PROVIDERS } = await import("../src/auth/providers");
    const claims = { sub: tess.id, email: emailOf("tess"), email_verified: true, name: "tess" };
    expect(await accountFor(school.db, PROVIDERS[0]!, claims, Date.now())).toEqual({ userId: tess.id });
    expect((await tess.browser.get("/api/auth/me")).json).toMatchObject({ organizations: [{ id: org }] });
    expect((await tess.browser.get("/api/classes")).json).toEqual({ classes: [] });
    expect(code(await tess.browser.get(`/api/classes/${made.id}`))).toEqual([404, "not_found"]);
  });

  it("withdraws an invitation back that was still waiting", async () => {
    await boss.browser.post("/api/invitations", { email: cole.email, organizationId: org });
    await remove(cole.id);
    expect(await rows("SELECT withdrawn_at IS NULL AS waiting FROM invitations")).toEqual([{ waiting: 0 }]);
  });

  it("never leaves a class without a teacher, or the organization without an admin", async () => {
    const made = await makeClass(tess.browser, org);
    expect(code(await remove(tess.id))).toEqual([409, "last_teacher"]);
    await tess.browser.post(`/api/classes/${made.id}/staff`, { email: cole.email, role: "aide" });
    expect(code(await remove(tess.id))).toEqual([409, "last_teacher"]);
    // An ended class still counts until it is deleted; one past its deletion date doesn't.
    await tess.browser.post(`/api/classes/${made.id}/end`, { version: 1 });
    expect(code(await remove(tess.id))).toEqual([409, "last_teacher"]);
    await school.db.prepare("UPDATE classes SET delete_on = '2000-08-31'").run();
    expect((await remove(tess.id)).status).toBe(200);

    expect(code(await remove(boss.id))).toEqual([409, "last_admin"]);
    expect((await boss.browser.get("/api/auth/me")).json).toMatchObject({ organizations: [{ admin: true }] });
  });

  it("is the admin's alone, and stays inside the organization", async () => {
    const elsewhere = await school.organization();
    const other = await school.teacher(elsewhere, "olive", { admin: true });
    for (const reply of [
      await tess.browser.send("DELETE", `/api/organizations/${org}/members/${cole.id}`),
      await tess.browser.get(`/api/organizations/${org}/members`),
      await other.browser.send("DELETE", `/api/organizations/${org}/members/${cole.id}`),
      await remove(other.id),
      await boss.browser.send("DELETE", `/api/organizations/${elsewhere}/members/${other.id}`),
    ]) {
      expect(code(reply)).toEqual([404, "not_found"]);
    }
    const list = (await boss.browser.get(`/api/organizations/${org}/members`)).json as { members: unknown[] };
    expect(list.members).toHaveLength(3);
  });
});
