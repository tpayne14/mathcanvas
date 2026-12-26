// The live sockets (step L1a): who may open one, what arrives on it, and when it closes. On the deployed bundle.
import * as Y from "yjs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NOTICE_VERSION } from "../../shared/join";
import { PING, PONG, parsePoke } from "../../shared/pokes";
import type { AssignmentBody } from "../../shared/work";
import { SITE, sessionFor, type Browser } from "./client";
import { addStudents, makeClass, startSchool, type School } from "./school";

let school: School;
let org: string;
let tess: { id: string; browser: Browser };
let ada: typeof tess;
/** A teacher of another school. */
let olga: typeof tess;
let sam: { id: string; browser: Browser };
let lee: typeof sam;
let klass: string;

const ok = <T>(reply: { status: number; text: string; json: unknown }): T => {
  if (reply.status >= 300) throw new Error(`${reply.status} ${reply.text}`);
  return reply.json as T;
};

async function student(id: string) {
  const browser = await sessionFor(school.mf, school.db, { studentId: id });
  ok(await browser.post("/api/student/notice", { version: NOTICE_VERSION }));
  return { id, browser };
}

beforeAll(async () => {
  school = await startSchool();
  org = await school.organization();
  tess = await school.teacher(org, "tess");
  ada = await school.teacher(org, "ada");
  olga = await school.teacher(await school.organization(), "olga");
  klass = (await makeClass(tess.browser, org)).id;
  const [a, b] = await addStudents(tess.browser, klass, "Sam S.", "Lee M.");
  sam = await student(a!.id);
  lee = await student(b!.id);
});
afterAll(() => school?.mf.dispose());

const update = (text: string) => {
  const doc = new Y.Doc();
  doc.getMap("m").set(text, text);
  return Y.encodeStateAsUpdate(doc);
};

let count = 0;
const nextId = () => `change-${String(++count).padStart(10, "0")}`;

async function makeBoard(who = tess, organizationId = org) {
  return ok<{ id: string }>(await who.browser.post("/api/boards", { organizationId, name: "Live" })).id;
}

/** An assignment with a board, given to Sam and Lee; their pieces of work, opened. */
async function givenWork(settings: object = {}) {
  const made = ok<AssignmentBody>(
    await tess.browser.post("/api/assignments", {
      organizationId: org,
      title: "Sums",
      settings,
      questions: [{ id: "question-one", type: "open", prompt: "Why?", points: 1 }],
      keys: {},
    }),
  );
  ok(await tess.browser.send("POST", `/api/boards/${made.boardId}/updates?id=${nextId()}`, update("start")));
  const given = ok<{ id: string }>(await tess.browser.post(`/api/assignments/${made.id}/give`, { classId: klass }));
  const grid = ok<{ students: { workId: string; studentId: string }[] }>(
    await tess.browser.get(`/api/given/${given.id}`),
  );
  const workOf = (who: { id: string }) => grid.students.find((s) => s.studentId === who.id)!.workId;
  const work = { samWork: workOf(sam), leeWork: workOf(lee) };
  ok(await sam.browser.post(`/api/work/${work.samWork}/open`));
  return work;
}

const write = (who: { browser: Browser }, work: string, layer?: "marks" | "help") =>
  who.browser.send(
    "POST",
    `/api/work/${work}/updates?id=${nextId()}&deviceAt=${Date.now()}&sentAt=${Date.now()}${layer ? `&layer=${layer}` : ""}`,
    update(`c${count}`),
  );

/** Asks for a socket as a browser would. `origin: null` sends none. */
async function ask(
  who: Browser | null,
  path: string,
  { origin = SITE, upgrade = true }: { origin?: string | null; upgrade?: boolean } = {},
) {
  const cookie = [...(who?.cookies ?? [])].map(([name, value]) => `${name}=${value}`).join("; ");
  return school.mf.dispatchFetch(`${SITE}${path}`, {
    headers: {
      "CF-Connecting-IP": "203.0.113.9",
      ...(cookie && { Cookie: cookie }),
      ...(origin !== null && { Origin: origin }),
      ...(upgrade && { Upgrade: "websocket" }),
    },
  });
}

async function connect(who: Browser, path: string) {
  const response = await ask(who, path);
  expect(response.status).toBe(101);
  const socket = response.webSocket!;
  const messages: string[] = [];
  let closed: number | null = null;
  socket.addEventListener("message", (e) => void messages.push(String(e.data)));
  socket.addEventListener("close", (e) => void (closed = e.code));
  socket.accept();
  return {
    socket,
    messages,
    pokes: () => messages.map(parsePoke).filter((seq) => seq !== null),
    closed: () => closed,
  };
}

const until = async (what: () => boolean, ms = 4000) => {
  for (const end = Date.now() + ms; Date.now() < end && !what();) await new Promise((done) => setTimeout(done, 20));
  expect(what()).toBe(true);
};
/** Long enough for a message that was going to arrive. */
const quiet = () => new Promise((done) => setTimeout(done, 300));

const refused = async (response: Awaited<ReturnType<typeof ask>>) => {
  expect(response.webSocket).toBeNull();
  return response.status;
};

describe("opening a board's socket", () => {
  it("is for whoever may read the board, from the site itself, as an upgrade", async () => {
    const board = await makeBoard();
    const at = `/api/boards/${board}/live`;
    expect(await refused(await ask(null, at))).toBe(401);
    expect(await refused(await ask(tess.browser, at, { origin: null }))).toBe(404);
    expect(await refused(await ask(tess.browser, at, { origin: "https://elsewhere.test" }))).toBe(404);
    expect(await refused(await ask(tess.browser, at, { upgrade: false }))).toBe(404);
    // Another teacher of the school, a teacher of another school, a student.
    expect(await refused(await ask(ada.browser, at))).toBe(404);
    expect(await refused(await ask(olga.browser, at))).toBe(404);
    expect(await refused(await ask(sam.browser, at))).toBe(404);
    expect(await refused(await ask(tess.browser, "/api/boards/nothing/live"))).toBe(404);
    expect(await refused(await ask(tess.browser, `${at}?as=${ada.id}`))).toBe(401);
    (await connect(tess.browser, `${at}?as=${tess.id}`)).socket.close();
  });
});

describe("opening a work's socket", () => {
  it("is for the student and the class's staff, and no one else's work", async () => {
    const { samWork, leeWork } = await givenWork();
    const at = `/api/work/${samWork}/live`;
    expect(await refused(await ask(null, at))).toBe(401);
    expect(await refused(await ask(sam.browser, at, { origin: null }))).toBe(404);
    expect(await refused(await ask(sam.browser, at, { origin: "https://elsewhere.test" }))).toBe(404);
    expect(await refused(await ask(sam.browser, at, { upgrade: false }))).toBe(404);
    expect(await refused(await ask(lee.browser, at))).toBe(404);
    expect(await refused(await ask(olga.browser, at))).toBe(404);
    expect(await refused(await ask(ada.browser, at))).toBe(404);
    // Not opened yet: nothing inside for the student.
    expect(await refused(await ask(lee.browser, `/api/work/${leeWork}/live`))).toBe(404);
    expect(await refused(await ask(sam.browser, `${at}?layer=other`))).toBe(400);
    (await connect(sam.browser, `${at}?as=${sam.id}&layer=work`)).socket.close();
    (await connect(tess.browser, `${at}?layer=marks`)).socket.close();
  });

  it("keeps a student from the marks until they may see them", async () => {
    const { samWork } = await givenWork({ check: "later" });
    const marks = `/api/work/${samWork}/live?layer=marks`;
    expect(await refused(await ask(sam.browser, marks))).toBe(404);
    // Sent back to fix, the marks are theirs to see.
    ok(
      await sam.browser.post(`/api/work/${samWork}/hand-in`, {
        id: "handin-0000001",
        round: 1,
        deviceAt: Date.now(),
        sentAt: Date.now(),
        answers: [],
      }),
    );
    ok(await tess.browser.post(`/api/work/${samWork}/return`));
    (await connect(sam.browser, marks)).socket.close();
  });
});

describe("what a socket carries", () => {
  it("is the latest number after another device's change, and nothing else", async () => {
    const board = await makeBoard();
    const { socket, messages, pokes } = await connect(tess.browser, `/api/boards/${board}/live`);
    const other = await sessionFor(school.mf, school.db, { userId: tess.id });
    const { seq } = ok<{ seq: number }>(
      await other.send("POST", `/api/boards/${board}/updates?id=${nextId()}`, update("x")),
    );
    await until(() => pokes().includes(seq));
    expect(messages).toEqual([`{"seq":${seq}}`]);
    socket.send(PING);
    await until(() => messages.includes(PONG));
    socket.close();
  });

  it("pokes a work's layer and not the other's", async () => {
    const { samWork } = await givenWork();
    const work = await connect(sam.browser, `/api/work/${samWork}/live`);
    const marks = await connect(sam.browser, `/api/work/${samWork}/live?layer=marks`);
    const teacher = await connect(tess.browser, `/api/work/${samWork}/live`);
    ok(await write(sam, samWork));
    await until(() => teacher.pokes().length > 0 && work.pokes().length > 0);
    await quiet();
    expect(marks.messages).toEqual([]);
    const before = work.messages.length;
    ok(await write(tess, samWork, "marks"));
    await until(() => marks.pokes().length > 0);
    await quiet();
    expect(work.messages.length).toBe(before);
    for (const s of [work, marks, teacher]) s.socket.close();
  });

  it("pokes a student of new help at once, on the help layer's sockets only, with the marks still held", async () => {
    const { samWork } = await givenWork({ check: "later" });
    const work = await connect(sam.browser, `/api/work/${samWork}/live`);
    const help = await connect(sam.browser, `/api/work/${samWork}/live?layer=help`);
    const staffMarks = await connect(tess.browser, `/api/work/${samWork}/live?layer=marks`);
    ok(await write(tess, samWork, "help"));
    await until(() => help.pokes().length > 0);
    await quiet();
    expect([work.messages, staffMarks.messages]).toEqual([[], []]);
    expect(await refused(await ask(lee.browser, `/api/work/${samWork}/live?layer=help`))).toBe(404);
    for (const s of [work, help, staffMarks]) s.socket.close();
  });

  it("closes on anything but a ping", async () => {
    const board = await makeBoard();
    for (const bad of ['{"type":"pong"}', '{"seq":4}', "hello", '{"type":"ping","more":1}']) {
      const { socket, closed } = await connect(tess.browser, `/api/boards/${board}/live`);
      socket.send(bad);
      await until(() => closed() !== null);
      expect(closed()).toBe(1008);
    }
  });
});

describe("the server closing a socket", () => {
  // workerd sends the close at once, but the test's client waits 30 seconds for the connection to drop.
  const CLOSING = 45_000;

  it("does so after an hour, and when the board is deleted", async () => {
    const old = await makeBoard();
    const deleted = await makeBoard();
    const hour = await connect(tess.browser, `/api/boards/${old}/live`);
    const gone = await connect(tess.browser, `/api/boards/${deleted}/live`);
    const rooms = (await school.mf.getDurableObjectNamespace("ROOMS")) as unknown as {
      idFromName(name: string): unknown;
      get(id: unknown): { closeOld(now: number): Promise<number | null> };
    };
    const room = rooms.get(rooms.idFromName(old));
    // The alarm's own look, with a clock of the test's.
    expect(await room.closeOld(Date.now() + 3_500_000)).not.toBeNull();
    await quiet();
    expect(hour.closed()).toBeNull();
    expect(await room.closeOld(Date.now() + 3_600_001)).toBeNull();
    // Told nothing more, however long the connection takes to drop.
    ok(await tess.browser.send("POST", `/api/boards/${old}/updates?id=${nextId()}`, update("late")));
    ok(await tess.browser.send("DELETE", `/api/boards/${deleted}`));
    await until(() => hour.closed() !== null && gone.closed() !== null, CLOSING);
    expect([hour.closed(), gone.closed()]).toEqual([1000, 1000]);
    expect(hour.messages).toEqual([]);
  });
});

describe("the logs", () => {
  it("writes nothing about a socket to the logs", async () => {
    const board = await makeBoard();
    school.logs.length = 0;
    const { socket } = await connect(tess.browser, `/api/boards/${board}/live?as=${tess.id}`);
    socket.send("nonsense");
    await quiet();
    const printed = school.logs.join("\n");
    expect(printed).not.toContain(board);
    expect(printed).not.toContain(tess.id);
    expect(printed).not.toContain("nonsense");
  });
});
