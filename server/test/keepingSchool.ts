/**
 * A school with something of every kind in one class, for the tests of licenses, keeping, the access log and deleting
 * an account: a teacher, a co-teacher, an aide and an admin; two students, one signed in; an assignment given, opened
 * and answered; a goal with a point and a linked question; a card, a class code and someone waiting.
 */
import * as Y from "yjs";
import { NOTICE_VERSION } from "../../shared/join";
import { Browser, sessionFor, type Reply } from "./client";
import { addStudents, makeClass, type School } from "./school";

export const QUESTION = { id: "question-one", type: "number", prompt: "?", points: null };

export function boardUpdate(): Uint8Array {
  const doc = new Y.Doc();
  doc.getMap("m").set("a", 1);
  return Y.encodeStateAsUpdate(doc);
}

async function ok<T>(reply: Promise<Reply>): Promise<T> {
  const got = await reply;
  if (got.status >= 300) throw new Error(`setting up: ${got.status} ${got.text}`);
  return got.json as T;
}

export async function keepingSchool(school: School) {
  await school.reset();
  const org = await school.organization();
  const tess = await school.teacher(org, "tess");
  const cole = await school.teacher(org, "cole");
  const andy = await school.teacher(org, "andy");
  const ada = await school.teacher(org, "ada", { admin: true });
  const made = await makeClass(tess.browser, org, "Unmistakable Algebra");
  const [sam, lee] = await addStudents(tess.browser, made.id, "Zebedee Q.", "Lee M.");
  const inClass = `/api/classes/${made.id}`;
  await ok(tess.browser.post(`${inClass}/staff`, { email: cole.email, role: "co-teacher" }));
  await ok(tess.browser.post(`${inClass}/staff`, { email: andy.email, role: "aide" }));
  await ok(tess.browser.post(`/api/students/${sam!.id}/case-managers`, { email: andy.email }));

  const assignment = await ok<{ id: string; boardId: string }>(
    tess.browser.post("/api/assignments", {
      organizationId: org,
      title: "Homework",
      questions: [QUESTION],
      keys: { [QUESTION.id]: { answer: "1" } },
    }),
  );
  await ok(tess.browser.send("POST", `/api/boards/${assignment.boardId}/updates?id=board-update-1`, boardUpdate()));
  const board = await ok<{ id: string }>(tess.browser.post("/api/boards", { organizationId: org, name: "My board" }));
  const share = await ok<{ token: string }>(tess.browser.post(`/api/assignments/${assignment.id}/share`));
  const given = await ok<{ id: string }>(
    tess.browser.post(`/api/assignments/${assignment.id}/give`, { classId: made.id }),
  );
  const grid = await ok<{ students: { workId: string; studentId: string }[] }>(
    tess.browser.get(`/api/given/${given.id}`),
  );
  const workOf = (student: string) => grid.students.find((s) => s.studentId === student)!.workId;

  const kid = await sessionFor(school.mf, school.db, { studentId: sam!.id });
  await ok(kid.post("/api/student/notice", { version: NOTICE_VERSION }));
  await ok(kid.post(`/api/work/${workOf(sam!.id)}/open`));
  const other = await sessionFor(school.mf, school.db, { studentId: lee!.id });
  await ok(other.post("/api/student/notice", { version: NOTICE_VERSION }));

  const { code } = await ok<{ code: string }>(tess.browser.post(`${inClass}/code`));
  const card = await ok<{ secret: string }>(
    tess.browser.post(`${inClass}/students/${sam!.id}/card`, { kind: "shared" }),
  );
  const newcomer = new Browser(school.mf, "198.51.100.7");
  await ok(newcomer.post("/api/join/class", { code, name: "New person", shared: false }));
  const waiting = await ok<{ waiting: { id: string }[] }>(tess.browser.get(`${inClass}/waiting`));

  const goals = `/api/students/${sam!.id}/goals`;
  const goalBody = {
    text: "Zebedee will solve equations",
    measure: { kind: "percent" },
    start: { value: 10, at: "2027-01-10" },
    target: { value: 80, by: "2027-06-10" },
    notes: "",
  };
  const goal = await ok<{ id: string; version: number }>(tess.browser.post(goals, { body: goalBody }));
  const point = await ok<{ id: string }>(
    tess.browser.post(`${goals}/${goal.id}/points`, { at: 1, body: { value: 1, outOf: 2, note: "" } }),
  );
  await ok(tess.browser.post(`${goals}/${goal.id}/links`, { givenId: given.id, questionIds: [QUESTION.id] }));

  return {
    org,
    tess,
    cole,
    andy,
    ada,
    made,
    sam: sam!,
    lee: lee!,
    kid,
    other,
    assignment,
    board,
    share: share.token,
    given: given.id,
    work: workOf(sam!.id),
    unopened: workOf(lee!.id),
    code,
    card: card.secret,
    newcomer,
    request: waiting.waiting[0]!.id,
    goal: goal.id,
    goalBody,
    point: point.id,
  };
}

export type KeepingSchool = Awaited<ReturnType<typeof keepingSchool>>;

/** Every row of every table, to show that a refused request changed nothing. */
export async function everything(db: D1Database): Promise<string> {
  const tables = await db
    .prepare("SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\'")
    .all<{ name: string }>();
  const names = tables.results.map((t) => t.name).filter((name) => !name.startsWith("_cf_"));
  const contents = await db.batch(names.map((name) => db.prepare(`SELECT * FROM "${name}"`)));
  return JSON.stringify(Object.fromEntries(names.map((name, i) => [name, contents[i]!.results])));
}
