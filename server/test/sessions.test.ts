// Sessions against a local D1 (docs/phase3-plan.md, section 2).
import type { Miniflare } from "miniflare";
import { deleteExpired } from "../src/cleanup";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  CLEARED_SESSION_COOKIE,
  createSession,
  deleteExpiredSessions,
  findSession,
  STAFF_IDLE,
  revokeAllSessions,
  revokeSession,
  SESSION_COOKIE,
  sessionExpiry,
  sessionToken,
} from "../src/sessions";
import { startWorker } from "./d1";
import { id, seed, type World } from "./world";

let mf: Miniflare;
let db: D1Database;

const [org, teacher, student] = [id("org"), id("teacher"), id("student")];
const teacherActor = { kind: "user", userId: teacher } as const;
const studentActor = { kind: "student", studentId: student } as const;
const world: World = {
  orgs: [org],
  users: [teacher],
  members: [{ org, user: teacher, admin: false, removed: false }],
  // A student is signed in only while a class of theirs is open.
  classes: [{ id: id("klass"), org, status: "active", endsOn: null, deleteOn: "2090-08-31" }],
  staff: [],
  students: [{ id: student, org }],
  enrollments: [{ classId: id("klass"), org, student, removed: false }],
  links: [],
  owners: [],
};
const HOUR = 3_600_000;
const NOW = 1_800_000_000_000;

beforeAll(async () => {
  ({ mf, db } = await startWorker());
});
beforeEach(() => seed(db, world));
afterAll(() => mf?.dispose());

const stored = async () => (await db.prepare("SELECT * FROM sessions").all()).results;

describe("sessions", () => {
  it("keeps only the SHA-256 of the token", async () => {
    const { token, cookie } = await createSession(db, { actor: teacherActor, sharedDevice: false }, NOW);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const rows = await stored();
    expect(JSON.stringify(rows)).not.toContain(token);
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
    expect(rows[0]!.token_hash).toBe(Buffer.from(digest).toString("hex"));
    expect(cookie).toBe(`${SESSION_COOKIE}=${token}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=2592000`);
    expect(SESSION_COOKIE.startsWith("__Host-")).toBe(true);
  });

  it("finds a session until it expires", async () => {
    const { token, expiresAt } = await createSession(db, { actor: teacherActor, sharedDevice: false }, NOW);
    // Used now and then, so it isn't ended for being left unused.
    for (const days of [9, 18, 27]) await findSession(db, token, NOW + days * 24 * HOUR);
    expect(await findSession(db, token, expiresAt - 1)).toEqual({
      actor: teacherActor,
      sharedDevice: false,
      expiresAt,
    });
    expect(await findSession(db, token, expiresAt)).toBeNull();
    expect(await stored()).toEqual([]);
  });

  it("gives 30 days to staff, the class's length to students and 8 hours on a shared device", async () => {
    const at = (input: Parameters<typeof sessionExpiry>[0]) => sessionExpiry(input, NOW) - NOW;
    expect(at({ actor: teacherActor, sharedDevice: false })).toBe(30 * 24 * HOUR);
    expect(at({ actor: teacherActor, sharedDevice: true })).toBe(8 * HOUR);
    expect(at({ actor: studentActor, sharedDevice: false, classEndsAt: NOW + 900 * HOUR })).toBe(900 * HOUR);
    expect(at({ actor: studentActor, sharedDevice: true, classEndsAt: NOW + 900 * HOUR })).toBe(8 * HOUR);
    expect(at({ actor: studentActor, sharedDevice: true, classEndsAt: NOW + HOUR })).toBe(HOUR);
    expect(() => at({ actor: studentActor, sharedDevice: false })).toThrow();
    const shared = await createSession(db, { actor: studentActor, sharedDevice: true, classEndsAt: NOW + HOUR }, NOW);
    expect(shared.cookie).not.toContain("Max-Age");
    expect((await findSession(db, shared.token, NOW))?.actor).toEqual(studentActor);
  });

  it("ends a staff session that nothing has used for 14 days, and only a staff one", async () => {
    const DAY = 24 * HOUR;
    const make = (actor: typeof teacherActor | typeof studentActor) =>
      createSession(db, { actor, sharedDevice: false, classEndsAt: NOW + 900 * DAY }, NOW);
    const [used, left, theirs] = [await make(teacherActor), await make(teacherActor), await make(studentActor)];
    // Used every ten days, it lasts its 30.
    expect(await findSession(db, used.token, NOW + 10 * DAY)).not.toBeNull();
    expect(await findSession(db, used.token, NOW + 20 * DAY)).not.toBeNull();
    expect(await findSession(db, left.token, NOW + STAFF_IDLE - 1)).not.toBeNull();
    // That use counted: 14 days from it, not from the sign-in.
    expect(await findSession(db, left.token, NOW + 2 * STAFF_IDLE - HOUR)).not.toBeNull();
    expect(await findSession(db, theirs.token, NOW + 25 * DAY)).not.toBeNull();
    const idle = await make(teacherActor);
    expect(await findSession(db, idle.token, NOW + STAFF_IDLE)).toBeNull();
    // The daily run takes the ones that nobody comes back to.
    await make(teacherActor);
    await deleteExpired(db, NOW + STAFF_IDLE);
    expect((await stored()).map((s) => s.kind).sort()).toEqual(["staff", "staff", "student"]);
  });

  it("revokes one session, or all of someone's", async () => {
    const make = () => createSession(db, { actor: teacherActor, sharedDevice: false }, NOW);
    const [one, two, three] = [await make(), await make(), await make()];
    const theirs = await createSession(db, { actor: studentActor, sharedDevice: false, classEndsAt: NOW + HOUR }, NOW);
    await revokeSession(db, one.token);
    expect(await findSession(db, one.token, NOW)).toBeNull();
    expect(await findSession(db, two.token, NOW)).not.toBeNull();
    await revokeAllSessions(db, teacherActor);
    expect(await findSession(db, two.token, NOW)).toBeNull();
    expect(await findSession(db, three.token, NOW)).toBeNull();
    expect(await findSession(db, theirs.token, NOW)).not.toBeNull();
    await deleteExpiredSessions(db, NOW + HOUR);
    expect(await stored()).toEqual([]);
  });

  it("goes with the person when they are deleted", async () => {
    await createSession(db, { actor: teacherActor, sharedDevice: false }, NOW);
    await db.prepare("DELETE FROM users").run();
    expect(await stored()).toEqual([]);
  });

  it("reads only a well-formed cookie that was sent once", () => {
    const token = "A".repeat(43);
    const from = (cookie: string) => sessionToken(new Request("https://x.test/", { headers: { Cookie: cookie } }));
    expect(from(`a=1; ${SESSION_COOKIE}=${token}; b=2`)).toBe(token);
    expect(from(`${SESSION_COOKIE}=${token}; ${SESSION_COOKIE}=${"B".repeat(43)}`)).toBeNull();
    expect(from(`${SESSION_COOKIE}=short`)).toBeNull();
    expect(from(`x${SESSION_COOKIE}=${token}`)).toBeNull();
    expect(from("")).toBeNull();
    expect(CLEARED_SESSION_COOKIE).toContain("Max-Age=0");
  });
});
