// The class's room (docs/pm/phase3-handoff.md, step L1b): who may open its socket and change it, what each is told, what
// it keeps, the hour's close, a full class, and reading what is shown.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as Y from "yjs";
import { decodeUpdates } from "../../shared/boards";
import { parseServerMessage, type ServerMessage, type StaffState, type StudentState } from "../../shared/live";
import { NOTICE_VERSION } from "../../shared/join";
import { newId } from "../src/ids";
import { KEYS, QUESTION, QUESTIONS } from "./assigned";
import { Browser, sessionFor, SITE } from "./client";
import { addStudents, makeClass, startSchool, type School } from "./school";

interface Person {
  id: string;
  browser: Browser;
}

let school: School;
let org: string;
let tess: Person;
let cole: Person;
let ann: Person;
let cam: Person;
let ada: Person;
let otto: Person;

beforeAll(async () => {
  // The tests' own entry: the deployed routes, and a room that can say what it keeps.
  school = await startSchool(undefined, "server/test/entry.ts");
  org = await school.organization();
  tess = await school.teacher(org, "tess");
  cole = await school.teacher(org, "cole");
  ann = await school.teacher(org, "ann");
  cam = await school.teacher(org, "cam");
  ada = await school.teacher(org, "ada", { admin: true });
  otto = await school.teacher(await school.organization(), "otto");
}, 90_000);
afterAll(() => school?.mf.dispose());

async function student(studentId: string): Promise<Person> {
  await school.db
    .prepare("INSERT OR IGNORE INTO student_notices VALUES (?1, ?2, 0)")
    .bind(studentId, NOTICE_VERSION)
    .run();
  return { id: studentId, browser: await sessionFor(school.mf, school.db, { studentId }) };
}

/** A class of tess's with cole as co-teacher, ann as aide, and these many students (the first with a case manager). */
async function classroom(students = 2) {
  const cls = await makeClass(tess.browser, org);
  for (const [email, role] of [
    ["cole", "co-teacher"],
    ["ann", "aide"],
  ] as const) {
    const reply = await tess.browser.post(`/api/classes/${cls.id}/staff`, { email: `${email}@example.test`, role });
    expect(reply.status, reply.text).toBeLessThan(300);
  }
  const added = await addStudents(tess.browser, cls.id, ...Array.from({ length: students }, (_, i) => `Pupil ${i}`));
  const reply = await tess.browser.post(`/api/students/${added[0]!.id}/case-managers`, { email: "cam@example.test" });
  expect(reply.status, reply.text).toBeLessThan(300);
  return { id: cls.id, students: await Promise.all(added.map((s) => student(s.id))) };
}

/** Each student's work on an assignment given to the class, by student id. */
async function giveWork(classId: string, settings?: object): Promise<Map<string, string>> {
  const made = await tess.browser.post("/api/assignments", {
    organizationId: org,
    title: "Lines",
    questions: QUESTIONS,
    keys: KEYS,
    ...(settings && { settings }),
  });
  expect(made.status, made.text).toBe(201);
  const given = await tess.browser.post(`/api/assignments/${(made.json as { id: string }).id}/give`, { classId });
  expect(given.status, given.text).toBeLessThan(300);
  const { results } = await school.db
    .prepare("SELECT w.id, w.student_id FROM works w JOIN givens g ON g.id = w.given_id WHERE g.class_id = ?1")
    .bind(classId)
    .all<{ id: string; student_id: string }>();
  return new Map(results.map((w) => [w.student_id, w.id]));
}

const nap = () => new Promise((resolve) => setTimeout(resolve, 10));

/** A socket as a browser opens one, keeping every message. */
async function open(who: Person | { browser: Browser }, classId: string, headers: Record<string, string> = {}) {
  const cookie = [...who.browser.cookies].map(([name, value]) => `${name}=${value}`).join("; ");
  const response = await school.mf.dispatchFetch(`${SITE}/api/classes/${classId}/live`, {
    headers: { Upgrade: "websocket", Origin: SITE, Cookie: cookie, ...headers },
  });
  const ws = response.webSocket;
  const raw: string[] = [];
  const messages: ServerMessage[] = [];
  let closed: number | null = null;
  ws?.addEventListener("message", (event) => {
    raw.push(event.data as string);
    messages.push(parseServerMessage(event.data));
  });
  ws?.addEventListener("close", (event) => void (closed = event.code));
  ws?.accept();
  const until = async <T>(found: () => T | undefined | false): Promise<T> => {
    for (let i = 0; i < 500; i++) {
      const value = found();
      if (value) return value;
      await nap();
    }
    throw new Error(`nothing came (closed ${closed}): ${raw.slice(-5).join("\n")}`);
  };
  const socket = {
    status: response.status,
    raw,
    messages,
    closed: () => closed,
    until,
    send: (message: unknown) => ws!.send(typeof message === "string" ? message : JSON.stringify(message)),
    close: () => ws?.close(1000),
    /** Everything sent before this has arrived. */
    async settled() {
      const pongs = () => messages.filter((m) => m.type === "pong").length;
      const before = pongs();
      ws!.send('{"type":"ping"}');
      await until(() => pongs() > before);
    },
    state: <S = StudentState>() => messages.filter((m) => m.type === "state").at(-1) as unknown as S,
  };
  if (ws) await until(() => messages.length > 0);
  return socket;
}
type Socket = Awaited<ReturnType<typeof open>>;

const room = async (classId: string) => {
  const ns = await school.mf.getDurableObjectNamespace("CLASS_ROOMS");
  return ns.get(ns.idFromName(classId)) as unknown as {
    kept(): Promise<{ entries: [string, unknown][]; alarm: number | null; open: number; tables: string[] }>;
    closeExpired(now: number): Promise<void>;
  };
};

const live = (who: Person, classId: string, what: string, body: unknown) =>
  who.browser.post(`/api/classes/${classId}/live/${what}`, body);

/** The staff's view of one student, as last told. */
const seen = (socket: Socket, id: string) => {
  for (const message of [...socket.messages].reverse()) {
    if (message.type === "student" && message.id === id) return message.student;
    if (message.type === "state" && message.role === "staff") return message.students.find((s) => s.id === id) ?? null;
  }
  return null;
};

const CHOICE = {
  id: "quick-question-1",
  type: "choice",
  prompt: "Which?",
  points: null,
  choices: [
    { id: "a", text: "This" },
    { id: "b", text: "That" },
  ],
};

describe("the socket", () => {
  it("opens for the class's teacher, co-teacher, aide and students, and nobody else", async () => {
    const cls = await classroom();
    const elsewhere = await classroom(1);
    for (const who of [tess, cole, ann, cls.students[0]!]) expect((await open(who, cls.id)).status).toBe(101);
    for (const who of [cam, ada, otto, elsewhere.students[0]!]) {
      expect((await open(who, cls.id)).status).toBe(404);
    }
    expect((await open({ browser: new Browser(school.mf) }, cls.id)).status).toBe(401);
    expect((await open(tess, newId())).status).toBe(404);
  });

  it("refuses another site's page, a plain request and an ended class", async () => {
    const cls = await classroom(1);
    for (const origin of ["https://evil.test", "null", ""]) {
      expect((await open(tess, cls.id, { Origin: origin })).status, origin).toBe(403);
    }
    expect((await tess.browser.get(`/api/classes/${cls.id}/live`)).status).toBe(400);
    const ended = await tess.browser.post(`/api/classes/${cls.id}/end`, { version: 1 });
    expect(ended.status, ended.text).toBe(200);
    expect((await open(tess, cls.id)).status).toBe(404);
    expect((await open(cls.students[0]!, cls.id)).status).toBe(401);
  });

  it("takes only a ping and whether the page shows, and closes on anything else", async () => {
    const cls = await classroom(1);
    const staff = await open(tess, cls.id);
    const [pupil] = cls.students;
    const mine = await open(pupil!, cls.id);
    await staff.until(() => seen(staff, pupil!.id)?.here === true);
    mine.send({ type: "visible", here: false });
    await staff.until(() => seen(staff, pupil!.id)?.here === false);
    await mine.settled();
    for (const wrong of [
      { type: "pause", paused: true },
      { type: "visible", here: false, studentId: pupil!.id },
      { type: "visible" },
      "not json",
      `{"type":"ping","x":"${"x".repeat(200)}"}`,
    ]) {
      const socket = await open(pupil!, cls.id);
      socket.send(wrong);
      await socket.until(() => socket.closed() === 1008);
    }
    expect(mine.closed()).toBeNull();
  });

  it("keeps at most five pages of one person", async () => {
    const cls = await classroom(1);
    const sockets: Socket[] = [];
    for (let i = 0; i < 7; i++) sockets.push(await open(cls.students[0]!, cls.id));
    expect((await (await room(cls.id)).kept()).open).toBe(5);
    // The newest is still told of changes, and the oldest isn't.
    expect((await live(tess, cls.id, "pause", { paused: true, words: "" })).status).toBe(200);
    await sockets[6]!.until(() => sockets[6]!.state().paused);
    expect(sockets[0]!.state().paused).toBe(false);
  });
});

describe("changes", () => {
  it("are for staff, or for a student themself, and refused to everyone else", async () => {
    const cls = await classroom();
    const elsewhere = await classroom(1);
    const [one, two] = cls.students;
    await open(one!, cls.id);
    const staffOnly: [string, unknown][] = [
      ["pause", { paused: true, words: "" }],
      ["tools", { calculator: false, hints: false }],
      ["show", { shown: null }],
      ["question", { question: null }],
      ["clear-stuck", { studentId: one!.id }],
    ];
    for (const [what, body] of staffOnly) {
      for (const who of [cam, ada, otto, one!, elsewhere.students[0]!]) {
        expect((await live(who, cls.id, what, body)).status, what).toBe(404);
      }
      for (const who of [tess, cole, ann]) expect((await live(who, cls.id, what, body)).status, what).toBe(200);
    }
    for (const who of [tess, ann, cam, ada, otto, elsewhere.students[0]!]) {
      expect((await live(who, cls.id, "stuck", { stuck: true })).status).toBe(404);
      expect((await live(who, cls.id, "answer", { asked: 1, answer: { text: "x" } })).status).toBe(404);
    }
    // There is no way to name another student.
    expect((await live(one!, cls.id, "stuck", { stuck: true, studentId: two!.id })).status).toBe(400);
    expect((await live(one!, cls.id, "answer", { asked: 1, answer: { text: "x" }, studentId: two!.id })).status).toBe(
      400,
    );
    // Nobody connected, nothing to mark.
    expect((await live(two!, cls.id, "stuck", { stuck: true })).status).toBe(409);
    // Another site's page can't send them.
    const forged = await tess.browser.send(
      "POST",
      `/api/classes/${cls.id}/live/pause`,
      { paused: true, words: "" },
      {
        Origin: "https://evil.test",
      },
    );
    expect(forged.status).toBe(403);
  });

  it("are told to everyone as far as each may know", async () => {
    const cls = await classroom();
    const [one] = cls.students;
    const staff = await open(tess, cls.id);
    const mine = await open(one!, cls.id);
    expect(mine.state()).toEqual({
      type: "state",
      role: "student",
      paused: false,
      words: "",
      tools: { calculator: true, hints: true },
      question: null,
      shown: null,
      shownKind: null,
      stuck: false,
    });
    expect((await live(tess, cls.id, "pause", { paused: true, words: "Eyes up, please." })).status).toBe(200);
    await mine.until(() => mine.state().paused && mine.state().words === "Eyes up, please.");
    expect((await live(cole, cls.id, "tools", { calculator: false, hints: true })).status).toBe(200);
    await mine.until(() => mine.state().tools.calculator === false);
    expect((await live(ann, cls.id, "pause", { paused: false, words: "left over" })).status).toBe(200);
    await staff.until(() => !staff.state<StaffState>().paused && staff.state<StaffState>().words === "");
  });

  it("don't take access supports, keys, or anything they don't name", async () => {
    const cls = await classroom(1);
    for (const body of [
      { calculator: false, hints: false, readAloud: false },
      { calculator: false, hints: false, textSize: "small" },
      { calculator: false },
      { calculator: "no", hints: false },
    ]) {
      expect((await live(tess, cls.id, "tools", body)).status, JSON.stringify(body)).toBe(400);
    }
    for (const words of ["x".repeat(201), "a\u0000b", "a\u202Eb", "a\tb"]) {
      expect((await live(tess, cls.id, "pause", { paused: true, words })).status, words).toBe(400);
    }
    expect((await live(tess, cls.id, "pause", { paused: false, words: "two\nlines" })).status).toBe(200);
    expect((await live(tess, cls.id, "question", { question: CHOICE, keys: {} })).status).toBe(400);
    const made = { ...CHOICE, variables: [{ name: "a", min: 1, max: 2, step: 1, not: [] }] };
    expect((await live(tess, cls.id, "question", { question: made })).status).toBe(400);
    // What a question doesn't hold is dropped, a right answer included.
    expect((await live(tess, cls.id, "question", { question: { ...CHOICE, correct: ["a"] } })).status).toBe(200);
    const mine = await open(cls.students[0]!, cls.id);
    expect(mine.state().question!.question).toEqual({ ...CHOICE, several: false });
  });

  it("show only one's own board of the class's school, or work of this class", async () => {
    const cls = await classroom(1);
    const elsewhere = await classroom(1);
    const works = await giveWork(elsewhere.id);
    const board = async (who: Person, organizationId: string) => {
      const reply = await who.browser.post("/api/boards", { organizationId, name: "Mine" });
      expect(reply.status, reply.text).toBe(201);
      return (reply.json as { id: string }).id;
    };
    const tessBoard = await board(tess, org);
    const elsewhereOrg = await school.organization();
    await school.join(elsewhereOrg, tess.id);
    for (const shown of [
      { kind: "board", boardId: await board(cole, org) },
      { kind: "board", boardId: await board(tess, elsewhereOrg) },
      { kind: "board", boardId: newId() },
      { kind: "work", workId: works.get(elsewhere.students[0]!.id)! },
      { kind: "work", workId: newId() },
    ]) {
      expect((await live(tess, cls.id, "show", { shown })).status, JSON.stringify(shown)).toBe(404);
    }
    expect((await live(tess, cls.id, "show", { shown: { kind: "board", boardId: tessBoard } })).status).toBe(200);
    expect((await live(cole, cls.id, "show", { shown: { kind: "board", boardId: tessBoard } })).status).toBe(404);
  });
});

describe("what is never told and never kept", () => {
  it("tells a student nothing of anyone else, and stores no one's presence, stuck or answer", async () => {
    const cls = await classroom();
    const [one, two] = cls.students;
    const works = await giveWork(cls.id);
    const staff = await open(ann, cls.id);
    const first = await open(one!, cls.id);
    const other = await open(two!, cls.id);
    expect((await live(tess, cls.id, "question", { question: CHOICE })).status).toBe(200);
    const asked = (await first.until(() => first.state().question))!.asked;

    expect((await live(one!, cls.id, "stuck", { stuck: true })).status).toBe(200);
    expect((await live(one!, cls.id, "answer", { asked, answer: { text: "a secret guess" } })).status).toBe(200);
    expect((await live(one!, cls.id, "answer", { asked: asked - 1, answer: { text: "late" } })).status).toBe(409);
    first.send({ type: "visible", here: false });
    await staff.until(() => {
      const them = seen(staff, one!.id);
      return them && !them.here && them.stuck && JSON.stringify(them.answer) === '{"text":"a secret guess"}';
    });
    const workId = works.get(one!.id)!;
    expect((await live(tess, cls.id, "show", { shown: { kind: "work", workId } })).status).toBe(200);
    await other.until(() => other.state().shown !== null);
    await other.settled();
    const heard = other.raw.join("\n");
    for (const secret of [one!.id, workId, "a secret guess", '"stuck":true', '"here"', "students"]) {
      expect(heard, secret).not.toContain(secret);
    }
    expect(first.raw.join("\n")).not.toContain("a secret guess");
    expect(first.raw.join("\n")).not.toContain(workId);
    // A new page of the same staff member gets it all.
    const late = await open(tess, cls.id);
    expect(late.state<StaffState>().students.find((s) => s.id === one!.id)).toEqual({
      id: one!.id,
      here: false,
      stuck: true,
      answer: { text: "a secret guess" },
    });

    // The teacher clears it, and only that student is told.
    const before = other.messages.length;
    expect((await live(tess, cls.id, "clear-stuck", { studentId: one!.id })).status).toBe(200);
    await first.until(() => first.state().stuck === false && first.messages.at(-1)!.type === "state");
    await other.settled();
    expect(other.messages.slice(before).filter((m) => m.type !== "pong")).toEqual([]);

    const stored = async () => JSON.stringify((await (await room(cls.id)).kept()).entries);
    for (const secret of [one!.id, two!.id, "a secret guess", "stuck", "here"])
      expect(await stored()).not.toContain(secret);

    // Stuck goes with the student's socket.
    expect((await live(two!, cls.id, "stuck", { stuck: true })).status).toBe(200);
    other.close();
    await staff.until(() => seen(staff, two!.id) === null);

    for (const socket of [first, staff, late]) socket.close();
    await nap();
    const kept = await (await room(cls.id)).kept();
    expect(kept.entries.map(([key]) => key)).toEqual(["state"]);
    expect(kept.tables).toEqual([]);
    for (const secret of [one!.id, two!.id, "a secret guess", "stuck", "here"])
      expect(await stored()).not.toContain(secret);
    // And the answer isn't remembered either.
    const again = await open(tess, cls.id);
    expect(again.state<StaffState>().students).toEqual([]);
  });
});

describe("the hour", () => {
  it("closes every socket after an hour, by the room's clock", async () => {
    const cls = await classroom(1);
    const staff = await open(tess, cls.id);
    const mine = await open(cls.students[0]!, cls.id);
    const its = await room(cls.id);
    expect((await live(cls.students[0]!, cls.id, "stuck", { stuck: true })).status).toBe(200);
    const alarm = (await its.kept()).alarm!;
    expect(Math.abs(alarm - (Date.now() + 3_600_000))).toBeLessThan(60_000);
    await its.closeExpired(Date.now() + 59 * 60_000);
    await staff.settled();
    await mine.settled();
    expect((await its.kept()).open).toBe(2);
    await its.closeExpired(Date.now() + 61 * 60_000);
    // Closed on the room's side: nothing more reaches them. (The local runtime is slow to tell the other end.)
    expect(await its.kept()).toMatchObject({ open: 0, alarm: null });
    const heard = [staff.messages.length, mine.messages.length];
    expect((await live(tess, cls.id, "pause", { paused: true, words: "" })).status).toBe(200);
    await nap();
    expect([staff.messages.length, mine.messages.length]).toEqual(heard);
    expect((await open(tess, cls.id)).state<StaffState>().students).toEqual([]);
  });
});

describe("answers arriving", () => {
  it("tell the staff's walls, and no student", async () => {
    const cls = await classroom(2);
    const [one, two] = cls.students as [Person, Person];
    const workId = (await giveWork(cls.id)).get(one.id)!;
    expect((await one.browser.post(`/api/work/${workId}/open`)).status).toBe(200);
    const staff = await open(tess, cls.id);
    const students = [await open(one, cls.id), await open(two, cls.id)];
    const at = Date.now();
    const answers = (entries: unknown[]) => one.browser.post(`/api/work/${workId}/answers`, { entries, sentAt: at });
    const entry = {
      id: "entry-wall-001",
      questionId: QUESTION,
      answer: { text: "5" },
      check: false,
      deviceAt: at,
      n: 1,
    };
    const reply = await answers([entry]);
    expect(reply.status, reply.text).toBe(200);
    await staff.until(() => staff.messages.some((m) => m.type === "answers"));
    expect(staff.messages.filter((m) => m.type === "answers")).toEqual([{ type: "answers", workId }]);
    for (const socket of students) {
      await socket.settled();
      expect(socket.messages.map((m) => m.type)).toEqual(["state", "pong"]);
    }

    // Once it is their work that is shown, new answers are told to everyone, to read again.
    expect((await live(tess, cls.id, "show", { shown: { kind: "work", workId } })).status).toBe(200);
    expect((await answers([{ ...entry, id: "entry-wall-002", answer: { text: "6" }, n: 2 }])).status).toBe(200);
    for (const socket of students) {
      await socket.until(() => socket.messages.some((m) => m.type === "shown"));
      expect(socket.messages.filter((m) => m.type === "answers")).toEqual([]);
    }
  });
});

describe("a full class", () => {
  it("tells three staff of thirty-five students' changes, in order, and no student", async () => {
    const cls = await classroom(35);
    const works = await giveWork(cls.id);
    const staff = [];
    for (const who of [tess, cole, ann]) staff.push(await open(who, cls.id));
    const sockets = [];
    for (const who of cls.students) sockets.push(await open(who, cls.id));
    const update = () => {
      const doc = new Y.Doc();
      doc.getMap("m").set("a", 1);
      return Y.encodeStateAsUpdate(doc);
    };
    const sent: string[] = [];
    for (const [i, who] of cls.students.entries()) {
      const workId = works.get(who.id)!;
      expect((await who.browser.post(`/api/work/${workId}/open`)).status).toBe(200);
      const at = Date.now();
      const path = `/api/work/${workId}/updates?id=update-full-${String(i).padStart(3, "0")}&deviceAt=${at}&sentAt=${at}`;
      const reply = await who.browser.send("POST", path, update());
      expect(reply.status, reply.text).toBe(200);
      sent.push(workId);
    }
    for (const socket of staff) {
      const pokes = () => socket.messages.flatMap((m) => (m.type === "poke" ? [m.workId] : []));
      await socket.until(() => pokes().length === 35);
      expect(pokes()).toEqual(sent);
      expect(socket.state<StaffState>()).toBeDefined();
    }
    for (const socket of sockets) {
      await socket.settled();
      expect(socket.messages.map((m) => m.type)).toEqual(["state", "pong"]);
    }
    // The teacher's marks are not the student's work: no poke.
    const before = staff[0]!.messages.length;
    const workId = sent[0]!;
    const at = Date.now();
    const marks = await tess.browser.send(
      "POST",
      `/api/work/${workId}/updates?layer=marks&id=update-marks-001&deviceAt=${at}&sentAt=${at}`,
      update(),
    );
    expect(marks.status).toBe(200);
    await staff[0]!.settled();
    expect(staff[0]!.messages.slice(before).map((m) => m.type)).toEqual(["pong"]);
  }, 180_000);
});

describe("reading what is shown", () => {
  const read = (who: Person, classId: string, after = 0) =>
    who.browser.get(`/api/classes/${classId}/shown/updates?after=${after}`);

  /** A student's work with something written and then erased, and something that stays. */
  async function written(who: Person, workId: string) {
    expect((await who.browser.post(`/api/work/${workId}/open`)).status).toBe(200);
    const doc = new Y.Doc();
    const map = doc.getMap<string>("m");
    const send = async (id: string, update: Uint8Array) => {
      const at = Date.now();
      const reply = await who.browser.send(
        "POST",
        `/api/work/${workId}/updates?id=${id}&deviceAt=${at}&sentAt=${at}`,
        update,
      );
      expect(reply.status, reply.text).toBe(200);
    };
    map.set("name", "ERASED-NAME");
    map.set("kept", "stays-here");
    await send("update-shown-1", Y.encodeStateAsUpdate(doc));
    const before = Y.encodeStateVector(doc);
    map.delete("name");
    await send("update-shown-2", Y.encodeStateAsUpdate(doc, before));
  }

  it("works only while it is shown, for the class, naming nobody and carrying nothing erased", async () => {
    const cls = await classroom();
    const elsewhere = await classroom(1);
    const [one, two] = cls.students;
    const workId = (await giveWork(cls.id)).get(one!.id)!;
    await written(one!, workId);
    for (const who of [tess, two!]) expect((await read(who, cls.id)).status).toBe(404);

    expect((await live(tess, cls.id, "show", { shown: { kind: "work", workId } })).status).toBe(200);
    for (const who of [tess, ann, one!, two!]) {
      const reply = await read(who, cls.id);
      expect(reply.status).toBe(200);
      const { latest, updates } = decodeUpdates(reply.raw);
      const doc = new Y.Doc();
      for (const u of updates) Y.applyUpdate(doc, u.data);
      expect(doc.getMap("m").toJSON()).toEqual({ kept: "stays-here" });
      const everything = reply.text + JSON.stringify([...reply.headers]);
      for (const secret of ["ERASED-NAME", one!.id, workId, "Pupil"]) expect(everything, secret).not.toContain(secret);
      expect(decodeUpdates((await read(who, cls.id, latest)).raw).updates).toEqual([]);
    }
    for (const who of [cam, ada, otto, elsewhere.students[0]!]) expect((await read(who, cls.id)).status).toBe(404);
    expect((await two!.browser.post(`/api/classes/${cls.id}/shown/updates`)).status).toBe(404);
    // The classmate still can't reach the work itself.
    expect((await two!.browser.get(`/api/work/${workId}/updates`)).status).toBe(404);
    // Staff reading it this way is logged as opening it; a student isn't.
    const { results } = await school.db
      .prepare("SELECT actor_id FROM access_log WHERE class_id = ?1 AND action = 'open_work' AND target_id = ?2")
      .bind(cls.id, one!.id)
      .all<{ actor_id: string }>();
    expect(results.map((r) => r.actor_id).sort()).toEqual([tess.id, ann.id].sort());

    expect((await live(tess, cls.id, "show", { shown: null })).status).toBe(200);
    for (const who of [tess, two!]) expect((await read(who, cls.id)).status).toBe(404);
  });

  it("gives the shown work's answers with its questions, and nothing that judges or names it", async () => {
    const cls = await classroom();
    const elsewhere = await classroom(1);
    const [one, two] = cls.students;
    // A test: its key and verdicts are held back from its own student.
    const workId = (await giveWork(cls.id, { test: { minutes: 30 } })).get(one!.id)!;
    expect((await one!.browser.post(`/api/work/${workId}/open`)).status).toBe(200);
    const questionId = QUESTIONS[0]!.id;
    const entry = { id: "entry-shown-1", questionId, answer: { text: "5" }, check: true, deviceAt: Date.now(), n: 1 };
    const sent = await one!.browser.post(`/api/work/${workId}/answers`, { entries: [entry], sentAt: Date.now() });
    expect(sent.status, sent.text).toBe(200);
    const read = (who: Person) => who.browser.get(`/api/classes/${cls.id}/shown/answers`);

    for (const who of [tess, one!, two!]) expect((await read(who)).status).toBe(404);
    const board = await tess.browser.post("/api/boards", { organizationId: org, name: "Tess's" });
    const boardId = (board.json as { id: string }).id;
    expect((await live(tess, cls.id, "show", { shown: { kind: "board", boardId } })).status).toBe(200);
    for (const who of [tess, two!]) expect((await read(who)).status).toBe(404);

    expect((await live(tess, cls.id, "show", { shown: { kind: "work", workId } })).status).toBe(200);
    for (const who of [tess, ann, one!, two!]) {
      const reply = await read(who);
      expect(reply.status, reply.text).toBe(200);
      expect(reply.json).toEqual({
        questions: [{ id: questionId, type: "number", prompt: "What is it?", points: null }],
        answers: { [questionId]: { text: "5" } },
      });
      for (const secret of [one!.id, workId, "Pupil", "verdict", "comment", "key", "results"])
        expect(reply.text, secret).not.toContain(secret);
    }
    for (const who of [cam, ada, otto, elsewhere.students[0]!]) expect((await read(who)).status).toBe(404);

    expect((await live(tess, cls.id, "show", { shown: null })).status).toBe(200);
    for (const who of [tess, two!]) expect((await read(who)).status).toBe(404);
  });

  it("shows the teacher's own board, and stops when its owner or the student leaves the class", async () => {
    const cls = await classroom();
    const [one, two] = cls.students;
    const made = await cole.browser.post("/api/boards", { organizationId: org, name: "Cole's" });
    const boardId = (made.json as { id: string }).id;
    const doc = new Y.Doc();
    doc.getMap("m").set("a", "cole-wrote");
    const added = await cole.browser.send(
      "POST",
      `/api/boards/${boardId}/updates?id=update-cole-001`,
      Y.encodeStateAsUpdate(doc),
    );
    expect(added.status, added.text).toBe(200);
    expect((await live(cole, cls.id, "show", { shown: { kind: "board", boardId } })).status).toBe(200);
    expect((await read(two!, cls.id)).text).toContain("cole-wrote");
    expect((await tess.browser.send("DELETE", `/api/classes/${cls.id}/staff/${cole.id}`, {})).status).toBe(200);
    expect((await read(two!, cls.id)).status).toBe(404);

    const workId = (await giveWork(cls.id)).get(one!.id)!;
    await written(one!, workId);
    expect((await live(tess, cls.id, "show", { shown: { kind: "work", workId } })).status).toBe(200);
    expect((await read(two!, cls.id)).status).toBe(200);
    const other = await makeClass(tess.browser, org, "Geometry");
    await addStudents(tess.browser, other.id, { studentId: one!.id });
    expect((await tess.browser.send("DELETE", `/api/classes/${cls.id}/students/${one!.id}`, {})).status).toBe(200);
    expect((await read(two!, cls.id)).status).toBe(404);
  });
});

describe("deleting the class", () => {
  it("empties its room and closes its sockets", async () => {
    const cls = await classroom(1);
    await open(tess, cls.id);
    expect((await live(tess, cls.id, "pause", { paused: true, words: "gone with the class" })).status).toBe(200);
    expect((await tess.browser.send("DELETE", `/api/classes/${cls.id}`, {})).status).toBe(200);
    expect(await (await room(cls.id)).kept()).toMatchObject({ entries: [], alarm: null, open: 0 });
  });
});

/**
 * Does `act`, then changes the pause: the pages that lost their right hear nothing of it or of anything else, the rest
 * do, and the room holds only the rest.
 */
async function cuts(
  classId: string,
  lost: Socket[],
  keeps: Socket[],
  act: () => Promise<{ status: number; text: string }>,
) {
  const reply = await act();
  expect(reply.status, reply.text).toBeLessThan(300);
  for (const socket of keeps) await socket.settled();
  const heard = lost.map((s) => s.messages.length);
  expect((await live(tess, classId, "pause", { paused: true, words: "after" })).status).toBe(200);
  for (const socket of keeps) await socket.until(() => socket.state().words === "after");
  await nap();
  expect(lost.map((s) => s.messages.length)).toEqual(heard);
  expect((await (await room(classId)).kept()).open).toBe(keeps.length);
}

/** A second class of tess's with one of these students in it too. */
async function alsoIn(who: Person) {
  const other = await makeClass(tess.browser, org, "Geometry");
  await addStudents(tess.browser, other.id, { studentId: who.id });
  return other.id;
}

describe("a right that ends closes the pages that had it", () => {
  it("a staff member taken out of the class", async () => {
    const cls = await classroom(1);
    const [mine, hers, pupil] = [
      await open(cole, cls.id),
      await open(ann, cls.id),
      await open(cls.students[0]!, cls.id),
    ];
    await cuts(cls.id, [mine], [hers, pupil], () =>
      tess.browser.send("DELETE", `/api/classes/${cls.id}/staff/${cole.id}`, {}),
    );
  });

  it("someone removed from the organization, in every class of theirs", async () => {
    const zed = await school.teacher(org, "zed");
    const rooms = [await classroom(1), await classroom(1)];
    const theirs: Socket[] = [];
    for (const cls of rooms) {
      const added = await tess.browser.post(`/api/classes/${cls.id}/staff`, { email: zed.email, role: "aide" });
      expect(added.status, added.text).toBeLessThan(300);
      theirs.push(await open(zed, cls.id));
    }
    const kept = [await open(tess, rooms[0]!.id), await open(tess, rooms[1]!.id)];
    await cuts(rooms[0]!.id, [theirs[0]!], [kept[0]!], () =>
      ada.browser.send("DELETE", `/api/organizations/${org}/members/${zed.id}`, {}),
    );
    await cuts(rooms[1]!.id, [theirs[1]!], [kept[1]!], async () => ({ status: 200, text: "" }));
  });

  it("a student signed out by the teacher, by themself, or by another signing in on their device", async () => {
    const cls = await classroom(2);
    const [one, two] = cls.students as [Person, Person];
    const otherClass = await alsoIn(one);
    const staff = await open(tess, cls.id);
    const other = await open(two, cls.id);
    const acts: ((who: Person) => Promise<{ status: number; text: string }>)[] = [
      (who) => tess.browser.post(`/api/students/${who.id}/sign-out`),
      (who) => who.browser.post("/api/auth/sign-out"),
      (who) => who.browser.post("/api/auth/sign-out-everywhere"),
      async (who) => {
        const code = await tess.browser.post(`/api/classes/${cls.id}/students/${two.id}/code`);
        return who.browser.post("/api/join/code", { code: (code.json as { code: string }).code, shared: true });
      },
    ];
    for (const act of acts) {
      // Signed in afresh each time.
      const who = await student(one.id);
      const mine = await open(who, cls.id);
      const elsewhere = await open(who, otherClass);
      await cuts(cls.id, [mine], [staff, other], () => act(who));
      expect((await (await room(otherClass)).kept()).open).toBe(0);
      expect(elsewhere.status).toBe(101);
      expect((await live(tess, cls.id, "pause", { paused: false, words: "" })).status).toBe(200);
    }
  });

  it("a staff member who signs out", async () => {
    const cls = await classroom(1);
    for (const path of ["sign-out", "sign-out-everywhere"]) {
      const again = { id: ann.id, browser: await sessionFor(school.mf, school.db, { userId: ann.id }) };
      const theirs = await open(again, cls.id);
      const staff = await open(tess, cls.id);
      await cuts(cls.id, [theirs], [staff], () => again.browser.post(`/api/auth/${path}`));
      staff.close();
      await nap();
      expect((await live(tess, cls.id, "pause", { paused: false, words: "" })).status).toBe(200);
    }
    // Signing out everywhere ended ann's other sign-in too.
    ann = { ...ann, browser: await sessionFor(school.mf, school.db, { userId: ann.id }) };
  });

  it("a student taken out of the class, or deleted, their answer with them", async () => {
    const cls = await classroom(2);
    const [one, two] = cls.students as [Person, Person];
    const otherClass = await alsoIn(one);
    const staff = await open(tess, cls.id);
    const mine = await open(one, cls.id);
    const stays = await open(two, cls.id);
    const elsewhere = await open(one, otherClass);
    expect((await live(tess, cls.id, "question", { question: CHOICE })).status).toBe(200);
    const asked = (await mine.until(() => mine.state().question))!.asked;
    expect((await live(one, cls.id, "answer", { asked, answer: { chosen: ["a"] } })).status).toBe(200);
    await staff.until(() => seen(staff, one.id)?.answer);
    await cuts(cls.id, [mine], [staff, stays], () =>
      tess.browser.send("DELETE", `/api/classes/${cls.id}/students/${one.id}`, {}),
    );
    await staff.until(() => seen(staff, one.id) === null);
    expect((await (await room(otherClass)).kept()).open).toBe(1);
    expect(elsewhere.status).toBe(101);
    await cuts(otherClass, [elsewhere], [], () => tess.browser.send("DELETE", `/api/students/${one.id}`, {}));
  });

  it("a class that ends, by the button or by its last day", async () => {
    for (const end of [
      (id: string) => tess.browser.post(`/api/classes/${id}/end`, { version: 1 }),
      (id: string) =>
        tess.browser.send("PATCH", `/api/classes/${id}`, {
          name: "Over",
          startsOn: null,
          endsOn: "2020-01-01",
          version: 1,
        }),
    ]) {
      const cls = await classroom(1);
      const sockets = [await open(tess, cls.id), await open(cls.students[0]!, cls.id)];
      const reply = await end(cls.id);
      expect(reply.status, reply.text).toBe(200);
      const heard = sockets.map((s) => s.messages.length);
      await nap();
      expect(sockets.map((s) => s.messages.length)).toEqual(heard);
      expect((await (await room(cls.id)).kept()).open).toBe(0);
    }
  });

  it("a sign-in that runs out before the hour", async () => {
    const cls = await classroom(1);
    const [one] = cls.students as [Person];
    await school.db
      .prepare("UPDATE sessions SET expires_at = ?2 WHERE student_id = ?1")
      .bind(one.id, Date.now() + 10 * 60_000)
      .run();
    await open(one, cls.id);
    await open(tess, cls.id);
    const its = await room(cls.id);
    await its.closeExpired(Date.now() + 9 * 60_000);
    expect((await its.kept()).open).toBe(2);
    await its.closeExpired(Date.now() + 11 * 60_000);
    expect((await its.kept()).open).toBe(1);
  });
});

describe("telling the class what is shown has changed", () => {
  const shown = (socket: Socket) => socket.messages.filter((m) => m.type === "shown");
  const update = () => {
    const doc = new Y.Doc();
    doc.getMap("m").set("a", Math.random());
    return Y.encodeStateAsUpdate(doc);
  };
  let n = 0;
  const save = async (who: Person, path: string) => {
    const at = Date.now();
    const reply = await who.browser.send(
      "POST",
      `${path}?id=update-poke-${String(++n).padStart(4, "0")}&deviceAt=${at}&sentAt=${at}`,
      update(),
    );
    expect(reply.status, reply.text).toBe(200);
  };
  const rows = async (classId: string) =>
    (await school.db.prepare("SELECT board_id FROM live_shown WHERE class_id = ?1").bind(classId).all()).results;

  it("for a student's work: everyone, with a number and nothing else, and only for the work shown", async () => {
    const cls = await classroom(2);
    const [one, two] = cls.students as [Person, Person];
    const works = await giveWork(cls.id);
    for (const who of [one, two])
      expect((await who.browser.post(`/api/work/${works.get(who.id)}/open`)).status).toBe(200);
    const sockets = [await open(tess, cls.id), await open(one, cls.id), await open(two, cls.id)];
    expect((await live(tess, cls.id, "show", { shown: { kind: "work", workId: works.get(one.id) } })).status).toBe(200);
    await save(two, `/api/work/${works.get(two.id)}/updates`);
    await save(one, `/api/work/${works.get(one.id)}/updates`);
    for (const socket of sockets) {
      await socket.until(() => shown(socket).length === 1);
      await socket.settled();
      expect(Object.keys(shown(socket)[0]!)).toEqual(["type", "seq"]);
    }
    expect((await live(tess, cls.id, "show", { shown: null })).status).toBe(200);
    await save(one, `/api/work/${works.get(one.id)}/updates`);
    for (const socket of sockets) {
      await socket.settled();
      expect(shown(socket)).toHaveLength(1);
    }
  });

  it("for the teacher's own board, while it is shown", async () => {
    const cls = await classroom(1);
    const second = await classroom(1);
    const made = await tess.browser.post("/api/boards", { organizationId: org, name: "Shown" });
    const boardId = (made.json as { id: string }).id;
    const sockets = [
      await open(tess, cls.id),
      await open(cls.students[0]!, cls.id),
      await open(second.students[0]!, second.id),
    ];
    const counts = () => sockets.map((s) => shown(s).length);
    const saveBoard = async () => {
      await save(tess, `/api/boards/${boardId}/updates`);
      for (const socket of sockets) await socket.settled();
    };
    await saveBoard();
    expect(counts()).toEqual([0, 0, 0]);
    for (const id of [cls.id, second.id]) {
      expect((await live(tess, id, "show", { shown: { kind: "board", boardId } })).status).toBe(200);
    }
    await saveBoard();
    expect(counts()).toEqual([1, 1, 1]);
    // Showing something else, or nothing, takes the class off the list.
    expect((await live(tess, second.id, "show", { shown: null })).status).toBe(200);
    expect(await rows(second.id)).toEqual([]);
    await saveBoard();
    expect(counts()).toEqual([2, 2, 1]);
    expect((await tess.browser.send("DELETE", `/api/classes/${cls.id}`, {})).status).toBe(200);
    expect(await rows(cls.id)).toEqual([]);
  });
});
