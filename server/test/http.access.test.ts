// The access rules over HTTP (docs/phase3-plan.md, step B3): made-up schools, everyone calling every endpoint of the
// deployed bundle. Who may is taken from the second statement of the table (world.ts), not from the server's code.
import { createHash } from "node:crypto";
import fc from "fast-check";
import type { Miniflare } from "miniflare";
import * as Y from "yjs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { APPROVAL_VERSION } from "../../shared/classes";
import { NOTICE_VERSION } from "../../shared/join";
import type { AccessRequest, Actor } from "../src/access/rules";
import { assigned, KEYS, QUESTION, QUESTIONS, seedAssigned, withAssignmentBoards } from "./assigned";
import { bundleWorker } from "./build";
import { Browser, SITE, type Reply } from "./client";
import { startWorker } from "./d1";
import {
  actors,
  classNameOf,
  emailOf,
  expected,
  id,
  seed,
  studentNameOf,
  worlds,
  type World,
  TODAY,
  boardNameOf,
} from "./world";

let mf: Miniflare;
let db: D1Database;

beforeAll(async () => {
  ({ mf, db } = await startWorker({
    script: (await bundleWorker("server/src/index.ts")).code,
    // The first user of every made-up school is the app's owner.
    bindings: { OWNER_EMAILS: emailOf(id("user0")) },
  }));
});
afterAll(() => mf?.dispose());

const NOT_FOUND = '{"error":{"code":"not_found"}}';

/** The oracle's world has a fixed "today"; the server has the real one, so its dates are moved well away from it. */
function dated(world: World): World {
  const move = (day: string | null) =>
    day === null ? null : day < "2027-03-15" ? "2000-01-01" : day === "2027-03-15" ? "2090-03-15" : "2095-01-01";
  return {
    ...world,
    classes: world.classes.map((c) => ({ ...c, endsOn: move(c.endsOn), deleteOn: move(c.deleteOn)! })),
  };
}
interface Call {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
  body?: unknown;
  /** A body that is bytes rather than JSON, and what follows the path. */
  bytes?: Uint8Array;
  query?: string;
  /** All of these must be allowed, by the table. */
  needs: AccessRequest[];
  /** Also a refusal: things named that are in different organizations. */
  mismatch?: boolean;
  /** For someone allowed: there's simply nothing there, which is answered "not found" too. */
  absent?: boolean;
  /** A student may do this too (as the table says); `only`: nobody else. */
  students?: boolean | "only";
  /** For someone allowed: there may be nothing to do it with, answered "bad request". */
  empty?: boolean;
  /** For someone allowed: it needs a page of theirs to be open, without which it is answered "conflict". */
  needsPage?: boolean;
  /** Rights that depend on who asks (a student's own), beside `needs`. */
  needsOf?: (actor: Actor | null) => AccessRequest[];
  headers?: Record<string, string>;
  /** Sets apart two calls of one endpoint that need different rights. */
  variant?: string;
  /** For grouping: the endpoint. */
  endpoint: string;
}

const PICTURE = "picture-0000001";
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 1]);
const UPDATE = (() => {
  const doc = new Y.Doc();
  doc.getMap("m").set("a", 1);
  return Y.encodeStateAsUpdate(doc);
})();
const send = (browser: Browser, call: Pick<Call, "method" | "path" | "body" | "bytes" | "headers">) =>
  browser.send(call.method, call.path, call.bytes ?? call.body, call.headers);
const token = (who: string) => createHash("sha256").update(who).digest("base64url");
const goalId = (studentId: string) => id(`goal${studentId.replaceAll("_", "")}`);
const pointId = (studentId: string) => id(`point${studentId.replaceAll("_", "")}`);
const goalText = (studentId: string) => `Solve ${studentId.replaceAll("_", "")}`;
const GOAL = {
  text: "Solve one-step equations",
  measure: { kind: "percent" },
  start: { value: 20, at: "2027-01-10" },
  target: { value: 80, by: "2027-06-10" },
  notes: "",
};
const requestId = (classId: string) => id(`ask${classId.replaceAll("_", "")}`);
const waiterName = (classId: string) => `Waiter ${classId.replaceAll("_", "")}`;
const invitationId = (org: string | null) => id(`invite${org ? org.replaceAll("_", "") : "own"}`);

async function fill(world: World) {
  await seed(db, dated(world));
  const pictures = await mf.getR2Bucket("PICTURES");
  for (const board of world.boards ?? []) {
    await db
      .prepare("INSERT INTO board_pictures VALUES (?1, ?2, 'image/png', ?3, 0, 1)")
      .bind(board.id, PICTURE, PNG.byteLength)
      .run();
    await pictures.put(`boards/${board.id}/${PICTURE}`, PNG);
  }
  const session = (who: string, kind: "staff" | "student") =>
    db
      .prepare(
        `INSERT INTO sessions (token_hash, kind, user_id, student_id, shared_device, created_at, expires_at)
         VALUES (?1, ?2, ?3, ?4, 0, ?6, ?5)`,
      )
      .bind(
        createHash("sha256").update(token(who)).digest("hex"),
        kind,
        kind === "staff" ? who : null,
        kind === "student" ? who : null,
        Date.now() + 86_400_000,
        Date.now(),
      );
  await seedAssigned(db, world);
  if (world.students.length) {
    await db.batch(
      world.students.flatMap((s) => [
        db
          .prepare(
            "INSERT INTO goals (id, organization_id, student_id, made_by, made_at, body) VALUES (?1,?2,?3,'x',1,?4)",
          )
          .bind(goalId(s.id), s.org, s.id, JSON.stringify({ ...GOAL, text: goalText(s.id) })),
        db
          .prepare("INSERT INTO goal_points (id, goal_id, at, by_user, source, body) VALUES (?1,?2,1,'x','typed',?3)")
          .bind(pointId(s.id), goalId(s.id), JSON.stringify({ value: 1, outOf: 2 })),
      ]),
    );
  }
  // Every assignment has a share link, to try copying with.
  const shares = assigned(world).assignments.map((a) =>
    db
      .prepare("INSERT INTO assignment_shares VALUES (?1, ?2, ?3, 0, NULL)")
      .bind(createHash("sha256").update(token(a.id)).digest("hex"), a.id, a.owner),
  );
  if (shares.length) await db.batch(shares);
  const pictured = assigned(world).works;
  if (pictured.length) {
    await db.batch(
      pictured.map((w) =>
        db.prepare("INSERT INTO work_pictures VALUES (?1, ?2, 'image/png', 12, 1, 0)").bind(w.id, PICTURE),
      ),
    );
    for (const w of pictured) await pictures.put(`boards/${w.id}/${PICTURE}`, PNG);
  }
  await db.batch([
    db.prepare("DELETE FROM sessions"),
    db.prepare("DELETE FROM invitations"),
    ...world.users.map((u) => session(u, "staff")),
    ...world.students.map((s) => session(s.id, "student")),
    ...[...world.orgs, null].map((org) =>
      db
        .prepare(
          `INSERT INTO invitations (id, email, organization_id, created_at, expires_at)
           VALUES (?1, 'waiting@example.test', ?2, 0, ?3)`,
        )
        .bind(invitationId(org), org, Date.now() + 86_400_000),
    ),
    // Students have been told what teachers can see, and someone waits at each class's door.
    ...world.students.map((s) =>
      db.prepare("INSERT INTO student_notices VALUES (?1, ?2, 0)").bind(s.id, NOTICE_VERSION),
    ),
    ...world.classes.map((c) =>
      db
        .prepare(
          `INSERT INTO join_requests (id, token_hash, class_id, organization_id, name, shared_device, created_at,
             expires_at) VALUES (?1, ?2, ?3, ?4, ?5, 1, 0, ?6)`,
        )
        .bind(
          requestId(c.id),
          createHash("sha256").update(c.id).digest("hex"),
          c.id,
          c.org,
          waiterName(c.id),
          Date.now() + 86_400_000,
        ),
    ),
  ]);
}

function calls(world: World): Call[] {
  const classIds = [...world.classes.map((c) => c.id), id("noclass")];
  const students = [...world.students, { id: id("nostudent"), org: "" }];
  const classOrg = (classId: string) => world.classes.find((c) => c.id === classId)?.org;
  const member = (org: string | undefined, user: string) =>
    world.members.some((m) => m.org === org && m.user === user && !m.removed);
  const enrolled = (classId: string, studentId: string) =>
    world.enrollments.some((e) => e.classId === classId && e.student === studentId && !e.removed);
  const staffed = (classId: string, user: string) =>
    world.staff.some((s) => s.classId === classId && s.user === user && !s.removed);
  const all: Call[] = [];
  const add = (endpoint: string, params: Record<string, string>, rest: Omit<Call, "endpoint" | "method" | "path">) => {
    const [method, pattern] = endpoint.split(" ") as [Call["method"], string];
    const path = pattern.replace(/:(\w+)/g, (_, name: string) => params[name]!) + (rest.query ?? "");
    all.push({ endpoint, method, path, ...rest });
  };

  for (const classId of classIds) {
    const of = (action: "class.see" | "class.change" | "class.delete" | "class.export" | "people.manage") => [
      { action, classId },
    ];
    const at = { classId };
    add("GET /api/classes/:classId", at, { needs: of("class.see") });
    add("PATCH /api/classes/:classId", at, { needs: of("class.change"), body: { name: "New", version: 1 } });
    add("POST /api/classes/:classId/end", at, { needs: of("class.change"), body: { version: 1 } });
    add("DELETE /api/classes/:classId", at, { needs: of("class.delete"), body: {} });
    add("GET /api/classes/:classId/export", at, { needs: of("class.export") });
    add("GET /api/classes/:classId/students", at, { needs: of("class.see") });
    add("POST /api/classes/:classId/students", at, {
      needs: of("class.change"),
      body: { students: [{ name: "Another" }] },
    });
    add("POST /api/classes/:classId/students/matches", at, { needs: of("class.change"), body: { names: ["Pupil"] } });
    add("GET /api/classes/:classId/staff", at, { needs: of("people.manage") });
    const joining: AccessRequest[] = [{ action: "join.manage", classId }];
    add("POST /api/classes/:classId/cards", at, { needs: joining, body: { kind: "own" } });
    add("POST /api/classes/:classId/code", at, { needs: joining, body: {} });
    add("GET /api/classes/:classId/code", at, { needs: joining });
    add("DELETE /api/classes/:classId/code", at, { needs: joining, body: {} });
    add("GET /api/classes/:classId/waiting", at, { needs: joining });
    add("GET /api/classes/:classId/joins", at, { needs: joining });
    // Its own door, and someone waiting at another's.
    for (const other of [classId, classIds.find((c) => c !== classId)!]) {
      add(
        "POST /api/classes/:classId/waiting/:requestId",
        { classId, requestId: requestId(other) },
        { needs: joining, body: { admit: true }, absent: other !== classId },
      );
    }
    for (const { id: studentId } of students) {
      const card: AccessRequest[] = [{ action: "join.student", classId, studentId }];
      const one = { classId, studentId, kind: "own" };
      add("POST /api/classes/:classId/students/:studentId/card", one, { needs: card, body: { kind: "own" } });
      add("DELETE /api/classes/:classId/students/:studentId/card/:kind", one, { needs: card, body: {} });
      add("POST /api/classes/:classId/students/:studentId/code", one, { needs: card, body: {} });
      add("DELETE /api/classes/:classId/students/:studentId/code", one, { needs: card, body: {} });
      add("GET /api/classes/:classId/students/:studentId/export", one, {
        needs: [...of("class.export"), { action: "work.see", classId, studentId }],
      });
    }
    for (const user of world.users) {
      add("POST /api/classes/:classId/staff", at, {
        needs: of("class.change"),
        body: { email: emailOf(user), role: "co-teacher" },
        absent: !member(classOrg(classId), user),
      });
      add(
        "DELETE /api/classes/:classId/staff/:userId",
        { classId, userId: user },
        {
          needs: of("people.manage"),
          body: {},
          absent: !staffed(classId, user),
        },
      );
    }
    for (const student of students) {
      add(
        "DELETE /api/classes/:classId/students/:studentId",
        { classId, studentId: student.id },
        {
          needs: of("class.change"),
          body: {},
          absent: !enrolled(classId, student.id),
        },
      );
      add("POST /api/classes/:classId/students", at, {
        needs: [...of("class.change"), { action: "student.enroll", studentId: student.id }],
        mismatch: classOrg(classId) !== student.org,
        body: { students: [{ studentId: student.id }] },
      });
    }
  }
  for (const { id: studentId, org } of students) {
    const at = { studentId };
    add("PATCH /api/students/:studentId", at, {
      needs: [{ action: "profile.change", studentId }],
      body: { name: "New", version: 1 },
    });
    add("DELETE /api/students/:studentId", at, { needs: [{ action: "student.delete", studentId }], body: {} });
    add("GET /api/students/:studentId/case-managers", at, { needs: [{ action: "caselinks.manage", studentId }] });
    add("POST /api/students/:studentId/sign-out", at, { needs: [{ action: "student.signout", studentId }], body: {} });
    for (const user of world.users) {
      add("POST /api/students/:studentId/case-managers", at, {
        needs: [{ action: "profile.change", studentId }],
        body: { email: emailOf(user) },
        absent: !member(org, user),
      });
      add(
        "DELETE /api/students/:studentId/case-managers/:userId",
        { studentId, userId: user },
        {
          needs: [{ action: "caselinks.manage", studentId }],
          body: {},
        },
      );
    }
  }
  for (const organizationId of [...world.orgs, id("noorg")]) {
    add(
      "POST /api/classes",
      {},
      {
        needs: [{ action: "class.create", organizationId }],
        body: { organizationId, name: "New class" },
      },
    );
    add(
      "POST /api/organizations/:organizationId/approval",
      { organizationId },
      {
        needs: [{ action: "approval.confirm", organizationId }],
        body: { version: APPROVAL_VERSION },
      },
    );
    all.push({
      endpoint: "GET /api/invitations",
      method: "GET",
      path: `/api/invitations?organization=${organizationId}`,
      needs: [{ action: "invitations.manage", organizationId }],
    });
  }
  for (const boardId of [...(world.boards ?? []).map((b) => b.id), id("noboard")]) {
    const see: AccessRequest[] = [{ action: "board.see", boardId }];
    const change: AccessRequest[] = [{ action: "board.change", boardId }];
    const at = { boardId, pictureId: PICTURE };
    add("PATCH /api/boards/:boardId", at, { needs: change, body: { name: "New", version: 1 } });
    add("DELETE /api/boards/:boardId", at, { needs: change, body: {} });
    add("GET /api/boards/:boardId/updates", at, { needs: see });
    add("POST /api/boards/:boardId/updates", at, { needs: change, bytes: UPDATE, query: "?id=update-00000002" });
    add("GET /api/boards/:boardId/pictures/:pictureId", at, { needs: see });
    add("POST /api/boards/:boardId/pictures", at, { needs: change, bytes: PNG, query: "?id=picture-0000002" });
  }
  for (const organizationId of [...world.orgs, id("noorg")]) {
    add(
      "POST /api/boards",
      {},
      {
        needs: [{ action: "board.create", organizationId }],
        body: { organizationId, name: "New board" },
      },
    );
  }
  const { assignments, givens, works } = assigned(world);
  for (const organizationId of [...world.orgs, id("noorg")]) {
    add(
      "POST /api/assignments",
      {},
      {
        needs: [{ action: "board.create", organizationId }],
        body: { organizationId, title: "New", questions: QUESTIONS, keys: KEYS },
      },
    );
  }
  const none = { id: id("noassignment"), boardId: id("noboard"), org: "", owner: "" };
  for (const assignment of [...assignments, none]) {
    const at = { assignmentId: assignment.id };
    const see: AccessRequest[] = [{ action: "board.see", boardId: assignment.boardId }];
    const change: AccessRequest[] = [{ action: "board.change", boardId: assignment.boardId }];
    add("GET /api/assignments/:assignmentId", at, { needs: see });
    add("GET /api/assignments/:assignmentId/key", at, { needs: see });
    add("PATCH /api/assignments/:assignmentId", at, {
      needs: change,
      body: { title: "New", settings: {}, questions: QUESTIONS, keys: KEYS, version: 1 },
    });
    add("DELETE /api/assignments/:assignmentId", at, { needs: change, body: {} });
    add("POST /api/assignments/:assignmentId/share", at, { needs: change, body: {} });
    add("DELETE /api/assignments/:assignmentId/share", at, { needs: change, body: {} });
    // The link is the right to read it; who it goes to needs a place of their own for the copy.
    for (const organizationId of [...world.orgs, id("noorg")]) {
      add(
        "POST /api/shared/copy",
        {},
        {
          needs: [{ action: "board.create", organizationId }],
          body: { token: token(assignment.id), organizationId },
          // A link whose maker has left doesn't work.
          absent: !member(assignment.org, assignment.owner),
          variant: assignment.id === none.id ? "no such link" : "",
        },
      );
    }
    const taken = givens.filter((g) => g.assignmentId === assignment.id).map((g) => g.classId);
    add("DELETE /api/assignments/:assignmentId", at, {
      needs: [...change, ...taken.map((classId): AccessRequest => ({ action: "class.delete", classId }))],
      body: { withGiven: true },
      variant: "with what was given",
    });
    for (const classId of classIds) {
      add("POST /api/assignments/:assignmentId/give", at, {
        needs: [...change, { action: "assignments.manage", classId }],
        mismatch: classOrg(classId) !== assignment.org,
        empty: !world.enrollments.some((e) => e.classId === classId && !e.removed),
        body: { classId },
      });
    }
  }
  for (const classId of classIds)
    add("GET /api/classes/:classId/given", { classId }, { needs: [{ action: "class.see", classId }] });
  for (const given of [...givens, { id: id("nogiven"), classId: id("noclass") }]) {
    const { classId } = given;
    const at = { givenId: given.id };
    const manage: AccessRequest[] = [{ action: "assignments.manage", classId }];
    add("GET /api/given/:givenId", at, { needs: [{ action: "class.see", classId }] });
    add("GET /api/given/:givenId/key", at, { needs: [{ action: "answerkey.get", classId }] });
    add("PATCH /api/given/:givenId", at, { needs: manage, body: { released: true } });
    add("DELETE /api/given/:givenId", at, { needs: manage, body: {} });
    add("POST /api/given/:givenId/correct", at, { needs: manage, body: { questions: QUESTIONS, keys: KEYS } });
    for (const student of students) {
      add("POST /api/given/:givenId/students", at, {
        needs: manage,
        body: { studentIds: [student.id] },
        absent: !enrolled(classId, student.id),
      });
    }
  }
  const noWork = { id: id("nowork"), classId: id("noclass"), studentId: id("nostudent") };
  for (const work of [...works, noWork]) {
    const at = { workId: work.id, pictureId: PICTURE };
    const { classId, studentId } = work;
    const see: AccessRequest[] = [{ action: "work.see", classId, studentId }];
    const write: AccessRequest[] = [{ action: "work.write", classId, studentId }];
    const teach: AccessRequest[] = [...see, { action: "assignments.manage", classId }];
    const empty = { entries: [], sentAt: 1 };
    add("GET /api/work/:workId", at, { needs: see, students: true });
    add("POST /api/work/:workId/open", at, { needs: write, students: "only", body: {} });
    add("POST /api/work/:workId/answers", at, { needs: write, students: true, body: empty });
    add("POST /api/work/:workId/hand-in", at, {
      needs: write,
      students: true,
      body: { id: "handin-access-1", round: 1, deviceAt: 1, sentAt: 1 },
    });
    add("GET /api/work/:workId/updates", at, { needs: see, students: true });
    add("POST /api/work/:workId/updates", at, {
      needs: write,
      students: true,
      bytes: UPDATE,
      query: "?id=update-00000003&deviceAt=1&sentAt=1",
    });
    add("GET /api/work/:workId/history", at, { needs: see });
    add("POST /api/work/:workId/pictures", at, {
      needs: write,
      students: true,
      bytes: PNG,
      query: "?id=picture-0000003",
    });
    add("GET /api/work/:workId/pictures/:pictureId", at, { needs: see, students: true });
    add("PUT /api/work/:workId/marks", at, { needs: write, body: { marks: [{ questionId: QUESTION, points: 1 }] } });
    add("POST /api/work/:workId/return", at, { needs: teach, body: {} });
    add("POST /api/work/:workId/accept-late", at, { needs: teach, body: { accept: true } });
  }
  // The class's live screens: staff run them; a student takes part only as themself.
  const joining =
    (classId: string) =>
    (actor: Actor | null): AccessRequest[] =>
      actor?.kind === "student"
        ? [{ action: "live.join", classId, studentId: actor.studentId }]
        : [{ action: "live.run", classId }];
  for (const classId of classIds) {
    const at = { classId };
    const run: AccessRequest[] = [{ action: "live.run", classId }];
    add("GET /api/classes/:classId/live", at, {
      needs: [],
      needsOf: joining(classId),
      students: true,
      headers: { Upgrade: "websocket", Origin: SITE },
    });
    add("POST /api/classes/:classId/live/pause", at, { needs: run, body: { paused: true, words: "" } });
    add("POST /api/classes/:classId/live/tools", at, { needs: run, body: { calculator: false, hints: false } });
    add("POST /api/classes/:classId/live/show", at, { needs: run, body: { shown: null } });
    add("POST /api/classes/:classId/live/question", at, { needs: run, body: { question: null } });
    add("POST /api/classes/:classId/live/clear-stuck", at, { needs: run, body: { studentId: id("student0") } });
    const own = { needs: [], needsOf: joining(classId), students: "only" as const, needsPage: true };
    add("POST /api/classes/:classId/live/stuck", at, { ...own, body: { stuck: true } });
    add("POST /api/classes/:classId/live/answer", at, { ...own, body: { asked: 1, answer: { text: "x" } } });
    // Nothing is shown here, so someone allowed finds nothing too.
    for (const what of ["updates", "answers"]) {
      add(`GET /api/classes/:classId/shown/${what}`, at, {
        needs: [],
        needsOf: joining(classId),
        students: true,
        absent: true,
      });
    }
  }
  for (const { id: studentId } of students) {
    const at = { studentId };
    add("GET /api/students/:studentId/profile", at, { needs: [{ action: "profile.see", studentId }] });
    add("PUT /api/students/:studentId/profile", at, {
      needs: [{ action: "profile.change", studentId }],
      body: { extraTime: 2, hints: false, calculator: true, fewerQuestions: false, version: 0 },
    });
  }
  for (const { id: studentId } of students) {
    const at = { studentId, goalId: goalId(studentId), pointId: pointId(studentId) };
    const see: AccessRequest[] = [{ action: "goals.see", studentId }];
    const add_: AccessRequest[] = [{ action: "goals.add", studentId }];
    const change: AccessRequest[] = [{ action: "goals.change", studentId }];
    add("GET /api/students/:studentId/goals", at, { needs: see });
    add("POST /api/students/:studentId/goal-exports", at, { needs: see, body: {} });
    add("POST /api/students/:studentId/goals", at, { needs: change, body: { body: GOAL } });
    add("PATCH /api/students/:studentId/goals/:goalId", at, { needs: change, body: { body: GOAL, version: 1 } });
    add("POST /api/students/:studentId/goals/:goalId/end", at, { needs: change, body: { version: 1 } });
    add("DELETE /api/students/:studentId/goals/:goalId", at, { needs: change, body: {} });
    const point = { at: 2, body: { value: 2, outOf: 2 } };
    add("POST /api/students/:studentId/goals/:goalId/points", at, { needs: add_, body: point });
    add("PATCH /api/students/:studentId/goals/:goalId/points/:pointId", at, { needs: add_, body: point });
    add("DELETE /api/students/:studentId/goals/:goalId/points/:pointId", at, { needs: add_, body: {} });
    // Another student's goal under this one's address is no goal at all.
    for (const other of students.filter((s) => s.id !== studentId)) {
      const theirs = { studentId, goalId: goalId(other.id), pointId: pointId(other.id) };
      add("PATCH /api/students/:studentId/goals/:goalId/points/:pointId", theirs, {
        needs: add_,
        body: point,
        absent: true,
        variant: "another's",
      });
      add("DELETE /api/students/:studentId/goals/:goalId", theirs, {
        needs: change,
        body: {},
        absent: true,
        variant: "another's",
      });
    }
    for (const given of givens) {
      const mine = works.some((w) => w.givenId === given.id && w.studentId === studentId);
      const link = { givenId: given.id, questionIds: [QUESTION] };
      add("POST /api/students/:studentId/goals/:goalId/links", at, {
        needs: [...change, { action: "work.see", classId: given.classId, studentId }],
        body: link,
        absent: !mine,
        variant: mine ? "" : "not theirs",
      });
      add("DELETE /api/students/:studentId/goals/:goalId/links", at, { needs: change, body: link });
    }
  }
  for (const organizationId of [...world.orgs, id("noorg")]) {
    const needs: AccessRequest[] = [{ action: "teachers.manage", organizationId }];
    add("GET /api/organizations/:organizationId/members", { organizationId }, { needs });
    for (const user of world.users) {
      add(
        "DELETE /api/organizations/:organizationId/members/:userId",
        { organizationId, userId: user },
        { needs, body: {}, absent: !member(organizationId, user) },
      );
    }
  }
  for (const organizationId of [...world.orgs, null]) {
    const needs: AccessRequest[] = [{ action: "invitations.manage", organizationId }];
    add("POST /api/invitations", {}, { needs, body: { email: "new@example.test", organizationId } });
    add(
      "POST /api/invitations/:invitationId/withdraw",
      { invitationId: invitationId(organizationId) },
      {
        needs,
        body: {},
      },
    );
  }
  return all;
}

/** Whether a student of the oracle's world has a class that is active and not over. */
const hasOpenClass = (world: World, studentId: string) =>
  world.enrollments.some((e) => {
    const c = world.classes.find((x) => x.id === e.classId)!;
    const current = c.deleteOn >= TODAY && (c.endsOn ?? TODAY) >= TODAY;
    return e.student === studentId && !e.removed && c.status === "active" && current;
  });

/** Names and ids of classes and students in organizations this person doesn't belong to. */
function foreign(world: World, actor: Actor): string[] {
  const home = new Set(
    actor.kind === "user"
      ? world.members.filter((m) => m.user === actor.userId && !m.removed).map((m) => m.org)
      : world.students.filter((s) => s.id === actor.studentId).map((s) => s.org),
  );
  const { assignments, givens, works } = assigned(world);
  return [
    ...[...assignments, ...givens, ...works].filter((x) => !home.has(x.org)).map((x) => x.id),
    ...world.classes.filter((c) => !home.has(c.org)).flatMap((c) => [c.id, classNameOf(c.id), waiterName(c.id)]),
    ...world.students
      .filter((s) => !home.has(s.org))
      .flatMap((s) => [s.id, studentNameOf(s.id), goalId(s.id), goalText(s.id)]),
    // Nobody else's board, in whichever school.
    ...(world.boards ?? [])
      .filter((b) => !(actor.kind === "user" && b.owner === actor.userId && home.has(b.org)))
      .flatMap((b) => [b.id, boardNameOf(b.id)]),
  ];
}

let addresses = 0;
const browserFor = (actor: Actor | null) => {
  // Each from its own address: copying by a link is limited by address, and these are many.
  const browser = new Browser(mf, `198.51.${100 + Math.floor(addresses / 250)}.${addresses++ % 250}`);
  if (actor) {
    const who = actor.kind === "user" ? actor.userId : actor.studentId;
    browser.cookies.set("__Host-mathcanvas-session", token(who));
  }
  return browser;
};

async function snapshot(): Promise<string> {
  const tables = [
    "organizations",
    "users",
    "organization_members",
    "invitations",
    "approvals",
    "classes",
    "class_staff",
    "students",
    "enrollments",
    "case_links",
    "sessions",
    "access_log",
    "boards",
    "board_pictures",
    "assignments",
    "assignment_keys",
    "assignment_shares",
    "givens",
    "given_keys",
    "works",
    "work_answers",
    "work_handins",
    "work_marks",
    "work_pictures",
    "student_profiles",
    "live_shown",
    "goals",
    "goal_links",
    "goal_points",
  ];
  const results = await db.batch(tables.map((t) => db.prepare(`SELECT * FROM ${t} ORDER BY 1, 2`)));
  return JSON.stringify(results.map((r) => r.results));
}

/** A school where every endpoint has someone who may use it, so that side is exercised every run. */
const [org, other, teacher, aide, outsider, one, two] = [
  "org0",
  "org1",
  "user0",
  "user1",
  "user2",
  "student0",
  "student1",
].map(id) as [string, string, string, string, string, string, string];
const full: World = {
  orgs: [org, other],
  users: [teacher, aide, outsider],
  members: [
    { org, user: teacher, admin: true, removed: false },
    { org, user: aide, admin: false, removed: false },
    { org: other, user: outsider, admin: true, removed: false },
  ],
  personal: [other],
  approvals: [{ org: other, user: outsider, current: true }],
  classes: [
    { id: id("class0"), org, status: "active", endsOn: null, deleteOn: "2027-08-31" },
    { id: id("class1"), org: other, status: "active", endsOn: null, deleteOn: "2027-08-31" },
    // A second class, so a student can be taken out of the first.
    { id: id("class2"), org, status: "active", endsOn: null, deleteOn: "2027-08-31" },
  ],
  staff: [
    { classId: id("class0"), org, user: teacher, role: "teacher", removed: false },
    { classId: id("class0"), org, user: aide, role: "aide", removed: false },
    { classId: id("class1"), org: other, user: outsider, role: "teacher", removed: false },
    { classId: id("class2"), org, user: teacher, role: "teacher", removed: false },
  ],
  students: [
    { id: one, org },
    { id: two, org: other },
  ],
  enrollments: [
    { classId: id("class0"), org, student: one, removed: false },
    { classId: id("class1"), org: other, student: two, removed: false },
    { classId: id("class2"), org, student: one, removed: false },
  ],
  links: [{ org, user: aide, student: one }],
  boards: [
    { id: id("board-teacher"), org, owner: teacher },
    { id: id("board-outsider"), org: other, owner: outsider },
  ],
  owners: [teacher],
};
const fullAssigned = withAssignmentBoards(full);

const schools = worlds({ orgs: 2, users: 3, classes: 2, students: 2 }).map((w) =>
  withAssignmentBoards({ ...w, owners: [w.users[0]!] }),
);

describe("every endpoint, as everyone", () => {
  it("answers a refusal as if there were no such thing, changes nothing, and never crosses organizations", async () => {
    const allowedEndpoints = new Set<string>();
    const refusedEndpoints = new Set<string>();
    await fc.assert(
      fc.asyncProperty(schools, async (world) => {
        const everyone = actors(world).filter(
          (a) =>
            !a ||
            (a.kind === "user" ? world.users.includes(a.userId) : world.students.some((s) => s.id === a.studentId)),
        );
        const allowed: [Actor, Call][] = [];
        const wrong: string[] = [];
        const check = (actor: Actor | null, call: Call, reply: Reply, want: string) => {
          const got = `${reply.status} ${reply.text}`;
          if (got !== want) wrong.push(`${call.method} ${call.path} by ${JSON.stringify(actor)}: ${got}, not ${want}`);
        };

        await fill(world);
        const before = await snapshot();
        const refused: (() => Promise<void>)[] = [];
        for (const actor of everyone) {
          for (const call of calls(world)) {
            const needs = [...call.needs, ...(call.needsOf?.(actor) ?? [])];
            const answers = needs.map((need) => expected(world, actor, need));
            const may =
              actor?.kind === "user"
                ? call.students !== "only"
                : actor?.kind === "student" && !!call.students && hasOpenClass(world, actor.studentId);
            const ok = may && !call.mismatch && answers.every((a) => a.allowed);
            if (ok) {
              allowed.push([actor!, call]);
              continue;
            }
            refusedEndpoints.add(call.endpoint);
            const approval = answers.some((a) => !a.allowed && a.needsApproval);
            // A student with no open class isn't signed in at all.
            const want =
              !actor || (actor.kind === "student" && !hasOpenClass(world, actor.studentId))
                ? '401 {"error":{"code":"signed_out"}}'
                : approval
                  ? '409 {"error":{"code":"approval_needed"}}'
                  : `404 ${NOT_FOUND}`;
            refused.push(async () => check(actor, call, await send(browserFor(actor), call), want));
          }
        }
        // None of them may change anything, so they can be sent many at a time.
        for (let i = 0; i < refused.length; i += 24) await Promise.all(refused.slice(i, i + 24).map((send) => send()));
        expect(wrong.slice(0, 5)).toEqual([]);
        expect(await snapshot()).toBe(before);

        // What is allowed changes things, so each such call starts from the same school.
        // One success of each kind for each person is enough: the rest differ only in which thing is named.
        const tried = new Set<string>();
        let dirty = false;
        for (const [actor, call] of allowed) {
          const kind = `${JSON.stringify(actor)} ${call.endpoint} ${!!call.absent} ${!!call.empty} ${call.variant ?? ""}`;
          if (tried.has(kind)) continue;
          if (dirty) await fill(world);
          dirty = call.method !== "GET";
          const reply = await send(browserFor(actor), call);
          if (call.needsPage) {
            // One opened a few calls ago may still be there.
            if (reply.status !== 200) check(actor, call, reply, '409 {"error":{"code":"conflict"}}');
            allowedEndpoints.add(call.endpoint);
            tried.add(kind);
          } else if (call.empty) {
            check(actor, call, reply, '400 {"error":{"code":"bad_request"}}');
            tried.add(kind);
          } else if (call.absent) {
            check(actor, call, reply, `404 ${NOT_FOUND}`);
            tried.add(kind);
          } else if (reply.status === 404 || reply.status >= 500 || reply.status === 401 || reply.status === 400) {
            wrong.push(`${call.method} ${call.path} by ${JSON.stringify(actor)}: ${reply.status} though allowed`);
          } else if (reply.status < 300) {
            allowedEndpoints.add(call.endpoint);
            tried.add(kind);
          }
          for (const theirs of foreign(world, actor)) {
            if (reply.text.includes(theirs)) wrong.push(`${call.path} gave ${theirs} to ${JSON.stringify(actor)}`);
          }
        }
        // The lists, which name nothing in their address.
        await fill(world);
        for (const actor of everyone) {
          for (const path of ["/api/assignments", "/api/student/work", "/api/student/supports"]) {
            const reply = await browserFor(actor).get(path);
            const theirs = actor ? foreign(world, actor) : [];
            if (theirs.some((t) => reply.text.includes(t))) wrong.push(`${path} gave another school's`);
            const student = actor?.kind === "student" && hasOpenClass(world, actor.studentId);
            const allowedHere = path === "/api/assignments" ? actor?.kind === "user" : student;
            if ((reply.status === 200) !== !!allowedHere) wrong.push(`${path} answered ${actor?.kind} ${reply.status}`);
            if (student && path === "/api/student/work") {
              const mine = assigned(world)
                .works.filter((w) => w.studentId === (actor as { studentId: string }).studentId)
                .filter((w) =>
                  world.enrollments.some((e) => e.classId === w.classId && e.student === w.studentId && !e.removed),
                )
                .filter((w) => dated(world).classes.find((c) => c.id === w.classId)!.deleteOn > "2050")
                .map((w) => w.id)
                .sort();
              const got = (reply.json as { work: { id: string }[] }).work.map((w) => w.id).sort();
              if (JSON.stringify(got) !== JSON.stringify(mine))
                wrong.push(`work list of a student: ${got} not ${mine}`);
            }
          }
        }
        for (const actor of everyone) {
          if (actor?.kind !== "user") continue;
          const reply = await browserFor(actor).get("/api/boards");
          for (const theirs of foreign(world, actor)) {
            if (reply.text.includes(theirs)) wrong.push(`the board list gave ${theirs} to ${actor.userId}`);
          }
        }
        for (const actor of everyone) {
          const reply = await browserFor(actor).get("/api/classes");
          if (actor?.kind === "user") {
            const seen = (reply.json as { classes: { id: string }[] }).classes.map((c) => c.id).sort();
            const may = world.classes
              .filter((c) => expected(world, actor, { action: "class.see", classId: c.id }).allowed)
              .map((c) => c.id)
              .sort();
            if (JSON.stringify(seen) !== JSON.stringify(may)) wrong.push(`class list of ${actor.userId}: ${seen}`);
          } else
            check(
              actor,
              { endpoint: "", method: "GET", path: "/api/classes", needs: [] },
              reply,
              actor && hasOpenClass(world, actor.studentId)
                ? `404 ${NOT_FOUND}`
                : '401 {"error":{"code":"signed_out"}}',
            );
        }
        expect(wrong.slice(0, 5)).toEqual([]);
      }),
      { numRuns: 3, examples: [[fullAssigned]], endOnFailure: true, interruptAfterTimeLimit: 240_000 },
    );
    // Both sides of every endpoint were tried.
    const endpoints = [...new Set(calls(fullAssigned).map((c) => c.endpoint))].sort();
    // What is shown needs something shown first: live.test.ts reads it.
    expect([...allowedEndpoints].sort()).toEqual(endpoints.filter((e) => !e.includes("/shown/")));
    expect([...refusedEndpoints].sort()).toEqual(endpoints);
  }, 300_000);
});
