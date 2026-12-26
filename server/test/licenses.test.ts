// Licenses (docs/phase3-plan.md, step F1), on the deployed bundle in workerd: who switches them on, who reads them,
// and what a class without one still does.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { parseErrorBody } from "../../shared/api";
import { todayFor } from "../src/access/dates";
import { licenseState } from "../src/licenses";
import { routes } from "../src/routes";
import { schoolYearEnd } from "../src/yearEnd";
import { Browser, sessionFor, type Reply } from "./client";
import { boardUpdate, everything, keepingSchool, QUESTION, type KeepingSchool } from "./keepingSchool";
import { makeClass, startSchool, type School } from "./school";
import { emailOf } from "./world";

let school: School;

beforeAll(async () => {
  school = await startSchool({ OWNER_EMAILS: emailOf("olive") });
});
afterAll(() => school?.mf.dispose());

const code = (reply: Reply) => [reply.status, parseErrorBody(reply.json).error.code];
const ENDED = [409, "license_ended"];
const NOT_FOUND = [404, "not_found"];
const day = (from: number) => todayFor(Date.now() + from * 86_400_000);
const end = (org: string) =>
  school.db.prepare("UPDATE licenses SET ended_at = ?2 WHERE organization_id = ?1").bind(org, Date.now()).run();

describe("whether a license is live", () => {
  const at = (date: string) => Date.parse(`${date}T18:00:00Z`);
  const license = (starts_on: string, ends_on: string, ended_at: number | null = null) => ({
    starts_on,
    ends_on,
    ended_at,
  });

  it("covers its first and last day, and no other", () => {
    const one = [license("2027-07-01", "2028-06-30")];
    expect(licenseState(one, at("2027-06-30"))).toEqual({ live: false, until: null });
    expect(licenseState(one, at("2027-07-01"))).toEqual({ live: true, until: "2028-06-30" });
    expect(licenseState(one, at("2028-06-30"))).toEqual({ live: true, until: "2028-06-30" });
    expect(licenseState(one, at("2028-07-01"))).toEqual({ live: false, until: "2028-06-30" });
    // The day is the last US state's: it isn't over at midnight UTC.
    expect(licenseState(one, Date.parse("2028-07-01T09:00:00Z"))).toMatchObject({ live: true });
    expect(licenseState([], at("2027-07-01"))).toEqual({ live: false, until: null });
  });

  it("counts a renewal that follows on, and not one after a gap or one ended", () => {
    const now = at("2027-03-01");
    const current = license("2027-01-01", "2027-06-30");
    expect(licenseState([license("2027-07-01", "2028-06-30"), current], now).until).toBe("2028-06-30");
    expect(licenseState([current, license("2027-08-01", "2028-06-30")], now).until).toBe("2027-06-30");
    expect(licenseState([current, license("2027-07-01", "2028-06-30", now)], now).until).toBe("2027-06-30");
    expect(licenseState([license("2027-01-01", "2027-06-30", at("2027-02-10"))], now)).toEqual({
      live: false,
      until: "2027-02-10",
    });
    // Cancelled before it started: it never was one.
    expect(licenseState([license("2027-07-01", "2028-06-30", now)], now)).toEqual({ live: false, until: null });
  });
});

describe("switching licenses on", () => {
  let org: string;
  let tess: Awaited<ReturnType<School["teacher"]>>;
  let ada: typeof tess;
  let owner: typeof tess;
  let stranger: typeof tess;

  beforeEach(async () => {
    await school.reset();
    org = await school.organization("school", { licensed: false });
    tess = await school.teacher(org, "tess");
    ada = await school.teacher(org, "ada", { admin: true });
    const elsewhere = await school.organization();
    stranger = await school.teacher(elsewhere, "sol", { admin: true });
    owner = await school.teacher(elsewhere, "olive");
  });

  const path = () => `/api/organizations/${org}/licenses`;
  const make = () => tess.browser.post("/api/classes", { organizationId: org, name: "Algebra" });

  it("is the app's owner's alone, and the admin reads it", async () => {
    const wanted = { startsOn: day(-1), endsOn: day(30), note: "Pilot" };
    for (const who of [tess, ada, stranger]) expect(code(await who.browser.post(path(), wanted))).toEqual(NOT_FOUND);
    expect(code(await make())).toEqual(ENDED);
    const made = await owner.browser.post(path(), wanted);
    expect(made.status).toBe(201);
    const { id } = made.json as { id: string };
    expect((await make()).status).toBe(201);

    const seen = { live: true, until: day(30), licenses: [{ id, startsOn: day(-1), endsOn: day(30), endedAt: null }] };
    expect((await ada.browser.get(path())).json).toEqual(seen);
    expect((await owner.browser.get(path())).json).toMatchObject({ licenses: [{ note: "Pilot" }] });
    expect((await ada.browser.get(path())).text).not.toContain("Pilot");
    for (const who of [tess, stranger]) expect(code(await who.browser.get(path()))).toEqual(NOT_FOUND);

    // Changing and ending: the owner alone.
    for (const who of [tess, ada, stranger]) {
      expect(code(await who.browser.send("PATCH", `${path()}/${id}`, wanted))).toEqual(NOT_FOUND);
      expect(code(await who.browser.post(`${path()}/${id}/end`))).toEqual(NOT_FOUND);
      expect(code(await who.browser.get("/api/licenses"))).toEqual(NOT_FOUND);
    }
    const all = (await owner.browser.get("/api/licenses")).json as { organizations: { id: string; live: boolean }[] };
    expect(all.organizations.find((o) => o.id === org)).toMatchObject({ kind: "school", live: true });

    const changed = await owner.browser.send("PATCH", `${path()}/${id}`, { ...wanted, endsOn: day(60) });
    expect(changed.json).toMatchObject({ endsOn: day(60) });
    expect((await owner.browser.post(`${path()}/${id}/end`)).status).toBe(200);
    expect(code(await owner.browser.send("PATCH", `${path()}/${id}`, wanted))).toEqual([409, "conflict"]);
    expect((await ada.browser.get(path())).json).toMatchObject({ live: false, until: todayFor(Date.now()) });
    expect(code(await make())).toEqual(ENDED);
  });

  it("writes each change to the organization's log, for its admin", async () => {
    const wanted = { startsOn: day(-1), endsOn: day(30) };
    const { id } = (await owner.browser.post(path(), wanted)).json as { id: string };
    await owner.browser.send("PATCH", `${path()}/${id}`, { ...wanted, endsOn: day(60) });
    await owner.browser.post(`${path()}/${id}/end`);
    // Neither changes anything, so neither is written.
    await owner.browser.post(`${path()}/${id}/end`);
    await owner.browser.send("PATCH", `${path()}/${id}`, wanted);
    await tess.browser.post(path(), wanted);

    const written = await school.db
      .prepare(
        "SELECT action, actor_kind, actor_id, target_kind, target_id, organization_id FROM access_log ORDER BY rowid",
      )
      .all();
    expect(written.results).toEqual(
      ["license_on", "license_change", "license_end"].map((action) => ({
        action,
        actor_kind: "staff",
        actor_id: owner.id,
        target_kind: "license",
        target_id: id,
        organization_id: org,
      })),
    );
    const read = (await ada.browser.get(`/api/organizations/${org}/access-log`)).json as { lines: unknown[] };
    expect(read.lines).toHaveLength(3);
    // The owner isn't of this organization: no name.
    expect(read.lines).toContainEqual(
      expect.objectContaining({ action: "license_end", actor: { kind: "staff", name: null } }),
    );
    expect(code(await tess.browser.get(`/api/organizations/${org}/access-log`))).toEqual(NOT_FOUND);
  });

  it("refuses dates that aren't, and another organization's license under this one's path", async () => {
    for (const wanted of [
      { startsOn: "2027-02-30", endsOn: "2027-06-30" },
      { startsOn: "2027-07-01", endsOn: "2027-06-30" },
      { startsOn: "2027-07-01" },
      { startsOn: "2027-07-01", endsOn: "2028-06-30", note: "x".repeat(501) },
    ])
      expect(code(await owner.browser.post(path(), wanted))).toEqual([400, "bad_request"]);
    const elsewhere = await school.db
      .prepare("SELECT id FROM licenses WHERE organization_id <> ?1")
      .bind(org)
      .first<string>("id");
    expect(code(await owner.browser.post(`${path()}/${elsewhere}/end`))).toEqual(NOT_FOUND);
    expect(
      code(
        await owner.browser.post(`/api/organizations/${"x".repeat(22)}/licenses`, {
          startsOn: day(0),
          endsOn: day(1),
        }),
      ),
    ).toEqual(NOT_FOUND);
  });

  it("says so in /api/auth/me, for none, a future one and a live one", async () => {
    const me = async () =>
      ((await tess.browser.get("/api/auth/me")).json as { organizations: { license: unknown }[] }).organizations[0]!
        .license;
    expect(await me()).toEqual({ live: false, until: null });
    await school.license(org, day(10), day(20));
    expect(await me()).toEqual({ live: false, until: null });
    expect(code(await make())).toEqual(ENDED);
    await school.license(org, day(-5), day(9));
    expect(await me()).toEqual({ live: true, until: day(20) });
    const made = await makeClass(tess.browser, org);
    expect(made.deleteOn).toBe(schoolYearEnd(Date.now()));
  });

  it("asks for a license before an individual teacher is asked to confirm anything", async () => {
    const own = await school.organization("individual", { licensed: false });
    await school.join(own, tess.id, true);
    expect(code(await tess.browser.post("/api/classes", { organizationId: own, name: "Mine" }))).toEqual(ENDED);
  });
});

type Call = [who: keyof Pick<KeepingSchool, "tess" | "kid" | "other" | "newcomer">, path: string, body?: unknown];

/**
 * Every route that changes something is in one of these two lists: a new route is in neither, and this test fails
 * until someone has said which. DELETE routes all go on working.
 */
function refused(s: KeepingSchool): Record<string, Call> {
  const c = `/api/classes/${s.made.id}`;
  const st = `/api/students/${s.sam.id}`;
  const goals = `${st}/goals/${s.goal}`;
  const work = `/api/work/${s.work}`;
  return {
    "POST /api/classes": ["tess", "/api/classes", { organizationId: s.org, name: "Another" }],
    "PATCH /api/classes/:classId": ["tess", c, { name: "Renamed", version: 1 }],
    "POST /api/classes/:classId/end": ["tess", `${c}/end`, { version: 1 }],
    "POST /api/classes/:classId/reopen": ["tess", `${c}/reopen`, { version: 1 }],
    "POST /api/classes/:classId/students": ["tess", `${c}/students`, { students: [{ name: "More" }] }],
    "POST /api/classes/:classId/students/matches": ["tess", `${c}/students/matches`, { names: ["Lee M."] }],
    "PATCH /api/students/:studentId": ["tess", st, { name: "Renamed", version: 1 }],
    "PUT /api/students/:studentId/profile": [
      "tess",
      `${st}/profile`,
      { extraTime: 2, hints: true, calculator: true, fewerQuestions: false, version: 0 },
    ],
    "POST /api/classes/:classId/staff": ["tess", `${c}/staff`, { email: s.ada.email, role: "aide" }],
    "POST /api/students/:studentId/case-managers": ["tess", `${st}/case-managers`, { email: s.cole.email }],
    "POST /api/classes/:classId/students/:studentId/card": ["tess", `${c}/students/${s.sam.id}/card`, { kind: "own" }],
    "POST /api/classes/:classId/cards": ["tess", `${c}/cards`, { kind: "own" }],
    "POST /api/classes/:classId/students/:studentId/code": ["tess", `${c}/students/${s.sam.id}/code`],
    "POST /api/classes/:classId/code": ["tess", `${c}/code`],
    "POST /api/classes/:classId/waiting/:requestId": ["tess", `${c}/waiting/${s.request}`, { admit: true }],
    "POST /api/join/class": ["newcomer", "/api/join/class", { code: s.code, name: "Late", shared: false }],
    "POST /api/assignments/:assignmentId/give": [
      "tess",
      `/api/assignments/${s.assignment.id}/give`,
      { classId: s.made.id },
    ],
    "PATCH /api/given/:givenId": ["tess", `/api/given/${s.given}`, { released: true }],
    "POST /api/given/:givenId/correct": [
      "tess",
      `/api/given/${s.given}/correct`,
      { questions: [QUESTION], keys: { [QUESTION.id]: { answer: "2" } } },
    ],
    "POST /api/given/:givenId/students": ["tess", `/api/given/${s.given}/students`, { studentIds: [s.sam.id] }],
    "POST /api/work/:workId/open": ["other", `/api/work/${s.unopened}/open`],
    "POST /api/work/:workId/answers": [
      "kid",
      `${work}/answers`,
      {
        entries: [{ id: "answer-000001", questionId: QUESTION.id, answer: { text: "1" }, deviceAt: 1, n: 1 }],
        sentAt: 1,
      },
    ],
    "POST /api/work/:workId/hand-in": [
      "kid",
      `${work}/hand-in`,
      { id: "handin-000001", round: 1, deviceAt: 1, sentAt: 1, answers: [] },
    ],
    "POST /api/work/:workId/updates": ["kid", `${work}/updates?id=work-update-1&deviceAt=1&sentAt=1`, boardUpdate()],
    "POST /api/work/:workId/pictures": [
      "kid",
      `${work}/pictures?id=picture-0000001`,
      new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 1]),
    ],
    "PUT /api/work/:workId/marks": ["tess", `${work}/marks`, { marks: [{ questionId: null, comment: "Good" }] }],
    "POST /api/work/:workId/return": ["tess", `${work}/return`],
    "POST /api/work/:workId/accept-late": ["tess", `${work}/accept-late`, { accept: true }],
    "POST /api/classes/:classId/live/pause": ["tess", `${c}/live/pause`, { paused: true, words: "" }],
    "POST /api/classes/:classId/live/tools": ["tess", `${c}/live/tools`, { calculator: false, hints: false }],
    "POST /api/classes/:classId/live/question": ["tess", `${c}/live/question`, { question: null }],
    "POST /api/classes/:classId/live/clear-stuck": ["tess", `${c}/live/clear-stuck`, { studentId: s.sam.id }],
    "POST /api/classes/:classId/live/show": ["tess", `${c}/live/show`, { shown: null }],
    "POST /api/classes/:classId/live/stuck": ["kid", `${c}/live/stuck`, { stuck: true }],
    "POST /api/classes/:classId/live/answer": ["kid", `${c}/live/answer`, { asked: 1, answer: { text: "1" } }],
    "POST /api/students/:studentId/goals": ["tess", `${st}/goals`, { body: s.goalBody }],
    "PATCH /api/students/:studentId/goals/:goalId": ["tess", goals, { body: s.goalBody, version: 1 }],
    "POST /api/students/:studentId/goals/:goalId/end": ["tess", `${goals}/end`, { version: 1 }],
    "POST /api/students/:studentId/goals/:goalId/points": [
      "tess",
      `${goals}/points`,
      { at: 2, body: { value: 2, outOf: 2, note: "" } },
    ],
    "PATCH /api/students/:studentId/goals/:goalId/points/:pointId": [
      "tess",
      `${goals}/points/${s.point}`,
      { at: 2, body: { value: 2, outOf: 2, note: "" } },
    ],
    "POST /api/students/:studentId/goals/:goalId/links": [
      "tess",
      `${goals}/links`,
      { givenId: s.given, questionIds: [QUESTION.id] },
    ],
  };
}

/** Changing routes that go on working without a license, and why: none of them changes a class or a student's work. */
const OPEN = [
  // Signing in and out, and what a student does to get in to read their work.
  "POST /api/auth/sign-out",
  "POST /api/auth/sign-out-everywhere",
  "POST /api/students/:studentId/sign-out",
  "POST /api/join/card",
  "POST /api/join/code",
  "POST /api/join/waiting",
  "POST /api/join/cancel",
  "POST /api/student/notice",
  // A download's line in the access log.
  "POST /api/students/:studentId/goal-exports",
  // The organization's own affairs.
  "POST /api/invitations",
  "POST /api/invitations/:invitationId/withdraw",
  "POST /api/organizations/:organizationId/approval",
  "POST /api/organizations/:organizationId/licenses",
  "PATCH /api/organizations/:organizationId/licenses/:licenseId",
  "POST /api/organizations/:organizationId/licenses/:licenseId/end",
  // A teacher's own boards and assignments, which aren't a class's.
  "POST /api/boards",
  "PATCH /api/boards/:boardId",
  "POST /api/boards/:boardId/updates",
  "POST /api/boards/:boardId/pictures",
  "POST /api/assignments",
  "PATCH /api/assignments/:assignmentId",
  "POST /api/assignments/:assignmentId/share",
  "POST /api/shared/copy",
  // The check after a deploy.
  "POST /api/health/ready",
];

describe("classes without a live license", () => {
  let s: KeepingSchool;
  beforeAll(async () => {
    s = await keepingSchool(school);
    await end(s.org);
  });

  const send = ([who, path, body]: Call, method: string) =>
    (who === "tess" ? s.tess.browser : s[who]).send(method, path, body);

  it("has every changing route in one list or the other", () => {
    const changing = routes
      .filter((r) => r.method !== "GET" && r.method !== "DELETE")
      .map((r) => `${r.method} ${r.path}`);
    expect([...Object.keys(refused(s)), ...OPEN].sort()).toEqual(changing.sort());
  });

  it("refuses every change to a class or a student, and changes nothing", async () => {
    const before = await everything(school.db);
    const answers: Record<string, unknown> = {};
    for (const [route, call] of Object.entries(refused(s))) {
      const reply = await send(call, route.split(" ")[0]!);
      answers[route] = reply.status < 300 ? [reply.status] : code(reply);
    }
    expect(answers).toEqual(Object.fromEntries(Object.keys(refused(s)).map((route) => [route, ENDED])));
    expect(await everything(school.db)).toBe(before);
  });

  it("says nothing of a license to someone who may not know the class is there", async () => {
    const elsewhere = await school.organization();
    const sol = await school.teacher(elsewhere, "sol");
    for (const [method, path, body] of [
      ["PATCH", `/api/classes/${s.made.id}`, { name: "x", version: 1 }],
      ["POST", `/api/classes/${s.made.id}/code`, {}],
      ["POST", `/api/students/${s.sam.id}/goals`, { body: s.goalBody }],
    ] as const)
      expect(code(await sol.browser.send(method, path, body))).toEqual(NOT_FOUND);
    expect(code(await s.andy.browser.send("PATCH", `/api/classes/${s.made.id}`, { name: "x", version: 1 }))).toEqual(
      NOT_FOUND,
    );
    const wrong = await new Browser(school.mf, "198.51.100.8").post("/api/join/class", { code: "ZZZZZZ", name: "x" });
    expect(code(wrong)).not.toEqual(ENDED);
  });

  it("can still be read, downloaded and its log read, and students still sign in to read", async () => {
    const c = `/api/classes/${s.made.id}`;
    for (const path of [
      "/api/classes",
      c,
      `${c}/students`,
      `${c}/staff`,
      `${c}/export`,
      `${c}/students/${s.sam.id}/export`,
      `${c}/given`,
      `${c}/access-log`,
      `/api/given/${s.given}`,
      `/api/given/${s.given}/key`,
      `/api/work/${s.work}`,
      `/api/work/${s.work}/updates`,
      `/api/work/${s.work}/history`,
      `/api/students/${s.sam.id}/goals`,
    ])
      expect((await s.tess.browser.get(path)).status, path).toBe(200);
    expect((await s.tess.browser.post(`/api/students/${s.sam.id}/goal-exports`)).status).toBe(200);
    expect((await s.kid.get("/api/student/work")).status).toBe(200);
    // Opened before: opening again only reads.
    expect((await s.kid.post(`/api/work/${s.work}/open`)).status).toBe(200);
    const phone = new Browser(school.mf, "198.51.100.20");
    expect((await phone.post("/api/join/card", { secret: s.card, shared: true })).status).toBe(200);
  });

  it("can still have things deleted and access taken away", async () => {
    const c = `/api/classes/${s.made.id}`;
    const goals = `/api/students/${s.sam.id}/goals/${s.goal}`;
    for (const [path, body] of [
      [`${c}/students/${s.sam.id}/card/shared`],
      [`${c}/students/${s.sam.id}/code`],
      [`${c}/code`],
      [`${c}/staff/${s.andy.id}`],
      [`/api/students/${s.sam.id}/case-managers/${s.andy.id}`],
      [`/api/assignments/${s.assignment.id}/share`],
      [`${goals}/links`, { givenId: s.given, questionIds: [QUESTION.id] }],
      [`${goals}/points/${s.point}`],
      [goals],
      [`/api/given/${s.given}`],
      [`/api/assignments/${s.assignment.id}`],
      [`/api/boards/${s.board.id}`],
      [`/api/students/${s.lee.id}`],
      [c],
    ] as [string, unknown?][])
      expect((await s.tess.browser.send("DELETE", path, body)).status, path).toBe(200);
    expect((await s.ada.browser.send("DELETE", `/api/organizations/${s.org}/members/${s.andy.id}`)).status).toBe(200);
  });
});

describe("reopening an ended class", () => {
  it("is for its teacher or co-teacher, with a license, until it is deleted", async () => {
    const s = await keepingSchool(school);
    const c = `/api/classes/${s.made.id}`;
    expect((await s.tess.browser.post(`${c}/end`, { version: 1 })).status).toBe(200);
    // Its last day has passed too.
    await school.db
      .prepare("UPDATE classes SET ends_on = ?2, version = 3 WHERE id = ?1")
      .bind(s.made.id, day(-3))
      .run();
    const elsewhere = await school.organization();
    const sol = await school.teacher(elsewhere, "sol", { admin: true });
    const reopen = (who: Browser, version = 3) => who.post(`${c}/reopen`, { version });
    for (const who of [s.andy.browser, s.ada.browser, sol.browser]) expect(code(await reopen(who))).toEqual(NOT_FOUND);
    // The class's student is no longer signed in at all.
    expect(code(await reopen(s.kid))).toEqual([401, "signed_out"]);
    expect(code(await reopen(s.cole.browser, 1))).toEqual([409, "conflict"]);
    // The last day had passed, so it goes: otherwise it would still be ended.
    expect((await reopen(s.cole.browser)).json).toMatchObject({ status: "active", endsOn: null, version: 4 });
    expect((await s.tess.browser.post(`${c}/code`)).status).toBe(201);

    await s.tess.browser.send("PATCH", c, { name: "Algebra", endsOn: day(30), version: 4 });
    await s.tess.browser.post(`${c}/end`, { version: 5 });
    expect((await reopen(s.tess.browser, 6)).json).toMatchObject({ status: "active", endsOn: day(30) });

    await s.tess.browser.post(`${c}/end`, { version: 7 });
    await school.db.prepare("UPDATE classes SET delete_on = ?2 WHERE id = ?1").bind(s.made.id, day(-1)).run();
    expect(code(await reopen(s.tess.browser, 8))).toEqual(NOT_FOUND);
    await school.db.prepare("UPDATE classes SET delete_on = '2999-08-31' WHERE id = ?1").bind(s.made.id).run();
    await end(s.org);
    expect(code(await reopen(s.tess.browser, 8))).toEqual(ENDED);
  });
});

it("a student's browser can't reach the licenses", async () => {
  const s = await keepingSchool(school);
  const kid = await sessionFor(school.mf, school.db, { studentId: s.sam.id });
  for (const path of ["/api/licenses", `/api/organizations/${s.org}/licenses`])
    expect(code(await kid.get(path))).toEqual(NOT_FOUND);
});
