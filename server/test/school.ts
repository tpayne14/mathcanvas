/** One small made-up school in a Worker, for the tests of classes and people: the deployed bundle and a local D1. */
import { APPROVAL_VERSION } from "../../shared/classes";
import { newId } from "../src/ids";
import { bundleWorker } from "./build";
import { sessionFor, type Browser } from "./client";
import { startWorker } from "./d1";
import { emailOf } from "./world";

export async function startSchool(bindings?: Record<string, string>, entry = "server/src/index.ts") {
  const script = (await bundleWorker(entry)).code;
  const worker = await startWorker({ script, bindings });
  const { mf, db } = worker;

  /** With a license that covers any day a test runs, unless `licensed` is false. */
  async function organization(kind: "school" | "individual" = "school", { licensed = true } = {}) {
    const id = newId();
    await db.prepare("INSERT INTO organizations VALUES (?1, ?2, 'A school', 0)").bind(id, kind).run();
    if (licensed) await license(id);
    return id;
  }

  async function license(organizationId: string, startsOn = "2000-01-01", endsOn = "2999-12-31") {
    await db
      .prepare("INSERT INTO licenses VALUES (?1, ?2, ?3, ?4, 'owner', 0, NULL, '')")
      .bind(newId(), organizationId, startsOn, endsOn)
      .run();
  }

  async function join(organizationId: string, userId: string, admin = false) {
    await db
      .prepare("INSERT INTO organization_members VALUES (?1, ?2, ?3, 0, NULL)")
      .bind(organizationId, userId, Number(admin))
      .run();
  }

  async function teacher(organizationId: string, name: string, { admin = false } = {}) {
    const id = newId();
    const email = emailOf(name);
    await db.prepare("INSERT INTO users VALUES (?1, 'google', ?1, ?2, ?3, 0)").bind(id, email, name).run();
    await join(organizationId, id, admin);
    return { id, email, browser: await sessionFor(mf, db, { userId: id }) };
  }

  const reset = () =>
    db.batch(
      ["boards", "organizations", "users", "sessions", "board_cleanups"].map((table) =>
        db.prepare(`DELETE FROM ${table}`),
      ),
    );

  return { ...worker, organization, license, join, teacher, reset };
}

export type School = Awaited<ReturnType<typeof startSchool>>;

export interface Made {
  id: string;
  version: number;
  name: string;
  deleteOn: string;
  role: string | null;
}

export async function makeClass(who: Browser, organizationId: string, name = "Algebra 1"): Promise<Made> {
  const reply = await who.post("/api/classes", { organizationId, name });
  if (reply.status !== 201) throw new Error(`no class: ${reply.status} ${reply.text}`);
  return reply.json as Made;
}

export async function addStudents(who: Browser, classId: string, ...students: (string | { studentId: string })[]) {
  const reply = await who.post(`/api/classes/${classId}/students`, {
    students: students.map((s) => (typeof s === "string" ? { name: s } : s)),
  });
  if (reply.status !== 201) throw new Error(`not added: ${reply.status} ${reply.text}`);
  return (reply.json as { students: { id: string; name: string; version: number }[] }).students;
}

export { APPROVAL_VERSION };
