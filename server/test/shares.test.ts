// Share links over HTTP, on the deployed bundle with a local D1, rooms and bucket (docs/phase3-plan.md, step C11): who
// may make and cancel one, what a copy holds and what it never does, cancelled and wrong links, the token at rest, and
// the limit on guessing.
import { createHash } from "node:crypto";
import * as Y from "yjs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { decodeUpdates, TEACHER_BYTES_MAX } from "../../shared/boards";
import { NOTICE_VERSION } from "../../shared/join";
import type { AssignmentBody } from "../../shared/work";
import { Browser, sessionFor, untilLimited, type Reply } from "./client";
import { addStudents, makeClass, startSchool, type School } from "./school";

let school: School;

beforeAll(async () => {
  school = await startSchool();
});
afterAll(() => school?.mf.dispose());

const QUESTIONS = [
  { id: "question-number", type: "number", prompt: "What is two and three?", points: 2 },
  { id: "question-open", type: "open", prompt: "Say why", points: null },
];
const KEYS = { "question-number": { answer: "5" } };
const SETTINGS = { points: true, check: "later", tries: 2, due: 4102000000000, lockAfterDue: true };
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 1]);

/** What students and teacher left behind that no copy and no reply may hold. */
const STUDENT_NAME = "Zebedee Plantname";
const PLANTED = { answer: "771177117711", comment: "planted-comment-words", pen: "planted-pen-words" };
const ERASED = "erased-by-the-maker";

let org: string;
let other: string;
let tess: { id: string; email: string; browser: Browser };
let ben: typeof tess;
let ada: typeof tess;
let sam: { id: string; browser: Browser };
let klass: string;

beforeEach(async () => {
  await school.reset();
  org = await school.organization();
  other = await school.organization("individual");
  tess = await school.teacher(org, "tess");
  ada = await school.teacher(org, "ada");
  ben = await school.teacher(other, "ben", { admin: true });
  klass = (await makeClass(tess.browser, org)).id;
  await tess.browser.post(`/api/classes/${klass}/staff`, { email: ada.email, role: "co-teacher" });
  const [a] = await addStudents(tess.browser, klass, STUDENT_NAME);
  sam = { id: a!.id, browser: await sessionFor(school.mf, school.db, { studentId: a!.id }) };
  expect((await sam.browser.post("/api/student/notice", { version: NOTICE_VERSION })).status).toBe(200);
});

const ok = <T = Record<string, unknown>>(reply: Reply): T => {
  if (reply.status >= 300) throw new Error(`${reply.status} ${reply.text}`);
  return reply.json as T;
};

async function setUp() {
  const made = ok<AssignmentBody>(
    await tess.browser.post("/api/assignments", {
      organizationId: org,
      title: "Lines",
      settings: SETTINGS,
      questions: QUESTIONS,
      keys: KEYS,
    }),
  );
  const at = `/api/boards/${made.boardId}`;
  // Written first, erased in a second update: merging the updates alone would keep the words.
  const doc = new Y.Doc();
  doc.getMap<string>("m").set("gone", ERASED);
  ok(await tess.browser.send("POST", `${at}/updates?id=teacher-board-0`, Y.encodeStateAsUpdate(doc)));
  const before = Y.encodeStateVector(doc);
  doc.getMap<string>("m").delete("gone");
  doc.getMap<string>("m").set("kept", "board-words-that-stay");
  ok(await tess.browser.send("POST", `${at}/updates?id=teacher-board-1`, Y.encodeStateAsUpdate(doc, before)));
  ok(await tess.browser.send("POST", `${at}/pictures?id=picture-0000001`, PNG));
  return made;
}

/** Gives it to the class and leaves a student's answer, a mark and the teacher's pen on the work. */
async function useIt(assignmentId: string) {
  const given = ok<{ id: string }>(
    await tess.browser.post(`/api/assignments/${assignmentId}/give`, { classId: klass }),
  );
  const grid = ok<{ students: { workId: string }[] }>(await tess.browser.get(`/api/given/${given.id}`));
  const work = grid.students[0]!.workId;
  ok(await sam.browser.post(`/api/work/${work}/open`));
  ok(
    await sam.browser.post(`/api/work/${work}/answers`, {
      entries: [
        {
          id: "entry-00000001",
          questionId: "question-number",
          answer: { text: PLANTED.answer },
          check: false,
          deviceAt: Date.now(),
          n: 1,
        },
      ],
      sentAt: Date.now(),
    }),
  );
  ok(
    await tess.browser.send("PUT", `/api/work/${work}/marks`, {
      marks: [{ questionId: "question-number", points: 1, comment: PLANTED.comment }],
    }),
  );
  const pen = new Y.Doc();
  pen.getMap<string>("m").set("pen", PLANTED.pen);
  ok(
    await tess.browser.send(
      "POST",
      `/api/work/${work}/updates?id=teacher-pen-001&layer=marks&deviceAt=1&sentAt=1`,
      Y.encodeStateAsUpdate(pen),
    ),
  );
  return { given: given.id, work };
}

const share = async (assignmentId: string) =>
  ok<{ token: string }>(await tess.browser.post(`/api/assignments/${assignmentId}/share`)).token;

const copy = (who: Browser, token: string, organizationId: string) =>
  who.post("/api/shared/copy", { token, organizationId });

async function textOf(board: Browser, boardId: string) {
  const reply = await board.get(`/api/boards/${boardId}/updates`);
  const doc = new Y.Doc();
  for (const update of decodeUpdates(reply.raw).updates) Y.applyUpdate(doc, update.data);
  return { doc, bytes: new TextDecoder().decode(reply.raw) };
}

describe("a share link", () => {
  it("gives another teacher a copy that holds the assignment and nothing about students", async () => {
    const made = await setUp();
    await useIt(made.id);
    const token = await share(made.id);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const reply = await copy(ben.browser, token, other);
    expect(reply.status).toBe(201);
    expect(Object.keys(reply.json as object)).toEqual(["id"]);
    const { id } = reply.json as { id: string };
    const got = await ben.browser.get(`/api/assignments/${id}`);
    const body = ok<AssignmentBody & { given: unknown[]; shared: boolean }>(got);
    expect(body).toMatchObject({
      title: "Lines (copy)",
      organizationId: other,
      questions: made.questions,
      // The maker's due date is about their class, not the copier's.
      settings: { ...made.settings, due: null, lockAfterDue: false },
      version: 1,
      given: [],
      shared: false,
    });
    expect(body.boardId).not.toBe(made.boardId);
    const keys = await ben.browser.get(`/api/assignments/${id}/key`);
    expect(keys.json).toEqual({
      keys: ok<{ keys: object }>(await tess.browser.get(`/api/assignments/${made.id}/key`)).keys,
    });
    const { doc, bytes } = await textOf(ben.browser, body.boardId);
    expect(doc.getMap("m").toJSON()).toEqual({ kept: "board-words-that-stay" });
    expect(bytes).not.toContain(ERASED);
    const picture = await ben.browser.get(`/api/boards/${body.boardId}/pictures/picture-0000001`);
    expect(picture.raw).toEqual(PNG);

    // Nothing about students, their work or marks, or who made it.
    const everything = [reply, got, keys].map((r) => r.text).join("") + bytes;
    for (const planted of [STUDENT_NAME, sam.id, tess.id, made.id, made.boardId, klass, org, ...Object.values(PLANTED)])
      expect(everything, planted).not.toContain(planted);
    const rows = await school.db.batch(
      ["givens", "works"].map((table) => school.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`)),
    );
    expect(rows.map((r) => (r.results[0] as { n: number }).n)).toEqual([1, 1]);

    // The maker's is as it was, and the copy is the copier's own.
    expect((await ben.browser.get(`/api/assignments/${made.id}`)).status).toBe(404);
    expect((await tess.browser.get(`/api/assignments/${id}`)).status).toBe(404);
    // Changing one doesn't change the other.
    ok(
      await ben.browser.send("PATCH", `/api/assignments/${id}`, {
        title: "Mine now",
        settings: SETTINGS,
        questions: QUESTIONS,
        keys: KEYS,
        version: 1,
      }),
    );
    expect(ok<AssignmentBody>(await tess.browser.get(`/api/assignments/${made.id}`)).title).toBe("Lines");
  });

  it("is made and cancelled by the maker alone, one at a time", async () => {
    const made = await setUp();
    const at = `/api/assignments/${made.id}/share`;
    // A co-teacher of the class it was given to, a teacher elsewhere, a student: all as if there were no such thing.
    await useIt(made.id);
    for (const who of [ada.browser, ben.browser, sam.browser]) {
      expect((await who.post(at)).status).toBe(404);
      expect((await who.send("DELETE", at)).status).toBe(404);
    }
    expect((await new Browser(school.mf).post(at)).status).toBe(401);
    const shared = async () => ok<{ shared: boolean }>(await tess.browser.get(`/api/assignments/${made.id}`)).shared;
    expect(await shared()).toBe(false);

    const first = await share(made.id);
    expect(await shared()).toBe(true);
    const second = await share(made.id);
    expect((await copy(ben.browser, first, other)).status).toBe(404);
    expect((await copy(ben.browser, second, other)).status).toBe(201);
    ok(await tess.browser.send("DELETE", at));
    expect(await shared()).toBe(false);
    const gone = await copy(ben.browser, second, other);
    expect([gone.status, gone.text]).toEqual([404, '{"error":{"code":"not_found"}}']);
    // Cancelling again is nothing.
    ok(await tess.browser.send("DELETE", at));
  });

  it("answers wrong, unknown and left-behind links the same way", async () => {
    const made = await setUp();
    const token = await share(made.id);
    const not = '{"error":{"code":"not_found"}}';
    const wrong = `${token[0] === "A" ? "B" : "A"}${token.slice(1)}`;
    for (const said of [wrong, "A".repeat(43), "not a token", "x"]) {
      const reply = await copy(ben.browser, said, other);
      expect([reply.status, reply.text]).toEqual([404, not]);
    }
    // The token in the address is never read.
    const address = await ben.browser.post(`/api/shared/copy?token=${token}`, { organizationId: other });
    expect(address.status).toBe(400);
    // Into an organization the copier doesn't belong to.
    expect((await copy(ben.browser, token, org)).status).toBe(404);
    // The maker has left.
    await school.db.prepare("UPDATE organization_members SET removed_at = 1 WHERE user_id = ?1").bind(tess.id).run();
    expect((await copy(ben.browser, token, other)).status).toBe(404);
  });

  it("goes with its assignment", async () => {
    const made = await setUp();
    const token = await share(made.id);
    ok(await tess.browser.send("DELETE", `/api/assignments/${made.id}`));
    expect((await copy(ben.browser, token, other)).status).toBe(404);
    const left = await school.db.prepare("SELECT * FROM assignment_shares").all();
    expect(left.results).toEqual([]);
  });

  it("can't be used by a student or by someone signed out", async () => {
    const made = await setUp();
    const token = await share(made.id);
    expect((await copy(sam.browser, token, org)).status).toBe(404);
    expect((await copy(new Browser(school.mf), token, other)).status).toBe(401);
    const boards = await school.db.prepare("SELECT COUNT(*) AS n FROM boards").first<number>("n");
    expect(boards).toBe(1);
  });

  it("keeps only the token's hash, and never writes the token down or says it again", async () => {
    const made = await setUp();
    const token = await share(made.id);
    const tables = await school.db
      .prepare("SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\'")
      .all<{ name: string }>();
    const contents = await school.db.batch(
      tables.results
        .filter((t) => !t.name.startsWith("_cf_"))
        .map((t) => school.db.prepare(`SELECT * FROM "${t.name}"`)),
    );
    expect(JSON.stringify(contents.map((c) => c.results))).not.toContain(token);
    const stored = await school.db.prepare("SELECT token_hash FROM assignment_shares").first<string>("token_hash");
    expect(stored).toBe(createHash("sha256").update(token).digest("hex"));
    for (const reply of [
      await tess.browser.get(`/api/assignments/${made.id}`),
      await tess.browser.get("/api/assignments"),
      await copy(ben.browser, token, org),
    ])
      expect(reply.text).not.toContain(token);
    await copy(ben.browser, token, other);
    expect(school.logs.join("\n")).not.toContain(token);
  });

  it("is refused plainly when the copy wouldn't fit", async () => {
    const made = await setUp();
    const token = await share(made.id);
    await school.db
      .prepare(
        `INSERT INTO boards (id, organization_id, owner_id, name, update_bytes, created_at, updated_at)
         VALUES ('fullboard_____________', ?1, ?2, 'Full', ?3, 0, 0)`,
      )
      .bind(other, ben.id, TEACHER_BYTES_MAX)
      .run();
    const reply = await copy(ben.browser, token, other);
    expect([reply.status, reply.text]).toEqual([409, '{"error":{"code":"full"}}']);
    const counts = await school.db.prepare("SELECT COUNT(*) AS n FROM assignments").first<number>("n");
    expect(counts).toBe(1);
  });

  it("limits how often one address may try", async () => {
    const guesser = await sessionFor(school.mf, school.db, { userId: ben.id });
    guesser.address = "203.0.113.77";
    const { passed, last } = await untilLimited(120, () => copy(guesser, "A".repeat(43), other));
    expect(passed).toBeGreaterThan(100);
    expect(last.text).toBe('{"error":{"code":"rate_limited"}}');
  });
});
