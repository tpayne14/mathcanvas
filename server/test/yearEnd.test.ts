// Keeping: the school year of a class, the daily run that deletes it, and the warnings from 1 August. The functions are
// given the clock's time; the Worker's daily run is also tried as it is deployed.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { comingDeletions, deleteEndedClasses, schoolYearEnd } from "../src/yearEnd";
import { keepingSchool, type KeepingSchool } from "./keepingSchool";
import { addStudents, makeClass, startSchool, type School } from "./school";

let school: School;

beforeAll(async () => {
  school = await startSchool();
});
afterAll(() => school?.mf.dispose());

const at = (when: string) => Date.parse(when);
const setDay = (classId: string, day: string) =>
  school.db.prepare("UPDATE classes SET delete_on = ?2 WHERE id = ?1").bind(classId, day).run();
const ids = async (table: string) =>
  (await school.db.prepare(`SELECT id FROM ${table}`).all<{ id: string }>()).results.map((r) => r.id).sort();
const count = (table: string) => school.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<number>("n");

describe("a class's school year", () => {
  it("runs from 1 July to 30 June, and ends it on the 31 August after", () => {
    expect(schoolYearEnd(at("2027-06-30T23:59:59Z"))).toBe("2027-08-31");
    expect(schoolYearEnd(at("2027-07-01T00:00:00Z"))).toBe("2028-08-31");
    expect(schoolYearEnd(at("2027-12-31T23:00:00Z"))).toBe("2028-08-31");
    expect(schoolYearEnd(at("2028-01-01T00:00:00Z"))).toBe("2028-08-31");
    expect(schoolYearEnd(at("2027-08-10T12:00:00Z"))).toBe("2028-08-31");
  });
});

/** The school of keepingSchool.ts, its class to go in 2027, and a second class that stays with one of its students. */
async function twoYears(): Promise<KeepingSchool & { next: string }> {
  const s = await keepingSchool(school);
  const next = await makeClass(s.tess.browser, s.org, "Next year");
  await addStudents(s.tess.browser, next.id, { studentId: s.lee.id });
  await setDay(s.made.id, "2027-08-31");
  await setDay(next.id, "2028-08-31");
  return { ...s, next: next.id };
}

describe("the daily run", () => {
  it("deletes on 31 August and not before, with everything, goals of students left in no class included", async () => {
    const s = await twoYears();
    // Still 30 August in Hawaii.
    expect(await deleteEndedClasses(school.db, at("2027-08-31T09:59:00Z"))).toBe(0);
    expect(await ids("classes")).toHaveLength(2);
    expect(await deleteEndedClasses(school.db, at("2027-08-31T10:00:00Z"))).toBe(1);
    expect(await ids("classes")).toEqual([s.next]);
    // Zebedee was in no other class; Lee was.
    expect(await ids("students")).toEqual([s.lee.id]);
    for (const table of ["goals", "goal_points", "goal_links", "givens", "works", "work_answers", "join_requests"])
      expect(await count(table), table).toBe(0);
    // Their boards and the class's room are owed a clean-up.
    const owed = (await school.db.prepare("SELECT board_id FROM board_cleanups").all<{ board_id: string }>()).results;
    expect(owed.map((o) => o.board_id)).toEqual(expect.arrayContaining([s.work, s.given, `class:${s.made.id}`]));
    // A teacher's own boards and assignment are not the class's.
    expect(await count("assignments")).toBe(1);
    const log = await school.db.prepare("SELECT * FROM access_log WHERE action = 'delete'").all();
    expect(log.results).toMatchObject([{ actor_kind: "system", actor_id: null, target_kind: "class", class_id: null }]);
    // Again changes nothing.
    expect(await deleteEndedClasses(school.db, at("2027-08-31T10:00:00Z"))).toBe(0);
    expect(await count("access_log")).toBeGreaterThan(0);
    expect((await s.tess.browser.get(`/api/classes/${s.made.id}`)).status).toBe(404);
  });

  it("goes on past a class that fails, and finishes it the next time", async () => {
    const s = await twoYears();
    await setDay(s.next, "2027-08-31");
    await school.db
      .prepare(
        `CREATE TRIGGER stuck BEFORE DELETE ON classes WHEN OLD.id = '${s.made.id}'
         BEGIN SELECT RAISE(ABORT, 'no'); END`,
      )
      .run();
    const now = at("2027-09-01T12:00:00Z");
    expect(await deleteEndedClasses(school.db, now)).toBe(1);
    // The one that failed is whole, not half gone.
    expect(await ids("classes")).toEqual([s.made.id]);
    expect(await count("goals")).toBe(1);
    expect(await count("students")).toBe(2);
    await school.db.prepare("DROP TRIGGER stuck").run();
    expect(await deleteEndedClasses(school.db, now)).toBe(1);
    expect(await ids("classes")).toEqual([]);
    expect(await count("students")).toBe(0);
  });

  it("takes only so many at once", async () => {
    const s = await twoYears();
    await setDay(s.next, "2027-08-31");
    const now = at("2027-09-01T12:00:00Z");
    expect(await deleteEndedClasses(school.db, now, 1)).toBe(1);
    expect(await deleteEndedClasses(school.db, now, 1)).toBe(1);
    expect(await deleteEndedClasses(school.db, now, 1)).toBe(0);
  });

  it("is what the Worker does once a day, rooms and pictures included", async () => {
    const s = await twoYears();
    await setDay(s.made.id, "2000-08-31");
    const worker = await school.mf.getWorker();
    await worker.scheduled({ cron: "23 9 * * *" });
    expect(await ids("classes")).toEqual([s.next]);
    expect(await count("board_cleanups")).toBe(0);
  });
});

describe("the warnings", () => {
  it("are told from 1 August to the class's teachers and co-teachers", async () => {
    const s = await twoYears();
    const told = async (who: string, when: string) =>
      (await comingDeletions(school.db, who, at(when))).map((c) => c.classId);
    expect(await told(s.tess.id, "2027-07-31T20:00:00Z")).toEqual([]);
    expect(await told(s.tess.id, "2027-08-01T09:00:00Z")).toEqual([]);
    expect(await comingDeletions(school.db, s.tess.id, at("2027-08-01T10:00:00Z"))).toEqual([
      { classId: s.made.id, name: "Unmistakable Algebra", deleteOn: "2027-08-31" },
    ]);
    expect(await told(s.cole.id, "2027-08-24T20:00:00Z")).toEqual([s.made.id]);
    expect(await told(s.tess.id, "2027-08-31T20:00:00Z")).toEqual([s.made.id]);
    for (const who of [s.andy.id, s.ada.id]) expect(await told(who, "2027-08-24T20:00:00Z")).toEqual([]);
    expect(await told(s.tess.id, "2028-08-01T20:00:00Z")).toEqual([s.next]);
    expect((await s.tess.browser.get("/api/auth/me")).json).toHaveProperty("deletions");
  });
});
