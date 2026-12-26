// The database's own rules (server/migrations), on a local D1.
import type { Miniflare } from "miniflare";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newId } from "../src/ids";
import { migrationStatements, startWorker } from "./d1";
import { id, seed, type World } from "./world";

let mf: Miniflare;
let db: D1Database;

const [a, b, teacher, klass, student, other] = ["a", "b", "teacher", "klass", "student", "other"].map(id) as string[];

const world: World = {
  orgs: [a!, b!],
  users: [teacher!],
  members: [{ org: a!, user: teacher!, admin: false, removed: false }],
  classes: [{ id: klass!, org: a!, status: "active", endsOn: null, deleteOn: "2027-08-31" }],
  staff: [{ classId: klass!, org: a!, user: teacher!, role: "teacher", removed: false }],
  students: [
    { id: student!, org: a! },
    { id: other!, org: b! },
  ],
  enrollments: [{ classId: klass!, org: a!, student: student!, removed: false }],
  links: [{ org: a!, user: teacher!, student: student! }],
  owners: [],
};

beforeAll(async () => {
  ({ mf, db } = await startWorker());
  await seed(db, world);
});
afterAll(() => mf?.dispose());

const run = (sql: string, ...values: unknown[]) =>
  db
    .prepare(sql)
    .bind(...values)
    .run();

describe("the database", () => {
  it("keeps a class, its staff, its students and case links in one organization", async () => {
    const refused = [
      // Another organization's student into this class, under either organization.
      run("INSERT INTO enrollments VALUES (?1, ?2, ?3, 0, NULL)", klass, a, other),
      run("INSERT INTO enrollments VALUES (?1, ?2, ?3, 0, NULL)", klass, b, other),
      // A teacher who isn't a member there.
      run("INSERT INTO case_links VALUES (?1, ?2, ?3, 0)", b, teacher, other),
      run("INSERT INTO case_links VALUES (?1, ?2, ?3, 0)", a, teacher, other),
      run("UPDATE class_staff SET organization_id = ?1", b),
      // Moving things that are used.
      run("UPDATE classes SET organization_id = ?1", b),
      run("UPDATE students SET organization_id = ?1 WHERE id = ?2", b, student),
    ];
    // Waited for together: each is already running, so one left waiting its turn would count as unhandled.
    await Promise.all(refused.map((attempt) => expect(attempt).rejects.toThrow(/FOREIGN KEY/)));
  });

  it("keeps nothing that identifies a student but a display name", async () => {
    const { results } = await db.prepare("SELECT name FROM pragma_table_info('students')").all<{ name: string }>();
    expect(results.map((column) => column.name)).toEqual(["id", "organization_id", "display_name", "version"]);
  });

  it("takes only random-looking ids, real dates and known words", async () => {
    const refused = [
      run("INSERT INTO students VALUES ('1', ?1, 'A', 1)", a),
      run("INSERT INTO students VALUES (?1, ?2, '   ', 1)", newId(), a),
      run("UPDATE classes SET ends_on = '2027-02-30'"),
      run("UPDATE classes SET starts_on = '2027-05-01', ends_on = '2027-04-01'"),
      run("UPDATE classes SET status = 'open'"),
      run("UPDATE class_staff SET role = 'admin'"),
      run("INSERT INTO sessions VALUES (?1, 'staff', NULL, NULL, 0, 0, 1, NULL)", "0".repeat(64)),
      run("INSERT INTO sessions VALUES ('the token itself', 'staff', ?1, NULL, 0, 0, 1, NULL)", teacher),
    ];
    await Promise.all(refused.map((attempt) => expect(attempt).rejects.toThrow(/CHECK/)));
  });

  // The migration's default, tried at chosen moments: SQLite's 'now' is swapped for the date under test.
  it("sets a class to be deleted on the 31 August that ends its school year", async () => {
    const table = (await migrationStatements()).find((statement) => statement.startsWith("CREATE TABLE classes"))!;
    const rule = table.match(/DEFAULT \(\s*(CASE[\s\S]*?END)\s*\)/)![1]!;
    const on = (date: string) =>
      db.prepare(`SELECT ${rule.replaceAll("'now'", `'${date}'`)} AS day`).first<string>("day");
    expect(await on("2027-09-15")).toBe("2028-08-31");
    expect(await on("2027-08-10")).toBe("2028-08-31");
    expect(await on("2027-07-01")).toBe("2028-08-31");
    expect(await on("2027-06-30")).toBe("2027-08-31");
    expect(await on("2028-01-05")).toBe("2028-08-31");

    const made = newId();
    await run("INSERT INTO classes (id, organization_id, name, created_at) VALUES (?1, ?2, 'Geometry', 0)", made, a);
    const row = await db.prepare("SELECT delete_on, status FROM classes WHERE id = ?1").bind(made).first();
    expect(row).toEqual({ delete_on: await on(new Date().toISOString().slice(0, 10)), status: "active" });
    await expect(run("UPDATE classes SET status = 'archived'")).rejects.toThrow(/CHECK/);
  });

  it("removes what hangs off a class or a student when it is deleted", async () => {
    await seed(db, world);
    await run("DELETE FROM students WHERE id = ?1", student);
    await run("DELETE FROM classes WHERE id = ?1", klass);
    for (const table of ["class_staff", "enrollments", "case_links"]) {
      expect(await db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first("n"), table).toBe(0);
    }
  });
});
