// Reading the access log: who may, what they see, and a page at a time.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AccessLogBody } from "../../shared/accessLog";
import { parseErrorBody } from "../../shared/api";
import { logOpenWork } from "../src/accessLog";
import { deleteEndedClasses } from "../src/yearEnd";
import type { Browser, Reply } from "./client";
import { keepingSchool, type KeepingSchool } from "./keepingSchool";
import { startSchool, type School } from "./school";

let school: School;
let s: KeepingSchool;

beforeAll(async () => {
  school = await startSchool();
  s = await keepingSchool(school);
  await s.andy.browser.get(`/api/work/${s.work}`);
  await s.andy.browser.get(`/api/students/${s.sam.id}/goals`);
  await s.tess.browser.get(`/api/classes/${s.made.id}/export`);
});
afterAll(() => school?.mf.dispose());

const code = (reply: Reply) => [reply.status, parseErrorBody(reply.json).error.code];
const read = async (who: Browser, path: string) => (await who.get(path)).json as AccessLogBody;
const classLog = () => `/api/classes/${s.made.id}/access-log`;
const orgLog = () => `/api/organizations/${s.org}/access-log`;

describe("a class's access log", () => {
  it("is read by its teacher and co-teacher alone", async () => {
    const elsewhere = await school.organization();
    const sol = await school.teacher(elsewhere, "sol", { admin: true });
    for (const who of [s.andy.browser, s.ada.browser, sol.browser, s.kid])
      expect(code(await who.get(classLog()))).toEqual([404, "not_found"]);
    for (const who of [s.tess.browser, s.cole.browser]) expect((await who.get(classLog())).status).toBe(200);
  });

  it("names the staff and the students, goals opened included, newest first", async () => {
    const { lines, next } = await read(s.tess.browser, classLog());
    expect(next).toBeNull();
    expect(lines.map((l) => l.at)).toEqual(lines.map((l) => l.at).sort((a, b) => b - a));
    expect(lines).toContainEqual(
      expect.objectContaining({
        actor: { kind: "staff", name: "andy" },
        action: "open_work",
        target: { kind: "student", name: "Zebedee Q." },
        classId: s.made.id,
      }),
    );
    expect(lines).toContainEqual(
      expect.objectContaining({ action: "open_goals", target: { kind: "student", name: "Zebedee Q." }, classId: null }),
    );
    expect(lines).toContainEqual(
      expect.objectContaining({ action: "export", target: { kind: "class", name: "Unmistakable Algebra" } }),
    );
  });

  it("comes a page at a time, with nothing left out or twice", async () => {
    for (let i = 0; i < 5; i++)
      await logOpenWork(
        school.db,
        { organizationId: s.org, classId: s.made.id, userId: s.tess.id, targetKind: "student", targetId: s.lee.id },
        1000,
      );
    const all = (await read(s.tess.browser, classLog())).lines.map((l) => l.id);
    const paged: string[] = [];
    let next: string | null = "";
    while (next !== null) {
      const page: AccessLogBody = await read(s.tess.browser, `${classLog()}?limit=2${next && `&before=${next}`}`);
      expect(page.lines.length).toBeLessThanOrEqual(2);
      paged.push(...page.lines.map((l) => l.id));
      next = page.next;
    }
    expect(paged).toEqual(all);
    for (const query of ["limit=0", "limit=101", "limit=x", "before=abc", "before=1.a'b"])
      expect(code(await s.tess.browser.get(`${classLog()}?${query}`)), query).toEqual([400, "bad_request"]);
  });
});

describe("an organization's access log", () => {
  it("is read by its admin alone, and names no student or class", async () => {
    const elsewhere = await school.organization();
    const sol = await school.teacher(elsewhere, "sol", { admin: true });
    for (const who of [s.tess.browser, s.andy.browser, sol.browser, s.kid])
      expect(code(await who.get(orgLog()))).toEqual([404, "not_found"]);
    const reply = await s.ada.browser.get(orgLog());
    expect(reply.text).not.toContain("Zebedee");
    expect(reply.text).not.toContain("Unmistakable");
    const { lines } = reply.json as AccessLogBody;
    expect(lines.length).toBeGreaterThan(0);
    expect(lines).toContainEqual(expect.objectContaining({ actor: { kind: "staff", name: "andy" } }));
    expect((await sol.browser.get(`/api/organizations/${elsewhere}/access-log`)).json).toEqual({
      lines: [],
      next: null,
    });
  });

  it("shows the yearly deletion as MathCanvas's own", async () => {
    await school.db.prepare("UPDATE classes SET delete_on = '2000-08-31'").run();
    expect(await deleteEndedClasses(school.db, Date.now())).toBe(1);
    const { lines } = await read(s.ada.browser, orgLog());
    expect(lines[0]).toMatchObject({ actor: { kind: "system", name: null }, action: "delete" });
  });
});
