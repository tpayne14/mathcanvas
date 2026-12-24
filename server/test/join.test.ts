// Students joining (docs/phase3-plan.md, step B4), on the deployed bundle in workerd.
import { createHash } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { parseErrorBody } from "../../shared/api";
import { CODE_ALPHABET, NOTICE_VERSION } from "../../shared/join";
import { endOfDay } from "../src/access/dates";
import { deleteExpired } from "../src/cleanup";
import { newId, randomCode } from "../src/ids";
import { Browser, untilLimited, type Reply } from "./client";
import { addStudents, makeClass, startSchool, type Made, type School } from "./school";

const HOUR = 3_600_000;
const SESSION = "__Host-mathcanvas-session";
const WAITING = "__Host-mathcanvas-waiting";

let school: School;
let org: string;
let tess: Awaited<ReturnType<School["teacher"]>>;
let ada: typeof tess;
let made: Made;
let sam: { id: string };
let addresses = 0;

beforeAll(async () => {
  school = await startSchool();
});
afterAll(() => school?.mf.dispose());

beforeEach(async () => {
  await school.reset();
  org = await school.organization();
  [tess, ada] = [await school.teacher(org, "tess"), await school.teacher(org, "ada")];
  made = await makeClass(tess.browser, org, "Unmistakable Algebra");
  sam = (await addStudents(tess.browser, made.id, "Zebedee Q."))[0]!;
  await tess.browser.post(`/api/classes/${made.id}/staff`, { email: ada.email, role: "aide" });
});

/** A browser that isn't signed in, at an address of its own. */
const device = () => new Browser(school.mf, `198.51.100.${++addresses % 250}.${addresses}`);
const code = (reply: Reply) => [reply.status, parseErrorBody(reply.json).error.code];
const NOT_FOUND = [404, "not_found"];
const run = (sql: string, ...values: unknown[]) =>
  school.db
    .prepare(sql)
    .bind(...values)
    .run();
const value = <T>(sql: string, ...values: unknown[]) =>
  school.db
    .prepare(sql)
    .bind(...values)
    .first<T>(Object.keys({ n: 0 })[0]!);
const everything = async () => {
  const tables = ["join_cards", "personal_codes", "join_requests", "sessions", "student_joins", "students"];
  return JSON.stringify(
    (await school.db.batch(tables.map((t) => school.db.prepare(`SELECT * FROM ${t}`)))).map((r) => r.results),
  );
};

async function card(kind: "own" | "shared", studentId = sam.id, classId = made.id) {
  const reply = await tess.browser.post(`/api/classes/${classId}/students/${studentId}/card`, { kind });
  if (reply.status !== 201) throw new Error(`no card: ${reply.text}`);
  return (reply.json as { secret: string }).secret;
}

async function personalCode(studentId = sam.id) {
  const reply = await tess.browser.post(`/api/classes/${made.id}/students/${studentId}/code`);
  return (reply.json as { code: string }).code;
}

async function classCode(classId = made.id, who = tess.browser) {
  const reply = await who.post(`/api/classes/${classId}/code`);
  if (reply.status !== 201) throw new Error(`no class code: ${reply.text}`);
  return (reply.json as { code: string; closesAt: number }).code;
}

async function waiting(classId = made.id, who = tess.browser) {
  return ((await who.get(`/api/classes/${classId}/waiting`)).json as { waiting: { id: string; name: string }[] })
    .waiting;
}

const answer = (requestId: string, body: { admit: boolean; studentId?: string }, classId = made.id) =>
  tess.browser.post(`/api/classes/${classId}/waiting/${requestId}`, body);

const me = (who: Browser) => who.get("/api/student/me");
const confirm = (who: Browser) => who.post("/api/student/notice", { version: NOTICE_VERSION });
const studentName = async (who: Browser) => ((await me(who)).json as { student?: { name: string } }).student?.name;

describe("QR cards", () => {
  it("signs a student in once with their own card, until the class ends", async () => {
    await run("UPDATE classes SET ends_on = '2090-06-10'");
    await run("UPDATE classes SET delete_on = '2090-08-31'");
    const secret = await card("own");
    expect(secret).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await everything()).not.toContain(secret);
    expect(await value("SELECT secret_hash AS n FROM join_cards")).toBe(
      createHash("sha256").update(secret).digest("hex"),
    );
    const phone = device();
    const reply = await phone.post("/api/join/card", { secret, shared: false });
    expect(reply.status).toBe(200);
    expect(reply.headers.get("Set-Cookie")).toMatch(/SameSite=Strict; Max-Age=\d+$/);
    expect(await studentName(phone)).toBe("Zebedee Q.");
    expect(await value("SELECT expires_at AS n FROM sessions WHERE kind = 'student'")).toBe(endOfDay("2090-06-10"));
    expect(code(await device().post("/api/join/card", { secret }))).toEqual(NOT_FOUND);
  });

  it("gives a shared device 8 hours for an own card, unless it is said to be one's own", async () => {
    await run("UPDATE classes SET ends_on = '2090-06-10'");
    const lasts = () =>
      value("SELECT expires_at - created_at AS n FROM sessions WHERE kind = 'student' ORDER BY created_at DESC");
    for (const body of [{}, { shared: true }]) {
      const phone = device();
      const reply = await phone.post("/api/join/card", { secret: await card("own"), ...body });
      expect(reply.headers.get("Set-Cookie")).toMatch(/SameSite=Strict$/);
      expect((await me(phone)).json).toMatchObject({ sharedDevice: true });
      expect(await lasts()).toBe(8 * HOUR);
      await run("DELETE FROM sessions WHERE kind = 'student'");
    }
  });

  it("never lengthens a shared card's sign-in, whatever the device says it is", async () => {
    await run("UPDATE classes SET ends_on = '2090-06-10'");
    const phone = device();
    const reply = await phone.post("/api/join/card", { secret: await card("shared"), shared: false });
    expect(reply.headers.get("Set-Cookie")).toMatch(/SameSite=Strict$/);
    expect((await me(phone)).json).toMatchObject({ sharedDevice: true });
    expect(await value("SELECT expires_at - created_at AS n FROM sessions WHERE kind = 'student'")).toBe(8 * HOUR);
    // Nor for a marker put before the secret: that isn't part of it.
    expect(code(await device().post("/api/join/card", { secret: `o.${await card("shared")}` }))).toEqual(NOT_FOUND);
  });

  it("lets only one of two arriving together use an own card", async () => {
    for (let round = 0; round < 5; round++) {
      const secret = await card("own");
      const replies = await Promise.all([1, 2, 3, 4].map(() => device().post("/api/join/card", { secret })));
      expect(replies.map((r) => r.status).sort()).toEqual([200, 404, 404, 404]);
    }
  });

  it("uses a shared card again and again, for 8 hours each time and with no lasting cookie", async () => {
    const secret = await card("shared");
    const laptop = device();
    for (let i = 0; i < 2; i++) {
      const reply = await laptop.post("/api/join/card", { secret });
      expect(reply.headers.get("Set-Cookie")).toMatch(/SameSite=Strict$/);
    }
    // The second sign-in on the same browser ends the first.
    expect(
      (await school.db.prepare("SELECT expires_at - created_at AS lasts FROM sessions WHERE kind = 'student'").all())
        .results,
    ).toEqual([{ lasts: 8 * HOUR }]);
  });

  it("answers a wrong, used, replaced, cancelled and too-late card the same way", async () => {
    const used = await card("own");
    await device().post("/api/join/card", { secret: used });
    const replaced = await card("shared");
    const cancelled = await card("shared");
    await tess.browser.send("DELETE", `/api/classes/${made.id}/students/${sam.id}/card/shared`);
    const answers = [];
    for (const secret of ["x".repeat(43), "", used, replaced, cancelled]) {
      answers.push(await device().post("/api/join/card", { secret }));
    }
    const late = await card("shared");
    await run("UPDATE classes SET ends_on = '2000-01-01'");
    answers.push(await device().post("/api/join/card", { secret: late }));
    for (const reply of answers) expect([reply.status, reply.text]).toEqual([404, '{"error":{"code":"not_found"}}']);
    expect(await value("SELECT COUNT(*) AS n FROM sessions WHERE kind = 'student'")).toBe(1);
  });

  it("makes cards for a whole class in one request", async () => {
    await addStudents(tess.browser, made.id, "Lee M.", "Kit R.");
    const reply = await tess.browser.post(`/api/classes/${made.id}/cards`, { kind: "shared" });
    const { cards } = reply.json as { cards: { name: string; secret: string }[] };
    expect(cards.map((c) => c.name)).toEqual(["Kit R.", "Lee M.", "Zebedee Q."]);
    const phone = device();
    await phone.post("/api/join/card", { secret: cards[0]!.secret });
    expect(await studentName(phone)).toBe("Kit R.");
  });
});

describe("personal codes", () => {
  it("signs in with the code however it is typed, again until it is replaced", async () => {
    const first = await personalCode();
    expect(first).toHaveLength(8);
    expect([...first].every((c) => CODE_ALPHABET.includes(c))).toBe(true);
    expect(await everything()).not.toContain(first);
    const typed = ` ${first.slice(0, 4).toLowerCase()} ${first.slice(4)} `;
    for (let i = 0; i < 2; i++) expect((await device().post("/api/join/code", { code: typed })).status).toBe(200);
    // Unsaid, the device is shared.
    expect(await value("SELECT COUNT(*) AS n FROM sessions WHERE kind = 'student' AND shared_device = 1")).toBe(2);
    expect((await device().post("/api/join/code", { code: first, shared: false })).status).toBe(200);
    expect(await value("SELECT COUNT(*) AS n FROM sessions WHERE kind = 'student' AND shared_device = 0")).toBe(1);

    const second = await personalCode();
    for (const wrong of [first, "22222222", "2", "OOOOOOOO"]) {
      expect(code(await device().post("/api/join/code", { code: wrong })), wrong).toEqual(NOT_FOUND);
    }
    await tess.browser.send("DELETE", `/api/classes/${made.id}/students/${sam.id}/code`);
    expect(code(await device().post("/api/join/code", { code: second }))).toEqual(NOT_FOUND);
  });

  it("draws every symbol", () => {
    const drawn = new Set(Array.from({ length: 200 }, () => randomCode(CODE_ALPHABET, 8)).join(""));
    expect([...drawn].sort().join("")).toBe(CODE_ALPHABET);
    expect(CODE_ALPHABET).toHaveLength(31);
    expect(CODE_ALPHABET).not.toMatch(/[01OIL]/);
  });
});

describe("class codes", () => {
  it("only asks to join: nothing is known or signed in until a teacher says yes", async () => {
    const open = await classCode();
    expect(open).toHaveLength(6);
    expect((await tess.browser.get(`/api/classes/${made.id}/code`)).json).toMatchObject({ open: { code: open } });
    const phone = device();
    const asked = await phone.post("/api/join/class", { code: open.toLowerCase(), name: "  New   Kid " });
    expect([asked.status, asked.text]).toEqual([201, '{"status":"waiting"}']);
    expect(asked.headers.get("Set-Cookie")).toMatch(
      /^__Host-mathcanvas-waiting=[A-Za-z0-9_-]{43}; Path=\/; Secure; HttpOnly; SameSite=Strict; Max-Age=1800$/,
    );
    expect(phone.signedIn).toBe(false);
    expect((await phone.post("/api/join/waiting")).text).toBe('{"status":"waiting"}');
    expect(phone.signedIn).toBe(false);
    expect(await value("SELECT COUNT(*) AS n FROM students")).toBe(1);

    const [request] = await waiting();
    expect(request).toMatchObject({ name: "New Kid", studentId: null });
    expect((await answer(request!.id, { admit: true })).status).toBe(200);
    expect(code(await answer(request!.id, { admit: true }))).toEqual(NOT_FOUND);
    const yes = await phone.post("/api/join/waiting");
    expect(yes.text).toBe('{"status":"admitted"}');
    expect(phone.cookies.has(WAITING)).toBe(false);
    expect(await studentName(phone)).toBe("New Kid");
    expect(await value("SELECT COUNT(*) AS n FROM students")).toBe(2);
  });

  it("can let someone in as a student already in the class, or say no", async () => {
    const open = await classCode();
    const [back, stranger] = [device(), device()];
    await back.post("/api/join/class", { code: open, name: "Zeb" });
    await stranger.post("/api/join/class", { code: open, name: "Who" });
    const [zeb, who] = await waiting();
    const elsewhere = await makeClass(tess.browser, org, "Other");
    const [lee] = await addStudents(tess.browser, elsewhere.id, "Lee M.");
    expect(code(await answer(zeb!.id, { admit: true, studentId: lee!.id }))).toEqual(NOT_FOUND);
    await answer(zeb!.id, { admit: true, studentId: sam.id });
    await answer(who!.id, { admit: false });
    await back.post("/api/join/waiting");
    expect(await studentName(back)).toBe("Zebedee Q.");
    expect((await stranger.post("/api/join/waiting")).text).toBe('{"status":"refused"}');
    expect(code(await stranger.post("/api/join/waiting"))).toEqual(NOT_FOUND);
    expect(stranger.signedIn).toBe(false);
    expect(await value("SELECT COUNT(*) AS n FROM students")).toBe(2);
  });

  it("gives the answer only to the browser that asked", async () => {
    const open = await classCode();
    const [first, second] = [device(), device()];
    await first.post("/api/join/class", { code: open, name: "First" });
    await second.post("/api/join/class", { code: open, name: "Second" });
    const request = (await waiting()).find((r) => r.name === "First")!;
    await answer(request.id, { admit: true });
    expect((await second.post("/api/join/waiting")).text).toBe('{"status":"waiting"}');
    for (const cookie of ["", "A".repeat(43)]) {
      const other = device();
      if (cookie) other.cookies.set(WAITING, cookie);
      expect(code(await other.post("/api/join/waiting"))).toEqual(NOT_FOUND);
      expect(other.signedIn).toBe(false);
    }
    await first.post("/api/join/waiting");
    expect(await studentName(first)).toBe("First");
  });

  it("closes after 8 hours or when a teacher says, and a request lasts 30 minutes", async () => {
    const open = await classCode();
    const closes = (await value<number>("SELECT closes_at AS n FROM class_codes"))!;
    expect(Math.round((closes - Date.now()) / HOUR)).toBe(8);
    const phone = device();
    await phone.post("/api/join/class", { code: open, name: "Slow" });
    const [request] = await waiting();
    await run("UPDATE join_requests SET expires_at = ?1", Date.now() - 1);
    expect(await waiting()).toEqual([]);
    expect(code(await answer(request!.id, { admit: true }))).toEqual(NOT_FOUND);
    expect(code(await phone.post("/api/join/waiting"))).toEqual(NOT_FOUND);

    const ask = () => device().post("/api/join/class", { code: open, name: "Late" });
    await tess.browser.send("DELETE", `/api/classes/${made.id}/code`);
    expect(code(await ask())).toEqual(NOT_FOUND);
    const again = await classCode();
    await run("UPDATE class_codes SET closes_at = ?1", Date.now() - 1);
    expect(code(await device().post("/api/join/class", { code: again, name: "Late" }))).toEqual(NOT_FOUND);
    // The names of people never let in are cleared away.
    await deleteExpired(school.db, Date.now());
    expect(await value("SELECT COUNT(*) AS n FROM join_requests")).toBe(0);
    expect(await value("SELECT COUNT(*) AS n FROM class_codes")).toBe(0);
  });

  it("holds at most 100 waiting, and limits asking for one class", async () => {
    const open = await classCode();
    for (let i = 0; i < 100; i++) {
      await run(
        `INSERT INTO join_requests (id, token_hash, class_id, organization_id, name, shared_device, created_at,
           expires_at) VALUES (?1, ?2, ?3, ?4, 'Waiting', 1, 0, ?5)`,
        newId(),
        createHash("sha256").update(String(i)).digest("hex"),
        made.id,
        org,
        Date.now() + HOUR,
      );
    }
    expect(code(await device().post("/api/join/class", { code: open, name: "One more" }))).toEqual([409, "limit"]);
    const again = await untilLimited(60, () => device().post("/api/join/class", { code: open, name: "Again" }));
    expect(code(again.last)).toEqual([429, "rate_limited"]);
  });

  it("lets a signed-in student join another class as themselves, in their own school only", async () => {
    const other = await school.teacher(org, "cole");
    const second = await makeClass(other.browser, org, "Geometry");
    const phone = device();
    await phone.post("/api/join/card", { secret: await card("own") });
    const open = await classCode(second.id, other.browser);
    expect(code(await phone.post("/api/join/class", { code: open }))).toEqual([409, "notice_needed"]);
    await confirm(phone);
    expect((await phone.post("/api/join/class", { code: open, name: "Another name" })).status).toBe(201);
    const [request] = await waiting(second.id, other.browser);
    expect(request).toMatchObject({ name: "Zebedee Q.", studentId: sam.id });
    const wrong = await other.browser.post(`/api/classes/${second.id}/waiting/${request!.id}`, {
      admit: true,
      studentId: "someone_else",
    });
    expect(code(wrong)).toEqual([400, "bad_request"]);
    await other.browser.post(`/api/classes/${second.id}/waiting/${request!.id}`, { admit: true });
    expect((await phone.post("/api/join/waiting")).text).toBe('{"status":"admitted"}');
    expect(await value("SELECT COUNT(*) AS n FROM students")).toBe(1);
    expect(await value("SELECT COUNT(*) AS n FROM enrollments WHERE removed_at IS NULL")).toBe(2);

    // Another school's code is as wrong as any.
    const elsewhere = await school.organization();
    const olive = await school.teacher(elsewhere, "olive");
    const theirs = await makeClass(olive.browser, elsewhere);
    const foreign = await classCode(theirs.id, olive.browser);
    expect(code(await phone.post("/api/join/class", { code: foreign }))).toEqual(NOT_FOUND);
    expect(await value("SELECT COUNT(*) AS n FROM join_requests")).toBe(0);
  });

  it("gives the next person on a shared device nothing of the last one's", async () => {
    const second = await makeClass(tess.browser, org, "Second");
    const laptop = device();
    await laptop.post("/api/join/card", { secret: await card("shared") });
    await confirm(laptop);
    await laptop.post("/api/join/class", { code: await classCode(second.id) });
    const [request] = await waiting(second.id);
    await answer(request!.id, { admit: true }, second.id);
    await laptop.post("/api/auth/sign-out");
    expect(code(await laptop.post("/api/join/waiting"))).toEqual(NOT_FOUND);
    expect(laptop.signedIn).toBe(false);
  });
});

describe("who may, and for how long", () => {
  it("is for the teacher and co-teacher of an open class", async () => {
    const paths: [string, string, unknown][] = [
      ["POST", `/api/classes/${made.id}/students/${sam.id}/card`, { kind: "own" }],
      ["POST", `/api/classes/${made.id}/cards`, { kind: "own" }],
      ["POST", `/api/classes/${made.id}/students/${sam.id}/code`, {}],
      ["POST", `/api/classes/${made.id}/code`, {}],
      ["GET", `/api/classes/${made.id}/waiting`, undefined],
      ["GET", `/api/classes/${made.id}/joins`, undefined],
    ];
    for (const [method, path, body] of paths) {
      expect(code(await ada.browser.send(method, path, body)), path).toEqual(NOT_FOUND);
    }
    await tess.browser.post(`/api/classes/${made.id}/end`, { version: 1 });
    for (const [method, path, body] of paths) {
      expect(code(await tess.browser.send(method, path, body)), path).toEqual(NOT_FOUND);
    }
  });

  it("keeps a student to the latest end among their open classes, and out when none is left", async () => {
    const second = await makeClass(tess.browser, org, "Second");
    await addStudents(tess.browser, second.id, { studentId: sam.id });
    await run("UPDATE classes SET ends_on = '2090-03-01' WHERE id = ?1", made.id);
    await run("UPDATE classes SET ends_on = '2090-05-01' WHERE id = ?1", second.id);
    await run("UPDATE classes SET delete_on = '2090-08-31'");
    const phone = device();
    await phone.post("/api/join/card", { secret: await card("own"), shared: false });
    expect(await value("SELECT expires_at AS n FROM sessions WHERE kind = 'student'")).toBe(endOfDay("2090-05-01"));
    await confirm(phone);
    await run("UPDATE classes SET status = 'ended' WHERE id = ?1", second.id);
    expect((await me(phone)).status).toBe(200);
    await run("UPDATE classes SET status = 'ended' WHERE id = ?1", made.id);
    expect(code(await me(phone))).toEqual([401, "signed_out"]);
    expect(code(await confirm(phone))).toEqual([401, "signed_out"]);
    expect(code(await device().post("/api/join/code", { code: "22222222" }))).toEqual(NOT_FOUND);
  });

  it("lets a teacher sign a student out everywhere", async () => {
    const secret = await card("shared");
    const [one, two] = [device(), device()];
    for (const who of [one, two]) await who.post("/api/join/card", { secret });
    expect((await tess.browser.post(`/api/students/${sam.id}/sign-out`)).status).toBe(200);
    for (const who of [one, two]) expect(code(await me(who))).toEqual([401, "signed_out"]);
  });

  it("shows when each student last joined and how, and nothing about the device", async () => {
    await addStudents(tess.browser, made.id, "Lee M.");
    const joins = async () =>
      ((await tess.browser.get(`/api/classes/${made.id}/joins`)).json as { joins: unknown[] }).joins;
    await device().post("/api/join/code", { code: await personalCode() });
    await device().post("/api/join/card", { secret: await card("shared") });
    const list = await joins();
    expect(list).toEqual([
      { studentId: expect.any(String), name: "Lee M.", joinedAt: null, way: null },
      { studentId: sam.id, name: "Zebedee Q.", joinedAt: expect.any(Number), way: "shared-card" },
    ]);
  });
});

describe("the notice of what teachers can see", () => {
  it("is told once, and nothing else of the student's works until it is confirmed", async () => {
    const phone = device();
    await phone.post("/api/join/card", { secret: await card("own") });
    expect((await me(phone)).json).toMatchObject({ notice: { needed: true, version: NOTICE_VERSION } });
    expect(code(await phone.post("/api/join/class", { code: "222222" }))).toEqual([409, "notice_needed"]);
    expect(code(await phone.post("/api/student/notice", { version: "older words" }))).toEqual([409, "conflict"]);
    expect((await confirm(phone)).status).toBe(200);
    expect((await me(phone)).json).toMatchObject({ notice: { needed: false } });
    const first = await value<number>("SELECT confirmed_at AS n FROM student_notices");
    await confirm(phone);
    expect(await value("SELECT confirmed_at AS n FROM student_notices")).toBe(first);
    // New words are told again.
    await run("UPDATE student_notices SET version = 'older words'");
    expect((await me(phone)).json).toMatchObject({ notice: { needed: true } });
    // Signing out always works.
    expect((await phone.post("/api/auth/sign-out")).status).toBe(200);
  });

  it("is only a student's own to see and confirm", async () => {
    expect(code(await me(tess.browser))).toEqual(NOT_FOUND);
    expect(code(await confirm(tess.browser))).toEqual(NOT_FOUND);
    expect(code(await me(device()))).toEqual([401, "signed_out"]);
  });
});

describe("guessing", () => {
  it("limits one address to 120 tries a minute, and nobody else", async () => {
    const hammer = device();
    const tries = await untilLimited(120, () => hammer.post("/api/join/code", { code: "22222222" }));
    expect(tries.passed).toBeGreaterThanOrEqual(120);
    expect(tries.last.status).toBe(429);
    expect(code(await hammer.post("/api/join/card", { secret: "x" }))).toEqual([429, "rate_limited"]);
    expect(code(await device().post("/api/join/code", { code: "22222222" }))).toEqual(NOT_FOUND);
  });

  it("logs no name, code, secret or cookie", async () => {
    school.logs.length = 0;
    const secret = await card("own");
    const personal = await personalCode();
    const open = await classCode();
    const phone = device();
    await phone.post("/api/join/card", { secret });
    await phone.post("/api/join/code", { code: personal });
    const other = device();
    await other.post("/api/join/class", { code: open, name: "Quiet Name" });
    await other.post("/api/join/waiting");
    await new Promise((resolve) => setTimeout(resolve, 200));
    const printed = school.logs.join("");
    expect(printed).toContain("/api/join/card");
    for (const hidden of [
      secret,
      personal,
      open,
      "Quiet Name",
      phone.cookies.get(SESSION)!,
      other.cookies.get(WAITING)!,
    ]) {
      expect(printed).not.toContain(hidden);
    }
  });
});

describe("waiting on a shared device", () => {
  const asked = async (who: Browser, name: string) => {
    const open = await classCode();
    expect((await who.post("/api/join/class", { code: open, name })).status).toBe(201);
    return (await waiting()).find((w) => w.name === name)!.id;
  };

  it("is dropped by whoever stops waiting, signs in another way or signs out", async () => {
    const ways: [string, (who: Browser) => Promise<unknown>][] = [
      ["stop", (who) => who.post("/api/join/cancel")],
      ["sign out", (who) => who.post("/api/auth/sign-out")],
      ["card", async (who) => who.post("/api/join/card", { secret: await card("own") })],
      ["code", async (who) => who.post("/api/join/code", { code: await personalCode() })],
    ];
    for (const [name, leave] of ways) {
      const shared = device();
      const request = await asked(shared, `Walked ${name}`);
      await leave(shared);
      expect(shared.cookies.has(WAITING), name).toBe(false);
      expect(
        (await waiting()).map((w) => w.id),
        name,
      ).not.toContain(request);
      // The teacher's late yes finds nothing, and the next person is not signed in as them.
      expect(code(await answer(request, { admit: true })), name).toEqual(NOT_FOUND);
    }
  });

  it("can be stopped with nothing waiting", async () => {
    expect((await device().post("/api/join/cancel")).status).toBe(200);
  });
});

describe("a student's own classes", () => {
  it("are named once they have confirmed what teachers can see, and only theirs", async () => {
    await makeClass(tess.browser, org, "Somebody else's");
    const phone = device();
    await phone.post("/api/join/card", { secret: await card("own") });
    expect((await me(phone)).json).toMatchObject({ classes: [] });
    await confirm(phone);
    expect((await me(phone)).json).toMatchObject({ classes: [{ id: made.id, name: "Unmistakable Algebra" }] });
    expect(JSON.stringify((await me(phone)).json)).not.toContain("Somebody");
  });
});
