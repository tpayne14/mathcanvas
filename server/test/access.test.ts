// The access rules on their own (docs/phase3-plan.md, section 3). access.d1.test.ts runs them over a real database.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { decide, type AccessRequest, type Actor, type Facts } from "../src/access/rules";
import { todayFor } from "../src/access/dates";
import { actors, expected, factsFromWorld, NOW, requests, TODAY, worlds, type World } from "./world";

const size = { orgs: 2, users: 4, classes: 4, students: 4 };

function everything(world: World, check: (actor: Actor | null, request: AccessRequest) => void) {
  const all = requests(world);
  for (const actor of actors(world)) for (const request of all) check(actor, request);
}

const EVERY_GRANT = [
  "student live.join",
  "student roster.see",
  "student work.see",
  "student work.write",
  "user answerkey.get",
  "user approval.confirm",
  "user assignments.manage",
  "user board.change",
  "user board.create",
  "user board.see",
  "user caselinks.manage",
  "user class.change",
  "user class.create",
  "user class.delete",
  "user class.export",
  "user class.reopen",
  "user class.see",
  "user goals.add",
  "user goals.change",
  "user goals.see",
  "user invitations.manage",
  "user join.manage",
  "user join.student",
  "user license.grant",
  "user license.manage",
  "user live.run",
  "user log.organization",
  "user log.see",
  "user people.manage",
  "user profile.change",
  "user profile.see",
  "user roster.see",
  "user student.delete",
  "user student.enroll",
  "user student.signout",
  "user teachers.manage",
  "user work.see",
  "user work.write",
  "user work.write recorded",
];

const decisionFor = (world: World, actor: Actor | null, request: AccessRequest) =>
  decide(actor, request, actor && factsFromWorld(world, actor, request));

/** The organizations someone belongs to now. */
function homes(world: World, actor: Actor): string[] {
  return actor.kind === "user"
    ? world.members.filter((m) => m.user === actor.userId && !m.removed).map((m) => m.org)
    : world.students.filter((s) => s.id === actor.studentId).map((s) => s.org);
}

const describeFailure = (actor: Actor | null, request: AccessRequest) => JSON.stringify({ actor, request });

describe("access rules", () => {
  it("answers every request as the table says, for everyone", () => {
    const granted = new Set<string>();
    fc.assert(
      fc.property(worlds(size), (world) => {
        everything(world, (actor, request) => {
          const got = decisionFor(world, actor, request);
          const want = expected(world, actor, request);
          if (got.allowed) granted.add(`${actor!.kind} ${request.action}${got.recorded ? " recorded" : ""}`);
          if (JSON.stringify(got) !== JSON.stringify(want))
            throw new Error(`${describeFailure(actor, request)}: ${JSON.stringify(got)}`);
        });
      }),
      { numRuns: 150 },
    );
    // Agreeing means something only if every row of the table was let through somewhere.
    expect([...granted].sort()).toEqual(EVERY_GRANT);
  });

  it("never crosses an organization, never lets a student reach another, and keeps admins out of work", () => {
    fc.assert(
      fc.property(worlds(size), (world) => {
        everything(world, (actor, request) => {
          if (!decisionFor(world, actor, request).allowed) return;
          const fail = (what: string) => {
            throw new Error(`${what}: ${describeFailure(actor, request)}`);
          };
          if (!actor) return fail("nobody was let in");
          // Inviting and licensing are what the app's owner can do anywhere.
          if (request.action === "license.grant") {
            if (!(actor.kind === "user" && world.owners.includes(actor.userId)))
              fail("licensed without being the owner");
            return;
          }
          if (request.action === "invitations.manage") {
            const owner = actor.kind === "user" && world.owners.includes(actor.userId);
            const admin = world.members.some(
              (m) => actor.kind === "user" && m.user === actor.userId && m.org === request.organizationId && m.admin,
            );
            if (!owner && !admin) fail("invited without being the owner or an admin");
            return;
          }
          const touched = [
            ...("classId" in request ? [world.classes.find((c) => c.id === request.classId)!.org] : []),
            ...("studentId" in request ? [world.students.find((s) => s.id === request.studentId)!.org] : []),
            ...("organizationId" in request ? [request.organizationId!] : []),
            ...("boardId" in request ? [world.boards!.find((b) => b.id === request.boardId)!.org] : []),
          ];
          if (new Set(touched).size !== 1 || !homes(world, actor).includes(touched[0]!)) fail("crossed organizations");
          if (actor.kind === "student" && !("studentId" in request && request.studentId === actor.studentId))
            fail("a student reached beyond themself");
          if ("boardId" in request) {
            const mine = world.boards!.some(
              (b) => b.id === request.boardId && actor.kind === "user" && b.owner === actor.userId,
            );
            if (!mine) fail("reached a board that isn't theirs");
            return;
          }
          if (actor.kind === "user" && !("organizationId" in request)) {
            const teaches = world.staff.some((s) => s.user === actor.userId && !s.removed);
            const links = world.links.some((l) => l.user === actor.userId);
            if (!teaches && !links) fail("someone with no class and no linked student got in");
          }
        });
      }),
      { numRuns: 100 },
    );
  });

  // The facts are the loader's job, but the rules must not trust that they belong together.
  it("refuses facts that don't match the request", () => {
    const actor: Actor = { kind: "user", userId: "u" };
    const facts: Facts = {
      today: TODAY,
      organizationId: "o",
      organizationKind: null,
      approved: false,
      owner: false,
      membership: { organizationId: "o", admin: true },
      self: null,
      student: { studentId: "s", organizationId: "o", caseLinked: true },
      board: null,
      classes: [
        {
          classId: "c",
          organizationId: "o",
          status: "active",
          endsOn: null,
          deleteOn: "2027-08-31",
          staffRole: "teacher",
          studentEnrolled: true,
          caseLinked: false,
        },
      ],
    };
    const work: AccessRequest = { action: "work.see", classId: "c", studentId: "s" };
    expect(decide(actor, work, facts)).toEqual({ allowed: true, recorded: false });
    expect(decide(actor, { ...work, classId: "other" }, facts)).toEqual({ allowed: false });
    expect(decide(actor, { ...work, studentId: "other" }, facts)).toEqual({ allowed: false });
    expect(decide(actor, work, { ...facts, membership: { organizationId: "p", admin: true } })).toEqual({
      allowed: false,
    });
    expect(decide(actor, work, { ...facts, classes: [{ ...facts.classes[0]!, organizationId: "p" }] })).toEqual({
      allowed: false,
    });
    expect(decide(actor, work, { ...facts, student: { ...facts.student!, organizationId: "p" } })).toEqual({
      allowed: false,
    });
    expect(decide(actor, { action: "license.manage", organizationId: "p" }, facts)).toEqual({ allowed: false });
    expect(decide(actor, { action: "delete.everything" } as unknown as AccessRequest, facts)).toEqual({
      allowed: false,
    });
    expect(decide(null, work, facts)).toEqual({ allowed: false });
    expect(decide(actor, work, null)).toEqual({ allowed: false });
  });

  // Cases the made-up schools only reach now and then, written out.
  it("handles several roles, removal, ended classes and a case manager with no class", () => {
    const [org, teacher, aide, manager, one, two] = ["o", "t", "a", "m", "s1", "s2"];
    const world: World = {
      orgs: [org!],
      users: [teacher!, aide!, manager!],
      members: [teacher!, aide!, manager!].map((user) => ({
        org: org!,
        user,
        admin: user === teacher,
        removed: false,
      })),
      classes: [
        { id: "now", org: org!, status: "active", endsOn: null, deleteOn: "2027-08-31" },
        { id: "done", org: org!, status: "ended", endsOn: null, deleteOn: "2027-08-31" },
      ],
      staff: [
        { classId: "now", org: org!, user: teacher!, role: "teacher", removed: false },
        { classId: "done", org: org!, user: teacher!, role: "teacher", removed: false },
        { classId: "now", org: org!, user: aide!, role: "aide", removed: false },
        { classId: "done", org: org!, user: aide!, role: "teacher", removed: true },
      ],
      students: [one!, two!].map((student) => ({ id: student, org: org! })),
      enrollments: [
        { classId: "now", org: org!, student: one!, removed: false },
        { classId: "done", org: org!, student: one!, removed: false },
      ],
      links: [{ org: org!, user: manager!, student: two! }],
      owners: [],
    };
    const as = (userId: string, request: AccessRequest) =>
      decisionFor(world, { kind: "user", userId }, request).allowed;
    expect(as(teacher!, { action: "teachers.manage", organizationId: org! })).toBe(true);
    expect(as(teacher!, { action: "class.change", classId: "now" })).toBe(true);
    expect(as(teacher!, { action: "class.change", classId: "done" })).toBe(false);
    expect(as(teacher!, { action: "work.see", classId: "done", studentId: one! })).toBe(true);
    expect(as(aide!, { action: "work.see", classId: "done", studentId: one! })).toBe(false);
    expect(
      decisionFor(
        world,
        { kind: "user", userId: aide! },
        {
          action: "work.write",
          classId: "now",
          studentId: one!,
        },
      ),
    ).toEqual({ allowed: true, recorded: true });
    // The teacher isn't the second student's teacher, admin or not.
    expect(as(teacher!, { action: "goals.see", studentId: two! })).toBe(false);
    expect(as(manager!, { action: "goals.add", studentId: two! })).toBe(true);
    expect(as(manager!, { action: "goals.see", studentId: one! })).toBe(false);
    expect(as(manager!, { action: "answerkey.get", classId: "now" })).toBe(false);
  });

  it("counts the day in the westernmost US states", () => {
    expect(todayFor(NOW)).toBe(TODAY);
    expect(todayFor(Date.parse("2027-03-16T09:59:00Z"))).toBe(TODAY);
    expect(todayFor(Date.parse("2027-03-16T10:00:00Z"))).toBe("2027-03-16");
  });
});
