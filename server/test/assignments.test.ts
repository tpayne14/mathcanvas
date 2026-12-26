// Assignments over HTTP, on the deployed bundle with a local D1, rooms and bucket (docs/phase3-plan.md, steps C1 to
// C5): a made-up class, a planted answer key that no student may get hold of while it is held back, tries, time
// limits, locks, marks, work boards and supports.
import fc from "fast-check";
import * as Y from "yjs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { decodeUpdates, TEACHER_BYTES_MAX } from "../../shared/boards";
import { NOTICE_VERSION } from "../../shared/join";
import type { Answer } from "../../shared/questions";
import type { AssignmentBody, StudentWorkBody } from "../../shared/work";
import { routes } from "../src/routes";
import { sessionFor, type Browser, type Reply } from "./client";
import { addStudents, makeClass, startSchool, type School } from "./school";

let school: School;

beforeAll(async () => {
  school = await startSchool();
});
afterAll(() => school?.mf.dispose());

const qid = (name: string) => `question-${name}`;

/** Strings that only the answer keys (and the teacher's pen) hold. */
const SECRET = {
  number: "918273645",
  steps: "564738291",
  cell: "135792468",
  line: "8642",
  point: "7.0625",
  tolerance: "0.0031415",
  pen: "penmarkpenmark",
  comment: "secret-comment-words",
};

const QUESTIONS = [
  { id: qid("number"), type: "number", prompt: "What is it?", points: 2 },
  { id: qid("steps"), type: "steps", prompt: "Solve", given: "2x + 1 = 9", points: 2 },
  { id: qid("table"), type: "table", prompt: "Fill in", columns: ["x", "y"], rows: [["1", null]], points: 1 },
  { id: qid("line"), type: "graph", prompt: "Plot it", points: 1 },
  { id: qid("points"), type: "graph", prompt: "Plot the point", points: 1 },
  {
    id: qid("choice"),
    type: "choice",
    prompt: "Pick one",
    points: 1,
    choices: [
      { id: "c1", text: "first" },
      { id: "c2", text: "second" },
      { id: "c3", text: "third" },
    ],
  },
  { id: qid("open"), type: "open", prompt: "Explain", points: 3 },
];
const KEYS = {
  [qid("number")]: { answer: SECRET.number, tolerance: Number(SECRET.tolerance) },
  [qid("steps")]: { answer: `x = ${SECRET.steps}` },
  [qid("table")]: { cells: { "0,1": SECRET.cell } },
  [qid("line")]: { line: `y = ${SECRET.line}x + 1` },
  [qid("points")]: { points: [[Number(SECRET.point), 2]] },
  [qid("choice")]: { correct: ["c2"] },
};

const board = (text: string) => {
  const doc = new Y.Doc();
  doc.getMap("m").set(text.slice(0, 8), text);
  return Y.encodeStateAsUpdate(doc);
};
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 1]);

let org: string;
let tess: { id: string; email: string; browser: Browser };
let ada: typeof tess;
let klass: string;
let sam: { id: string; browser: Browser };
let lee: typeof sam;

async function student(id: string) {
  const browser = await sessionFor(school.mf, school.db, { studentId: id });
  expect((await browser.post("/api/student/notice", { version: NOTICE_VERSION })).status).toBe(200);
  return { id, browser };
}

beforeEach(async () => {
  await school.reset();
  org = await school.organization();
  tess = await school.teacher(org, "tess");
  ada = await school.teacher(org, "ada");
  klass = (await makeClass(tess.browser, org)).id;
  await tess.browser.post(`/api/classes/${klass}/staff`, { email: ada.email, role: "aide" });
  const [a, b] = await addStudents(tess.browser, klass, "Sam S.", "Lee M.");
  sam = await student(a!.id);
  lee = await student(b!.id);
});

const ok = <T = Record<string, unknown>>(reply: Reply): T => {
  if (reply.status >= 300) throw new Error(`${reply.status} ${reply.text}`);
  return reply.json as T;
};

interface Setup {
  settings?: object;
  give?: object;
  questions?: object[];
  keys?: object;
}

/** An assignment with a board and a picture, given to the class. */
async function setUp({ settings = {}, give = {}, questions = QUESTIONS, keys = KEYS }: Setup = {}) {
  const made = ok<AssignmentBody>(
    await tess.browser.post("/api/assignments", {
      organizationId: org,
      title: "Lines",
      settings: { points: true, ...settings },
      questions,
      keys,
    }),
  );
  const at = `/api/boards/${made.boardId}`;
  ok(await tess.browser.send("POST", `${at}/updates?id=teacher-board-1`, board("what students see")));
  ok(await tess.browser.send("POST", `${at}/pictures?id=picture-0000001`, PNG));
  const given = ok<{ id: string }>(
    await tess.browser.post(`/api/assignments/${made.id}/give`, { classId: klass, ...give }),
  );
  const grid = ok<{ students: { workId: string; studentId: string }[] }>(
    await tess.browser.get(`/api/given/${given.id}`),
  );
  const workOf = (who: { id: string }) => grid.students.find((s) => s.studentId === who.id)?.workId as string;
  return { assignment: made, given: given.id, samWork: workOf(sam), leeWork: workOf(lee) };
}

let entries = 0;
const entry = (question: string, answer: Answer, extra: object = {}) => ({
  id: `entry-${String(++entries).padStart(8, "0")}`,
  questionId: qid(question),
  answer,
  check: false,
  deviceAt: Date.now(),
  n: entries,
  ...extra,
});
const send = (who: Browser, work: string, ...list: object[]) =>
  who.post(`/api/work/${work}/answers`, { entries: list, sentAt: Date.now() });
const handIn = (who: Browser, work: string, answers: object[] = [], extra: object = {}) =>
  who.post(`/api/work/${work}/hand-in`, {
    id: `handin-${++entries}-x`,
    round: 1,
    deviceAt: Date.now(),
    sentAt: Date.now(),
    answers,
    ...extra,
  });
const open = async (who: Browser, work: string) => ok<StudentWorkBody>(await who.post(`/api/work/${work}/open`));
const see = async (who: Browser, work: string) => ok<StudentWorkBody>(await who.get(`/api/work/${work}`));

interface TeacherView {
  keys: Record<string, unknown> | null;
  entries: { id: string; by: string | null }[];
  results: Record<string, { verdict: string; triesUsed: number; notCounted: Record<string, string> }>;
  mark: { done: boolean; points: number; outOf: number; needsLook: boolean };
  marks: Record<string, { by: string; points: number | null }>;
  late: boolean;
  offline: boolean;
  afterTime: boolean;
}
const review = async (work: string, who: Browser = tess.browser) => ok<TeacherView>(await who.get(`/api/work/${work}`));
const push = (who: Browser, work: string, text: string, extra = "", id = `update-${++entries}-abc`) =>
  who.send(
    "POST",
    `/api/work/${work}/updates?id=${id}&deviceAt=${Date.now()}&sentAt=${Date.now()}${extra}`,
    board(text),
  );
const boardText = async (who: Browser, work: string, layer = "work") => {
  const reply = await who.get(`/api/work/${work}/updates?layer=${layer}`);
  expect(reply.status).toBe(200);
  const doc = new Y.Doc();
  for (const u of decodeUpdates(reply.raw).updates) Y.applyUpdate(doc, u.data);
  return Object.values(doc.getMap("m").toJSON()).sort();
};
/** As if the student had opened it this long ago, and everything since had happened that much earlier. */
async function openedAgo(work: string, ms: number) {
  const was = await school.db
    .prepare("SELECT opened_at FROM works WHERE id = ?1")
    .bind(work)
    .first<number>("opened_at");
  const shift = Date.now() - ms - was!;
  await school.db.batch([
    school.db.prepare("UPDATE works SET opened_at = opened_at + ?2, rev = rev + 1 WHERE id = ?1").bind(work, shift),
    school.db.prepare("UPDATE work_answers SET received_at = received_at + ?2 WHERE work_id = ?1").bind(work, shift),
  ]);
}

describe("practice checked right away", () => {
  it("lists without questions, starts on open, sends the key with the work and counts the server's own check", async () => {
    const { samWork } = await setUp();
    const list = ok<{ work: Record<string, unknown>[] }>(await sam.browser.get("/api/student/work"));
    expect(list.work).toMatchObject([{ id: samWork, title: "Lines", status: "not_started" }]);
    expect(JSON.stringify(list)).not.toContain("What is it?");
    // Nothing inside before opening: neither the questions nor the board.
    for (const path of [`/api/work/${samWork}`, `/api/work/${samWork}/updates`]) {
      expect((await sam.browser.get(path)).status, path).toBe(404);
    }
    const view = await open(sam.browser, samWork);
    expect(view.questions.map((q) => q.id)).toEqual(QUESTIONS.map((q) => q.id));
    expect(view.key).toMatchObject({ keys: { [qid("number")]: { answer: SECRET.number } } });
    const after = ok<StudentWorkBody>(
      await send(sam.browser, samWork, entry("number", { text: SECRET.number }, { check: true })),
    );
    expect(after.key).toMatchObject({ results: { [qid("number")]: { verdict: "right" } } });
    expect((await review(samWork)).mark).toMatchObject({ done: false, points: 2, outOf: 11 });
  });

  it("counts tries on the server, however many the device sends", async () => {
    const { samWork } = await setUp({ settings: { tries: 2 } });
    await open(sam.browser, samWork);
    const attempt = (text: string, n: number) => entry("number", { text }, { check: true, deviceAt: 1000 + n });
    await send(sam.browser, samWork, attempt("1", 1), attempt("2", 2));
    const after = ok<StudentWorkBody>(await send(sam.browser, samWork, attempt(SECRET.number, 3)));
    expect(after.triesUsed[qid("number")]).toBe(2);
    expect((await review(samWork)).results[qid("number")]).toMatchObject({ verdict: "wrong", triesUsed: 2 });
    // Handing in doesn't check it either.
    await handIn(sam.browser, samWork);
    expect((await review(samWork)).results[qid("number")]!.verdict).toBe("wrong");
  });
});

describe("a key that is held back", () => {
  /** Everything built from the routes themselves, asked with every id there is, as this student. */
  async function everything(who: Browser, ids: Record<string, string[]>, only?: "GET") {
    const got: { path: string; text: string }[] = [];
    const bodies = [
      {},
      { entries: [], sentAt: Date.now() },
      { entries: [entry("number", { text: "1" }, { check: true })], sentAt: Date.now() },
      { id: "handin-sweep-1", round: 1, deviceAt: 1, sentAt: 1 },
      { marks: [] },
      { accept: true },
      { released: true },
      { questions: [], keys: {} },
      { withGiven: true },
      { version: 1 },
      { junk: "x".repeat(100) },
    ];
    for (const route of routes) {
      if (/sign-out|^\/api\/(join|auth)\//.test(route.path) || (only && route.method !== only)) continue;
      const names = [...route.path.matchAll(/:(\w+)/g)].map((m) => m[1]!);
      let paths = [route.path];
      for (const name of names)
        paths = paths.flatMap((p) => (ids[name] ?? ["missing"]).map((id) => p.replace(`:${name}`, id)));
      for (const path of paths) {
        const query = "?layer=work&after=0&id=sweep-update-1&deviceAt=1&sentAt=1";
        const marks = "?layer=marks&id=sweep-update-2&deviceAt=1&sentAt=1";
        for (const address of /updates|history/.test(path) ? [path + query, path + marks] : [path + query]) {
          const tries: unknown[] = route.method === "GET" ? [undefined] : route.binary ? [board("sweep"), PNG] : bodies;
          for (const body of tries) {
            const reply = await who.send(route.method, address, body);
            let text = reply.text;
            // Board content arrives as bytes: read it, too.
            if (reply.headers.get("Content-Type") === "application/octet-stream" && route.method === "GET") {
              const doc = new Y.Doc();
              for (const u of decodeUpdates(reply.raw).updates) Y.applyUpdate(doc, u.data);
              text += JSON.stringify(doc.getMap("m").toJSON());
            }
            got.push({ path: `${route.method} ${address} ${reply.status}`, text });
          }
        }
      }
    }
    return got;
  }

  const found = (got: { path: string; text: string }[], secrets: string[]) =>
    got.flatMap((g) => secrets.filter((s) => g.text.includes(s)).map((s) => `${s} in ${g.path}`));

  async function prepare(settings: object) {
    const made = await setUp({ settings });
    const { given, assignment, samWork, leeWork } = made;
    await open(sam.browser, samWork);
    // The teacher has commented, marked and drawn on it: that says what is right too.
    await push(tess.browser, samWork, SECRET.pen, "&layer=marks");
    ok(
      await tess.browser.send("PUT", `/api/work/${samWork}/marks`, {
        marks: [{ questionId: qid("number"), points: 1, comment: SECRET.comment }],
      }),
    );
    const ids = {
      workId: [samWork, leeWork],
      givenId: [given],
      assignmentId: [assignment.id],
      boardId: [assignment.boardId],
      classId: [klass],
      studentId: [sam.id, lee.id],
      organizationId: [org],
      userId: [tess.id],
      pictureId: ["picture-0000001"],
    };
    return { ...made, ids };
  }

  const ALL = Object.values(SECRET);

  it.each([
    ["a test", { test: { minutes: 30, shuffle: true } }],
    ["practice checked later", { check: "later", tries: 3 }],
  ])(
    "reaches no student of %s, by any request, answer or error",
    async (_, settings) => {
      const { samWork, ids } = await prepare(settings);
      const view = await see(sam.browser, samWork);
      expect(view.key).toBe("held");
      expect(view.mark).toBeNull();
      expect(view.teacher).toEqual({});
      const got = await everything(sam.browser, ids);
      expect(got.length).toBeGreaterThan(300);
      expect(found(got, ALL)).toEqual([]);
      expect(got.filter((g) => /"verdict"|"correct"|"keys":|"results"/.test(g.text))).toEqual([]);
      // The search can see them: the teacher's own requests find every one.
      const theirs = await everything(tess.browser, { ...ids, workId: [samWork] }, "GET");
      for (const secret of ALL) expect(found(theirs, [secret]).length, secret).toBeGreaterThan(0);
    },
    120_000,
  );

  it("is sent once the teacher releases it, with the marks", async () => {
    const { given, samWork } = await setUp({ settings: { test: { minutes: 30 } } });
    await open(sam.browser, samWork);
    await handIn(sam.browser, samWork, [entry("number", { text: SECRET.number })]);
    expect((await see(sam.browser, samWork)).key).toBe("held");
    expect((await ada.browser.send("PATCH", `/api/given/${given}`, { released: true })).status).toBe(404);
    ok(await tess.browser.send("PATCH", `/api/given/${given}`, { released: true }));
    const view = await see(sam.browser, samWork);
    expect(view.key).toMatchObject({ results: { [qid("number")]: { verdict: "right" } } });
    expect(view.mark).toMatchObject({ done: true, points: 2 });
  });
});

describe("what is frozen when it is given", () => {
  it("carries nothing the teacher erased or wrote over, and opens the same", async () => {
    const made = ok<AssignmentBody>(
      await tess.browser.post("/api/assignments", {
        organizationId: org,
        title: "Lines",
        questions: QUESTIONS,
        keys: KEYS,
      }),
    );
    const doc = new Y.Doc();
    const sent: Uint8Array[] = [];
    doc.on("update", (update: Uint8Array) => sent.push(update));
    const map = doc.getMap<unknown>("m");
    map.set("kept", "what students see");
    map.set("answer", "erasedsecret-one");
    map.delete("answer");
    map.set("value", "overwrittensecret-two");
    map.set("value", "new words");
    const note = new Y.Map<string>();
    map.set("note", note);
    note.set("text", "nestedsecret-three");
    map.delete("note");
    const text = doc.getText("t");
    text.insert(0, "Solve: typedsecret-four");
    text.delete(7, 16);
    // A change that waits for one the server never got.
    const other = new Y.Doc();
    other.getMap("m").set("first", 1);
    const before = Y.encodeStateVector(other);
    other.getMap("m").set("waiting", "pendingsecret-five");
    sent.push(Y.encodeStateAsUpdate(other, before));
    let n = 0;
    for (const update of sent) {
      ok(await tess.browser.send("POST", `/api/boards/${made.boardId}/updates?id=erased-board-${++n}`, update));
    }
    const given = ok<{ id: string }>(await tess.browser.post(`/api/assignments/${made.id}/give`, { classId: klass }));
    const grid = ok<{ students: { workId: string; studentId: string }[] }>(
      await tess.browser.get(`/api/given/${given.id}`),
    );
    const work = grid.students.find((x) => x.studentId === sam.id)!.workId;
    await open(sam.browser, work);
    const reply = await sam.browser.get(`/api/work/${work}/updates`);
    const secrets = [
      "erasedsecret-one",
      "overwrittensecret-two",
      "nestedsecret-three",
      "typedsecret-four",
      "pendingsecret-five",
    ];
    expect(secrets.filter((secret) => reply.text.includes(secret))).toEqual([]);
    const copy = new Y.Doc();
    for (const u of decodeUpdates(reply.raw).updates) Y.applyUpdate(copy, u.data);
    expect(copy.getMap("m").toJSON()).toEqual(map.toJSON());
    expect(copy.getText("t").toString()).toBe(text.toString());
    // The teacher's own board still has them: the check can see such text.
    const own = await tess.browser.get(`/api/boards/${made.boardId}/updates`);
    for (const secret of secrets) expect(own.text, secret).toContain(secret);
  });
});

describe("a released key", () => {
  const right = () => entry("number", { text: SECRET.number });
  const held = async (who: Browser, work: string) => {
    const view = await see(who, work);
    const list = ok<{ work: { id: string; mark: unknown }[] }>(await who.get("/api/student/work"));
    expect([view.key, view.mark, view.teacher]).toEqual(["held", null, {}]);
    expect(list.work.find((w) => w.id === work)!.mark).toBeNull();
    expect(await boardText(who, work, "marks")).toEqual([]);
    expect(JSON.stringify(view)).not.toContain(SECRET.number);
  };

  it("is not sent to a student who hasn't done the work: handed in, or out of time", async () => {
    const { given, samWork, leeWork } = await setUp({ settings: { test: { minutes: 30 } } });
    for (const work of [samWork, leeWork]) {
      ok(await push(tess.browser, work, SECRET.pen, "&layer=marks"));
      ok(await tess.browser.send("PUT", `/api/work/${work}/marks`, { marks: [{ questionId: null, comment: "c" }] }));
    }
    await open(sam.browser, samWork);
    await handIn(sam.browser, samWork, [right()]);
    ok(await tess.browser.send("PATCH", `/api/given/${given}`, { released: true }));
    expect((await see(sam.browser, samWork)).key).not.toBe("held");
    // Lee was away, and opens it now.
    await open(lee.browser, leeWork);
    await held(lee.browser, leeWork);
    // Once the time is up it can't be answered any more, and the key shows.
    await openedAgo(leeWork, 31 * 60_000);
    const view = await see(lee.browser, leeWork);
    expect(view.key).toMatchObject({ keys: { [qid("number")]: { answer: SECRET.number } } });
    expect(view.teacher[""]!.comment).toBe("c");
    expect(await boardText(lee.browser, leeWork, "marks")).toEqual([SECRET.pen]);
  });

  it("is not sent before a hand-in, and answers and drawing made after it don't count", async () => {
    const { given, samWork, leeWork } = await setUp({ settings: { check: "later" } });
    await open(sam.browser, samWork);
    await open(lee.browser, leeWork);
    await handIn(sam.browser, samWork, [entry("number", { text: "1" })]);
    ok(await tess.browser.send("PATCH", `/api/given/${given}`, { released: true }));
    await held(lee.browser, leeWork);
    // Lee's first hand-in, after the release: what it carries counts.
    await handIn(lee.browser, leeWork, [right()]);
    expect((await review(leeWork)).mark.points).toBe(2);
    // Sam reads the key and types it in.
    await new Promise((resolve) => setTimeout(resolve, 5));
    const copied = right();
    const view = ok<StudentWorkBody>(await send(sam.browser, samWork, copied));
    expect(view.notCounted[copied.id]).toBe("after_release");
    await handIn(sam.browser, samWork, [right()]);
    expect((await review(samWork)).mark.points).toBe(0);
    ok(await push(sam.browser, samWork, "copied working"));
    const history = ok<{ entries: { by: string; late: boolean }[] }>(
      await tess.browser.get(`/api/work/${samWork}/history`),
    );
    expect(history.entries.filter((e) => e.by === sam.id).map((e) => e.late)).toEqual([true]);
    // Sent back to fix, what is made now counts again.
    ok(await tess.browser.post(`/api/work/${samWork}/return`));
    await send(sam.browser, samWork, right());
    expect((await review(samWork)).mark.points).toBe(2);
  });
});

describe("hand-ins", () => {
  const stored = async (work: string) =>
    (
      await school.db
        .prepare("SELECT id, entries FROM work_handins WHERE work_id = ?1 ORDER BY id")
        .bind(work)
        .all<{ id: string; entries: string }>()
    ).results;

  it("keep the list of what was handed in only where that locks it, and stop at 200", async () => {
    const free = await setUp();
    await open(sam.browser, free.samWork);
    ok(await handIn(sam.browser, free.samWork, [entry("number", { text: "1" })], { id: "handin-first-one" }));
    expect((await stored(free.samWork)).map((h) => h.entries)).toEqual(["[]"]);
    await school.db.batch(
      Array.from({ length: 199 }, (_, i) =>
        school.db
          .prepare("INSERT INTO work_handins VALUES (?1, ?2, 1, 1, 1, '[]', NULL)")
          .bind(free.samWork, `handin-filler-${i}`),
      ),
    );
    const more = await handIn(sam.browser, free.samWork);
    expect([more.status, more.text]).toEqual([409, '{"error":{"code":"limit"}}']);
    // One already in, sent again, is answered as before.
    ok(await handIn(sam.browser, free.samWork, [], { id: "handin-first-one" }));

    const locked = await setUp({ settings: { changeAfterHandIn: false } });
    await open(sam.browser, locked.samWork);
    ok(await handIn(sam.browser, locked.samWork, [entry("number", { text: "1" })]));
    ok(await handIn(sam.browser, locked.samWork));
    const rows = await stored(locked.samWork);
    expect(rows.map((h) => (JSON.parse(h.entries) as string[]).length)).toEqual([1]);
  });
});

describe("a work board's times", () => {
  it("are whole numbers that are there, so a lock can't be slipped past", async () => {
    const { samWork } = await setUp({ settings: { changeAfterHandIn: false } });
    await open(sam.browser, samWork);
    await handIn(sam.browser, samWork);
    const now = Date.now();
    const wrong = ["Infinity", "-Infinity", "NaN", "1.5", "-1", "1e300", "0x10", "", null, "9999999999999999"];
    for (const value of wrong) {
      for (const name of ["deviceAt", "sentAt"]) {
        const times = new URLSearchParams({ deviceAt: String(now), sentAt: String(now) });
        if (value === null) times.delete(name);
        else times.set(name, value);
        const reply = await sam.browser.send(
          "POST",
          `/api/work/${samWork}/updates?id=update-times-1&${times}`,
          board("slipped in"),
        );
        expect([reply.status, reply.text], `${name}=${value}`).toEqual([400, '{"error":{"code":"bad_request"}}']);
      }
    }
    expect(await boardText(tess.browser, samWork)).toEqual(["what students see"]);
  });
});

describe("the class grid", () => {
  it("reads answers only for work whose kept result is out of date", async () => {
    const { given, samWork } = await setUp();
    await open(sam.browser, samWork);
    await handIn(sam.browser, samWork, [entry("number", { text: SECRET.number }, { check: true })]);
    const before = ok(await tess.browser.get(`/api/given/${given}`));
    // An answer that would break anything that reads it, added without moving the work on.
    await school.db
      .prepare("INSERT INTO work_answers VALUES (?1, 'unreadable-row', 'question-number', '{', 0, 0, 0, 0, 0, NULL)")
      .bind(samWork)
      .run();
    expect(ok(await tess.browser.get(`/api/given/${given}`))).toEqual(before);
    await school.db.prepare("UPDATE works SET rev = rev + 1 WHERE id = ?1").bind(samWork).run();
    expect((await tess.browser.get(`/api/given/${given}`)).status).toBe(500);
  });
});

describe("another student's work", () => {
  it("answers as if there were no such thing, on every endpoint of a work", async () => {
    const { samWork, leeWork } = await setUp();
    await open(sam.browser, samWork);
    await open(lee.browser, leeWork);
    await push(lee.browser, leeWork, "lee's own working");
    ok(await send(lee.browser, leeWork, entry("number", { text: "77" })));
    const work = routes.filter((r) => r.path.startsWith("/api/work/:workId"));
    expect(work.length).toBeGreaterThan(10);
    for (const route of work) {
      const path = route.path.replace(":workId", leeWork).replace(":pictureId", "picture-0000001");
      const body = route.binary
        ? PNG
        : { entries: [entry("number", { text: "1" })], sentAt: 1, id: "handin-sweep-9", round: 1, deviceAt: 1 };
      const reply = await sam.browser.send(
        route.method,
        `${path}?id=update-sweep-9&deviceAt=1&sentAt=1`,
        route.method === "GET" ? undefined : body,
      );
      expect([reply.status, reply.text], `${route.method} ${route.path}`).toEqual([
        404,
        '{"error":{"code":"not_found"}}',
      ]);
    }
    const list = await sam.browser.get("/api/student/work");
    expect(list.text).not.toContain(leeWork);
    expect((await review(leeWork)).entries).toHaveLength(1);
  });
});

describe("a test", () => {
  const minute = 60_000;
  const timed = { test: { minutes: 10 } };
  const right = () => entry("number", { text: SECRET.number });

  it("runs its time by the server's clock from the first open, whatever the device says", async () => {
    const { samWork } = await setUp({ settings: timed });
    const first = await open(sam.browser, samWork);
    expect(first.timeLeft).toBeGreaterThan(10 * minute - 5_000);
    expect(first.timeLeft).toBeLessThanOrEqual(10 * minute);
    // Just inside: the time, and the half minute allowed for the network.
    await openedAgo(samWork, 10 * minute + 25_000);
    await send(sam.browser, samWork, entry("number", { text: "1" }, { deviceAt: Date.now() - 10 * minute }));
    expect((await review(samWork)).results[qid("number")]!.verdict).toBe("wrong");
    // Just outside, with a device that says it was made long ago.
    await openedAgo(samWork, 10 * minute + 31_000);
    const late = entry("number", { text: SECRET.number }, { deviceAt: Date.now() - 9 * minute });
    const view = ok<StudentWorkBody>(await send(sam.browser, samWork, late));
    expect(view.notCounted[late.id]).toBe("after_time");
    expect(view.locked).toBe(true);
    // Opening again starts nothing over.
    expect((await open(sam.browser, samWork)).timeLeft).toBe(0);
    let seen = await review(samWork);
    expect([seen.results[qid("number")]!.verdict, seen.afterTime, seen.offline]).toEqual(["wrong", true, true]);
    // The teacher judges: an aide can't.
    expect((await ada.browser.post(`/api/work/${samWork}/accept-late`, { accept: true })).status).toBe(404);
    ok(await tess.browser.post(`/api/work/${samWork}/accept-late`, { accept: true }));
    seen = await review(samWork);
    expect(seen.results[qid("number")]!.verdict).toBe("right");
  });

  it("gives the student's extra time, also when it is added while it runs, and never takes it back", async () => {
    const profile = { extraTime: 1.5, hints: false, calculator: true, fewerQuestions: false, version: 0 };
    ok(await tess.browser.send("PUT", `/api/students/${sam.id}/profile`, profile));
    const { samWork, leeWork } = await setUp({ settings: timed });
    expect((await open(sam.browser, samWork)).timeLeft).toBeGreaterThan(14 * minute);
    expect((await open(lee.browser, leeWork)).timeLeft).toBeLessThanOrEqual(10 * minute);
    await openedAgo(samWork, 14 * minute);
    await openedAgo(leeWork, 14 * minute);
    await send(sam.browser, samWork, right());
    await send(lee.browser, leeWork, right());
    expect((await review(samWork)).results[qid("number")]!.verdict).toBe("right");
    expect((await review(leeWork)).results[qid("number")]!.verdict).toBe("none");
    // Lee gets double time now: the same answer counts. Sam's is taken back to none: the time stays.
    ok(await tess.browser.send("PUT", `/api/students/${lee.id}/profile`, { ...profile, extraTime: 2 }));
    ok(await tess.browser.send("PUT", `/api/students/${sam.id}/profile`, { ...profile, extraTime: 1, version: 1 }));
    expect((await review(leeWork)).results[qid("number")]!.verdict).toBe("right");
    expect((await review(samWork)).results[qid("number")]!.verdict).toBe("right");
  });

  it("stops its clock while the class is paused, and adds the time back", async () => {
    const { samWork } = await setUp({ settings: timed });
    await open(sam.browser, samWork);
    const pause = async (paused: boolean) =>
      ok(await tess.browser.post(`/api/classes/${klass}/live/pause`, { paused, words: "" }));
    const pauses = async () =>
      (await school.db.prepare("SELECT started_at, ended_at FROM class_pauses WHERE class_id = ?1").bind(klass).all())
        .results as { started_at: number; ended_at: number | null }[];
    // Twice: one pause.
    await pause(true);
    await pause(true);
    expect(await pauses()).toEqual([{ started_at: expect.any(Number), ended_at: null }]);
    // As if opened 20 minutes ago and paused one minute in.
    await openedAgo(samWork, 20 * minute);
    await school.db
      .prepare("UPDATE class_pauses SET started_at = ?1")
      .bind(Date.now() - 19 * minute)
      .run();
    const stopped = await see(sam.browser, samWork);
    expect(stopped.locked).toBe(false);
    expect(Math.abs(stopped.timeLeft! - 9 * minute)).toBeLessThan(5_000);
    await send(sam.browser, samWork, right());
    let seen = await review(samWork);
    expect([seen.results[qid("number")]!.verdict, seen.afterTime]).toEqual(["right", false]);
    expect((await push(sam.browser, samWork, "while paused")).status).toBe(200);
    await pause(false);
    await pause(false);
    expect(await pauses()).toEqual([{ started_at: expect.any(Number), ended_at: expect.any(Number) }]);
    expect(Math.abs((await see(sam.browser, samWork)).timeLeft! - 9 * minute)).toBeLessThan(5_000);
    // A second pause adds to the first. The 9 minutes, and the half minute, then run out.
    await openedAgo(samWork, 40 * minute);
    await school.db
      .prepare("UPDATE class_pauses SET started_at = ?1, ended_at = ?2")
      .bind(Date.now() - 39 * minute, Date.now() - 20 * minute)
      .run();
    await school.db
      .prepare("INSERT INTO class_pauses VALUES (?1, ?2, ?3)")
      .bind(klass, Date.now() - 15 * minute, Date.now() - 5 * minute)
      .run();
    // 40 minutes since the start, 29 of them paused: 10 minutes and the half minute are over.
    const over = await see(sam.browser, samWork);
    expect([over.locked, over.timeLeft]).toEqual([true, 0]);
    // A pause after the end gives nothing back.
    await pause(true);
    expect((await see(sam.browser, samWork)).locked).toBe(true);
    seen = await review(samWork);
    expect(seen.results[qid("number")]!.verdict).toBe("right");
  });

  it("ends a pause with the class", async () => {
    await setUp({ settings: timed });
    ok(await tess.browser.post(`/api/classes/${klass}/live/pause`, { paused: true, words: "" }));
    const { version } = ok<{ version: number }>(await tess.browser.get(`/api/classes/${klass}`));
    ok(await tess.browser.post(`/api/classes/${klass}/end`, { version }));
    const open = await school.db.prepare("SELECT COUNT(*) AS n FROM class_pauses WHERE ended_at IS NULL").first("n");
    expect(open).toBe(0);
  });

  it("is locked once handed in: later answers, hand-ins and drawing change nothing", async () => {
    const { samWork } = await setUp({ settings: { test: { minutes: null } } });
    await open(sam.browser, samWork);
    ok(await push(sam.browser, samWork, "before"));
    const made = Date.now() - 1_000;
    await handIn(sam.browser, samWork, [entry("number", { text: "1" })]);
    const sneaked = right();
    const view = ok<StudentWorkBody>(await send(sam.browser, samWork, sneaked));
    expect([view.locked, view.notCounted[sneaked.id]]).toEqual([true, "after_hand_in"]);
    await handIn(sam.browser, samWork, [sneaked, right()]);
    await handIn(sam.browser, samWork, [], { round: 2 });
    let seen = await review(samWork);
    expect([seen.results[qid("number")]!.verdict, seen.mark.points]).toEqual(["wrong", 0]);
    // Drawn after: refused, by the student or the teacher. Drawn before and only now arriving: kept, and marked so.
    const after = await push(sam.browser, samWork, "after");
    expect([after.status, after.text]).toEqual([409, '{"error":{"code":"locked"}}']);
    expect((await push(tess.browser, samWork, "teacher's")).status).toBe(409);
    const queued = await sam.browser.send(
      "POST",
      `/api/work/${samWork}/updates?id=update-queued-1&deviceAt=${made - 5_000}&sentAt=${Date.now()}`,
      board("queued"),
    );
    expect(queued.status).toBe(200);
    expect(await boardText(tess.browser, samWork)).toEqual(["before", "queued", "what students see"]);
    const history = ok<{ entries: { by: string; late: boolean }[] }>(
      await tess.browser.get(`/api/work/${samWork}/history`),
    );
    expect(history.entries.map((e) => [e.by, e.late])).toEqual([
      ["start", false],
      [sam.id, false],
      [sam.id, true],
    ]);
    // A test isn't sent back.
    expect((await tess.browser.post(`/api/work/${samWork}/return`)).status).toBe(409);
    seen = await review(samWork);
    expect(seen.mark.done).toBe(true);
  });

  it("shuffles the order for each student and keeps it", async () => {
    const orders = new Set<string>();
    for (let i = 0; i < 4; i++) {
      const { samWork, leeWork } = await setUp({ settings: { test: { shuffle: true } } });
      for (const [who, work] of [
        [sam, samWork],
        [lee, leeWork],
      ] as const) {
        const view = await open(who.browser, work);
        const order = view.questions.map((q) => q.id).join();
        expect((await see(who.browser, work)).questions.map((q) => q.id).join()).toBe(order);
        orders.add(order);
      }
    }
    expect(orders.size).toBeGreaterThan(3);
  });
});

describe("answers sent again and out of order", () => {
  it("come to the same, however they arrive", async () => {
    const { samWork } = await setUp({ settings: { tries: 2, partial: true } });
    await open(sam.browser, samWork);
    const texts = [SECRET.number, "1", "five", "2"];
    const list = Array.from({ length: 8 }, (_, i) =>
      entry(
        i % 3 === 0 ? "number" : "number",
        { text: texts[i % 4]! },
        { check: i % 3 !== 1, deviceAt: 1000 + (i % 5) },
      ),
    );
    const outcome = async (batches: (typeof list)[]) => {
      await school.db.batch([
        school.db.prepare("DELETE FROM work_answers WHERE work_id = ?1").bind(samWork),
        school.db.prepare("UPDATE works SET rev = rev + 1 WHERE id = ?1").bind(samWork),
      ]);
      for (const batch of batches) ok(await send(sam.browser, samWork, ...batch));
      const seen = await review(samWork);
      return JSON.stringify([seen.results, seen.mark, seen.entries.map((e) => e.id).sort()]);
    };
    const want = await outcome([list]);
    await fc.assert(
      fc.asyncProperty(
        fc.shuffledSubarray(list, { minLength: list.length, maxLength: list.length }),
        fc.array(fc.shuffledSubarray(list), { maxLength: 3 }),
        fc.integer({ min: 1, max: 3 }),
        async (mixed, again, size) => {
          const batches = [];
          for (let i = 0; i < mixed.length; i += size) batches.push(mixed.slice(i, i + size));
          expect(await outcome([...again, ...batches, ...again])).toBe(want);
        },
      ),
      { numRuns: 6 },
    );
  }, 60_000);
});

describe("marks and corrections", () => {
  it("keeps the teacher's mark when a corrected key checks the answers again", async () => {
    const { given, samWork, leeWork } = await setUp();
    for (const [who, work] of [
      [sam, samWork],
      [lee, leeWork],
    ] as const) {
      await open(who.browser, work);
      await handIn(who.browser, work, [entry("number", { text: "41" })]);
    }
    ok(
      await tess.browser.send("PUT", `/api/work/${samWork}/marks`, {
        marks: [{ questionId: qid("number"), points: 1.5, comment: "Close" }],
      }),
    );
    ok(await ada.browser.send("PUT", `/api/work/${leeWork}/marks`, { marks: [{ questionId: null, done: false }] }));
    const question = QUESTIONS[0]!;
    ok(
      await tess.browser.post(`/api/given/${given}/correct`, {
        questions: [question],
        keys: { [question.id]: { answer: "41" } },
      }),
    );
    const one = await review(samWork);
    expect([one.results[question.id]!.verdict, one.mark.points, one.marks[question.id]]).toMatchObject([
      "right",
      1.5,
      { points: 1.5, by: tess.id },
    ]);
    const two = await review(leeWork);
    expect([two.mark.points, two.mark.done, two.marks[""]!.by]).toEqual([2, false, ada.id]);
    // The assignment's later edits don't reach what was given.
    expect((await review(samWork)).keys).toMatchObject({ [question.id]: { answer: "41" } });
  });

  it("freezes what was given: later edits reach only new ones", async () => {
    const { assignment, samWork } = await setUp();
    ok(
      await tess.browser.send("PATCH", `/api/assignments/${assignment.id}`, {
        title: "Changed",
        settings: {},
        questions: [{ ...QUESTIONS[0], prompt: "Changed" }],
        keys: { [qid("number")]: { answer: "2" } },
        version: 1,
      }),
    );
    const at = `/api/boards/${assignment.boardId}/updates?id=teacher-board-2`;
    ok(await tess.browser.send("POST", at, board("added later")));
    const view = await open(sam.browser, samWork);
    expect([view.title, view.questions[0]!.prompt]).toEqual(["Lines", "What is it?"]);
    expect(await boardText(sam.browser, samWork)).toEqual(["what students see"]);
    expect((await sam.browser.get(`/api/work/${samWork}/pictures/picture-0000001`)).raw).toEqual(PNG);
  });

  it("sends practice back to be fixed, and the new hand-in counts", async () => {
    const { samWork } = await setUp({ settings: { changeAfterHandIn: false } });
    await open(sam.browser, samWork);
    await handIn(sam.browser, samWork, [entry("number", { text: "1" })]);
    ok(await tess.browser.post(`/api/work/${samWork}/return`));
    const back = await see(sam.browser, samWork);
    expect([back.status, back.round, back.locked]).toEqual(["returned", 2, false]);
    // A hand-in of the round before, arriving now, says nothing.
    await handIn(sam.browser, samWork);
    expect((await see(sam.browser, samWork)).status).toBe("returned");
    await handIn(sam.browser, samWork, [entry("number", { text: SECRET.number }, { check: true })], { round: 2 });
    expect([(await see(sam.browser, samWork)).status, (await review(samWork)).mark.points]).toEqual(["handed_in", 2]);
  });

  it("marks late work, and locks after the date only when asked", async () => {
    const past = Date.now() - 60_000;
    const open1 = await setUp({ settings: { due: past } });
    await open(sam.browser, open1.samWork);
    const made = entry("number", { text: SECRET.number }, { deviceAt: Date.now() - 90_000, check: true });
    await handIn(sam.browser, open1.samWork, [made]);
    let seen = await review(open1.samWork);
    expect([seen.late, seen.offline, seen.mark.points]).toEqual([true, false, 2]);

    const locked = await setUp({ settings: { due: past, lockAfterDue: true } });
    await open(sam.browser, locked.samWork);
    // Made after the date: not taken. Finished offline before it: taken, and marked so.
    const after = entry("number", { text: SECRET.number }, { check: true });
    const view = ok<StudentWorkBody>(await send(sam.browser, locked.samWork, after));
    expect([view.locked, view.notCounted[after.id]]).toEqual([true, "after_due"]);
    expect((await push(sam.browser, locked.samWork, "too late")).status).toBe(409);
    const before = entry("steps", { lines: [`x = ${SECRET.steps}`] }, { deviceAt: past - 600_000, check: true });
    await handIn(sam.browser, locked.samWork, [before]);
    seen = await review(locked.samWork);
    expect([seen.results[qid("steps")]!.verdict, seen.offline, seen.late]).toEqual(["right", true, true]);
  });
});

describe("work boards", () => {
  it("keeps the student's work and the teacher's marks apart, records who wrote, and logs opening once", async () => {
    const { samWork } = await setUp();
    await open(sam.browser, samWork);
    ok(await push(sam.browser, samWork, "sam writes"));
    ok(await push(ada.browser, samWork, "aide helps"));
    ok(await push(tess.browser, samWork, "red pen", "&layer=marks"));
    expect((await push(sam.browser, samWork, "forged", "&layer=marks")).status).toBe(404);
    expect(await boardText(sam.browser, samWork)).toEqual(["aide helps", "sam writes", "what students see"]);
    // Practice checked right away: the pen shows.
    expect(await boardText(sam.browser, samWork, "marks")).toEqual(["red pen"]);
    for (let i = 0; i < 3; i++) await review(samWork);
    await review(samWork, ada.browser);
    await boardText(tess.browser, samWork);
    const history = ok<{ entries: { by: string }[] }>(await tess.browser.get(`/api/work/${samWork}/history`));
    expect(history.entries.map((e) => e.by)).toEqual(["start", sam.id, ada.id]);
    expect((await sam.browser.get(`/api/work/${samWork}/history`)).status).toBe(404);
    const log = await school.db
      .prepare("SELECT actor_id, target_kind, target_id FROM access_log WHERE action = 'open_work' ORDER BY actor_id")
      .all();
    expect(log.results).toEqual(
      [ada.id, tess.id].sort().map((actor_id) => ({ actor_id, target_kind: "student", target_id: sam.id })),
    );
  });

  it("keeps a teacher's or aide's help on a layer of its own, read by the student at once", async () => {
    // Nothing is checked until the teacher releases it, so the marks are held back.
    const { samWork, leeWork } = await setUp({ settings: { check: "later" } });
    await open(sam.browser, samWork);
    await open(lee.browser, leeWork);
    ok(await push(tess.browser, samWork, "teacher helps", "&layer=help"));
    ok(await push(ada.browser, samWork, "aide helps", "&layer=help"));
    ok(await push(tess.browser, samWork, "red pen", "&layer=marks"));
    const help = ["aide helps", "teacher helps"];
    expect(await boardText(sam.browser, samWork, "help")).toEqual(help);
    expect(await boardText(sam.browser, samWork, "marks")).toEqual([]);
    expect(await boardText(tess.browser, samWork, "help")).toEqual(help);
    // Never in the student's work, and never written by a student: theirs or anyone's.
    expect(await boardText(sam.browser, samWork)).toEqual(["what students see"]);
    expect((await push(sam.browser, samWork, "forged", "&layer=help")).status).toBe(404);
    expect((await push(lee.browser, samWork, "forged", "&layer=help")).status).toBe(404);
    expect((await lee.browser.get(`/api/work/${samWork}/updates?layer=help`)).status).toBe(404);
    expect((await push(tess.browser, samWork, "x", "&layer=Help")).status).toBe(400);
    expect(await boardText(sam.browser, samWork, "help")).toEqual(help);
    // Who wrote each change is recorded, and the history is the staff's.
    const history = ok<{ entries: { by: string }[] }>(
      await tess.browser.get(`/api/work/${samWork}/history?layer=help`),
    );
    expect(history.entries.map((e) => e.by)).toEqual([tess.id, ada.id]);
    expect((await sam.browser.get(`/api/work/${samWork}/history?layer=help`)).status).toBe(404);
    // Its bytes count toward the work's room.
    const bytes = () =>
      school.db.prepare("SELECT board_bytes FROM works WHERE id = ?1").bind(samWork).first<number>("board_bytes");
    const before = (await bytes())!;
    ok(await push(tess.browser, samWork, "more help", "&layer=help"));
    expect(await bytes()).toBeGreaterThan(before);
  });

  it("lets a case manager read the help and not write it", async () => {
    const { samWork } = await setUp();
    await open(sam.browser, samWork);
    ok(await push(tess.browser, samWork, "teacher helps", "&layer=help"));
    const casey = await school.teacher(org, "casey");
    ok(await tess.browser.post(`/api/students/${sam.id}/case-managers`, { email: casey.email }));
    expect(await boardText(casey.browser, samWork, "help")).toEqual(["teacher helps"]);
    expect((await push(casey.browser, samWork, "no", "&layer=help")).status).toBe(404);
  });

  it("takes no more help once the work is locked, from anyone, and still shows what is there", async () => {
    const { samWork } = await setUp({ settings: { changeAfterHandIn: false } });
    await open(sam.browser, samWork);
    ok(await push(tess.browser, samWork, "before", "&layer=help", "help-before-lock"));
    ok(await handIn(sam.browser, samWork));
    for (const who of [tess.browser, ada.browser]) {
      const reply = await push(who, samWork, "after", "&layer=help");
      expect([reply.status, reply.text]).toEqual([409, '{"error":{"code":"locked"}}']);
    }
    // Sent again, and already kept: answered as kept.
    ok(await push(tess.browser, samWork, "before", "&layer=help", "help-before-lock"));
    expect(await boardText(sam.browser, samWork, "help")).toEqual(["before"]);
  });

  it("gives a student the help as it is now: nothing the teacher erased is in the bytes", async () => {
    const { samWork } = await setUp();
    await open(sam.browser, samWork);
    const doc = new Y.Doc();
    const sent: Uint8Array[] = [];
    doc.on("update", (update: Uint8Array) => sent.push(update));
    const map = doc.getMap<unknown>("m");
    map.set("name", "erasedsecret-help");
    map.delete("name");
    map.set("kept", "start with the 3");
    let n = 0;
    for (const update of sent) {
      const path = `/api/work/${samWork}/updates?layer=help&id=erased-help-${++n}&deviceAt=1&sentAt=1`;
      ok(await tess.browser.send("POST", path, update));
    }
    const reply = await sam.browser.get(`/api/work/${samWork}/updates?layer=help`);
    expect(reply.text).toContain("start with the 3");
    expect(reply.text).not.toContain("erasedsecret-help");
  });

  it("gives a student the marks as they are now: nothing the teacher erased is in the bytes", async () => {
    const { samWork } = await setUp();
    await open(sam.browser, samWork);
    const doc = new Y.Doc();
    const sent: Uint8Array[] = [];
    doc.on("update", (update: Uint8Array) => sent.push(update));
    const map = doc.getMap<unknown>("m");
    map.set("kept", "good work");
    map.set("answer", "erasedsecret-mark");
    map.delete("answer");
    map.set("value", "overwrittensecret-mark");
    map.set("value", "see me");
    let n = 0;
    const send = async (update: Uint8Array) => {
      const path = `/api/work/${samWork}/updates?layer=marks&id=erased-mark-${++n}&deviceAt=1&sentAt=1`;
      ok(await tess.browser.send("POST", path, update));
    };
    for (const update of sent) await send(update);

    const reply = await sam.browser.get(`/api/work/${samWork}/updates?layer=marks`);
    expect(reply.text).not.toContain("erasedsecret-mark");
    expect(reply.text).not.toContain("overwrittensecret-mark");
    const first = decodeUpdates(reply.raw);
    const copy = new Y.Doc();
    for (const u of first.updates) Y.applyUpdate(copy, u.data);
    expect(copy.getMap("m").toJSON()).toEqual(map.toJSON());

    // Nothing new: nothing sent. Something erased later is gone from a device that already had it.
    const again = await sam.browser.get(`/api/work/${samWork}/updates?layer=marks&after=${first.latest}`);
    expect(decodeUpdates(again.raw).updates).toEqual([]);
    sent.length = 0;
    map.delete("kept");
    for (const update of sent) await send(update);
    const later = await sam.browser.get(`/api/work/${samWork}/updates?layer=marks&after=${first.latest}`);
    expect(later.text).not.toContain("good work");
    for (const u of decodeUpdates(later.raw).updates) Y.applyUpdate(copy, u.data);
    expect(copy.getMap("m").toJSON()).toEqual({ value: "see me" });

    // Staff keep everything, and so does the history.
    const staff = await tess.browser.get(`/api/work/${samWork}/updates?layer=marks`);
    expect(staff.text).toContain("erasedsecret-mark");
  });

  it("never stops a student handing in when the teacher's room is full", async () => {
    const { assignment, samWork } = await setUp();
    await open(sam.browser, samWork);
    await school.db
      .prepare("UPDATE boards SET update_bytes = ?2 WHERE id = ?1")
      .bind(assignment.boardId, TEACHER_BYTES_MAX)
      .run();
    const full = await push(sam.browser, samWork, "no room");
    expect([full.status, full.text]).toEqual([409, '{"error":{"code":"full"}}']);
    ok(await handIn(sam.browser, samWork, [entry("number", { text: SECRET.number }, { check: true })]));
    expect((await review(samWork)).mark).toMatchObject({ done: true, points: 2 });
  });

  it("counts students' work toward a co-teacher when a class is left with no teacher", async () => {
    const { assignment, samWork } = await setUp();
    await open(sam.browser, samWork);
    const used = async (who: typeof tess) => ok<{ used: number }>(await who.browser.get("/api/boards")).used;
    const before = await used(tess);
    // The lead makes themselves a co-teacher: the class has no `teacher` now.
    ok(await tess.browser.post(`/api/classes/${klass}/staff`, { email: tess.email, role: "co-teacher" }));
    expect(await used(tess)).toBe(before);
    ok(await push(sam.browser, samWork, "counted"));
    expect(await used(tess)).toBeGreaterThan(before);
    // And that room still stops the work when it is full.
    await school.db
      .prepare("UPDATE boards SET update_bytes = ?2 WHERE id = ?1")
      .bind(assignment.boardId, TEACHER_BYTES_MAX)
      .run();
    const full = await push(sam.browser, samWork, "no room");
    expect([full.status, full.text]).toEqual([409, '{"error":{"code":"full"}}']);
  });

  it("asks the class's teacher for room when a co-teacher gives, as that is where it counts", async () => {
    const { assignment } = await setUp();
    const bea = await school.teacher(org, "bea");
    ok(await tess.browser.post(`/api/classes/${klass}/staff`, { email: bea.email, role: "co-teacher" }));
    const own = ok<AssignmentBody>(
      await bea.browser.post("/api/assignments", {
        organizationId: org,
        title: "Bea's",
        settings: { points: true },
        questions: QUESTIONS,
        keys: KEYS,
      }),
    );
    ok(await bea.browser.send("POST", `/api/boards/${own.boardId}/updates?id=teacher-board-2`, board("bea's")));
    const fill = (boardId: string, bytes: number) =>
      school.db.prepare("UPDATE boards SET update_bytes = ?2 WHERE id = ?1").bind(boardId, bytes).run();
    const give = () => bea.browser.post(`/api/assignments/${own.id}/give`, { classId: klass });
    // Tess, the teacher, is full: the given work would count toward her, so it is refused.
    await fill(assignment.boardId, TEACHER_BYTES_MAX);
    const full = await give();
    expect([full.status, full.text]).toEqual([409, '{"error":{"code":"full"}}']);
    // Bea's own room being full is no reason to refuse it.
    await fill(assignment.boardId, 0);
    await fill(own.boardId, TEACHER_BYTES_MAX);
    ok(await give());
  });

  it("moves the count to the co-teacher when the teacher leaves the class", async () => {
    const { samWork } = await setUp();
    await open(sam.browser, samWork);
    const bea = await school.teacher(org, "bea");
    ok(await tess.browser.post(`/api/classes/${klass}/staff`, { email: bea.email, role: "co-teacher" }));
    const used = async () => ok<{ used: number }>(await bea.browser.get("/api/boards")).used;
    // With a teacher in the class, it isn't the co-teacher's.
    expect(await used()).toBe(0);
    ok(await bea.browser.send("DELETE", `/api/classes/${klass}/staff/${tess.id}`));
    expect(await used()).toBeGreaterThan(0);
  });
});

describe("supports", () => {
  const profile = { extraTime: 2, hints: true, calculator: false, fewerQuestions: true, version: 0 };

  it("are set by a teacher only, and a student reads what applies to their own work", async () => {
    const at = `/api/students/${sam.id}/profile`;
    expect((await ada.browser.send("PUT", at, profile)).status).toBe(404);
    expect((await sam.browser.send("PUT", at, profile)).status).toBe(404);
    ok(await tess.browser.send("PUT", at, profile));
    expect((await tess.browser.send("PUT", at, profile)).status).toBe(409);
    expect(ok(await ada.browser.get(at))).toEqual({ ...profile, version: 1 });
    expect((await sam.browser.get(at)).status).toBe(404);
    expect(ok(await sam.browser.get("/api/student/supports"))).toEqual({
      extraTime: 2,
      hints: true,
      calculator: false,
    });
    expect(ok(await lee.browser.get("/api/student/supports"))).toEqual({
      extraTime: 1,
      hints: false,
      calculator: false,
    });
  });

  it("leaves out every other question for a student with fewer, unless the teacher chose which", async () => {
    ok(await tess.browser.send("PUT", `/api/students/${sam.id}/profile`, profile));
    const auto = await setUp();
    expect((await open(sam.browser, auto.samWork)).questions.map((q) => q.id)).toEqual(
      QUESTIONS.filter((_, i) => i % 2 === 0).map((q) => q.id),
    );
    expect((await open(lee.browser, auto.leeWork)).questions).toHaveLength(QUESTIONS.length);
    const chosen = await setUp({ give: { leaveOut: { [sam.id]: [qid("open")] }, studentIds: [sam.id] } });
    expect((await open(sam.browser, chosen.samWork)).questions).toHaveLength(QUESTIONS.length - 1);
    expect(chosen.leeWork).toBeUndefined();
    const added = await tess.browser.post(`/api/given/${chosen.given}/students`, { studentIds: [lee.id] });
    expect(added.status).toBe(200);
  });
});

describe("deleting", () => {
  it("deletes only the original unless what was given is asked for, and that needs the right in every class", async () => {
    // A co-teacher makes it and gives it to this class and to one of their own, and is then taken off this class.
    const cora = await school.teacher(org, "cora");
    ok(await tess.browser.post(`/api/classes/${klass}/staff`, { email: cora.email, role: "co-teacher" }));
    const own = (await makeClass(cora.browser, org, "Cora's")).id;
    await addStudents(cora.browser, own, "Kim K.");
    const made = ok<AssignmentBody>(
      await cora.browser.post("/api/assignments", {
        organizationId: org,
        title: "Cora's lines",
        questions: QUESTIONS,
        keys: KEYS,
      }),
    );
    const at = `/api/boards/${made.boardId}`;
    ok(await cora.browser.send("POST", `${at}/updates?id=cora-board-1`, board("still here")));
    ok(await cora.browser.send("POST", `${at}/pictures?id=picture-0000002`, PNG));
    const given = ok<{ id: string }>(await cora.browser.post(`/api/assignments/${made.id}/give`, { classId: klass }));
    ok(await cora.browser.post(`/api/assignments/${made.id}/give`, { classId: own }));
    const grid = ok<{ students: { workId: string; studentId: string }[] }>(
      await tess.browser.get(`/api/given/${given.id}`),
    );
    const work = grid.students.find((x) => x.studentId === sam.id)!.workId;
    await open(sam.browser, work);
    ok(await push(sam.browser, work, "sam writes"));
    ok(await tess.browser.send("DELETE", `/api/classes/${klass}/staff/${cora.id}`));

    const count = () =>
      school.db
        .prepare(
          `SELECT (SELECT COUNT(*) FROM assignments) || ' ' || (SELECT COUNT(*) FROM givens) || ' ' ||
             (SELECT COUNT(*) FROM works) AS n`,
        )
        .first<string>("n");
    const before = await count();
    const refused = await cora.browser.send("DELETE", `/api/assignments/${made.id}`, { withGiven: true });
    expect([refused.status, await count()]).toEqual([404, before]);
    // The board by itself is never deleted from under its assignment.
    expect((await cora.browser.send("DELETE", at)).status).toBe(409);

    ok(await cora.browser.send("DELETE", `/api/assignments/${made.id}`));
    expect(await count()).toBe(before!.replace(/^1/, "0"));
    expect(await boardText(sam.browser, work)).toEqual(["sam writes", "still here"]);
    expect((await sam.browser.get(`/api/work/${work}/pictures/picture-0000002`)).raw).toEqual(PNG);
    ok(await send(sam.browser, work, entry("number", { text: SECRET.number }, { check: true })));
    expect((await review(work)).keys).not.toBeNull();
    expect((await school.db.prepare("SELECT * FROM board_cleanups").all()).results).toEqual([]);
  });

  it("takes what was given and the students' work with the assignment, rooms and pictures too", async () => {
    const { assignment, samWork } = await setUp();
    await open(sam.browser, samWork);
    ok(await push(sam.browser, samWork, "sam writes"));
    ok(await sam.browser.send("POST", `/api/work/${samWork}/pictures?id=picture-0000009`, PNG));
    ok(await push(tess.browser, samWork, "help", "&layer=help"));
    const { results } = await school.db
      .prepare("SELECT id FROM givens UNION SELECT id FROM works")
      .all<{ id: string }>();
    const keys = [assignment.boardId, ...results.map((r) => r.id)];
    const before = await (await school.mf.getR2Bucket("PICTURES")).list();
    expect(before.objects.filter((o) => keys.some((id) => o.key.startsWith(`boards/${id}`)))).toHaveLength(3);
    // Its board is not among the teacher's boards, and isn't deleted by itself.
    expect(ok(await tess.browser.get("/api/boards"))).toMatchObject({ boards: [] });
    expect((await tess.browser.send("DELETE", `/api/boards/${assignment.boardId}`)).status).toBe(409);
    ok(await tess.browser.send("DELETE", `/api/assignments/${assignment.id}`, { withGiven: true }));
    for (const table of ["assignments", "assignment_keys", "givens", "given_keys", "works", "work_answers", "boards"]) {
      const count = await school.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<number>("n");
      expect(count, table).toBe(0);
    }
    expect((await school.db.prepare("SELECT * FROM board_cleanups").all()).results).toEqual([]);
    const bucket = await school.mf.getR2Bucket("PICTURES");
    const left = (await bucket.list()).objects.map((o) => o.key);
    expect(left.filter((key) => keys.some((id) => key.startsWith(`boards/${id}`)))).toEqual([]);
    expect((await sam.browser.get(`/api/work/${samWork}`)).status).toBe(404);
  });
});
