import { describe, expect, it } from "vitest";
import type { StudentWorkBody } from "./work";
import {
  parseAssignment,
  parseAssignments,
  parseGivenList,
  parseKeys,
  parseCaseManagers,
  parseClassCodeOpen,
  parseJoins,
  parseClass,
  parseInvitations,
  parseMatches,
  parseMe,
  parseMembers,
  parseProviders,
  parseStaffList,
  parseStudentMe,
  parseStudentWork,
  parseStudentWorkList,
  parseSupports,
  parseStatus,
  parseStudents,
  parseWaiting,
  parseWaitingAnswer,
} from "./replies";

const klass = {
  id: "c",
  organizationId: "o",
  name: "Algebra 1",
  status: "active",
  startsOn: null,
  endsOn: "2027-06-10",
  deleteOn: "2027-08-31",
  role: null,
  version: 2,
};

describe("what the server answers", () => {
  it("is taken as it should be, without anything more", () => {
    expect(parseClass({ ...klass, extra: 1 })).toEqual(klass);
    expect(parseStudents({ students: [{ id: "s", name: "Maya R.", version: 1 }] }).students).toHaveLength(1);
    expect(parseStatus({ status: "ok" })).toEqual({ status: "ok" });
    expect(parseProviders({ providers: [{ id: "google", name: "Google" }] }).providers[0]!.name).toBe("Google");
    expect(parseProviders({ providers: [], testSite: true }).testSite).toBe(true);
    for (const testSite of [false, "on", 1, undefined])
      expect(parseProviders({ providers: [], testSite })).not.toHaveProperty("testSite");
    expect(parseMatches({ matches: [{ name: "M", students: [{ id: "s", name: "M" }] }] }).matches).toEqual([
      { name: "M", students: [{ id: "s" }] },
    ]);
  });

  it("is refused when any part is wrong", () => {
    const wrong: [(value: unknown) => unknown, unknown][] = [
      [parseClass, { ...klass, version: "2" }],
      [parseClass, { ...klass, status: "open" }],
      [parseClass, { ...klass, role: "admin" }],
      [parseClass, { ...klass, endsOn: undefined }],
      [parseStatus, { status: "no" }],
      [parseStudents, { students: {} }],
      [parseMe, { user: { id: "u" }, organizations: [] }],
      [parseStaffList, { staff: [{ userId: "u", name: "n", email: "e", role: "owner" }] }],
      [parseMembers, { members: [{ userId: "u", name: "n", email: "e" }] }],
      [parseCaseManagers, { caseManagers: [null] }],
      [parseInvitations, { invitations: [{ id: "i", email: "e", organizationId: 1, admin: true, expiresAt: 1 }] }],
    ];
    for (const [parse, value] of wrong) expect(() => parse(value), JSON.stringify(value)).toThrow();
  });
});

describe("what the server answers about joining", () => {
  const me = {
    student: { id: "s", name: "Maya R." },
    classes: [{ id: "c", name: "Algebra 1" }],
    sharedDevice: true,
    notice: { needed: false, version: "v" },
  };

  it("is taken as it should be", () => {
    expect(parseStudentMe(me)).toEqual(me);
    expect(parseClassCodeOpen({ open: null })).toEqual({ open: null });
    expect(parseJoins({ joins: [{ studentId: "s", name: "M", joinedAt: null, way: null }] }).joins).toHaveLength(1);
    expect(parseWaiting({ waiting: [{ id: "r", name: "M", studentId: null, askedAt: 1 }] }).waiting).toHaveLength(1);
  });

  it("is refused when any part is wrong", () => {
    expect(() => parseStudentMe({ ...me, sharedDevice: "yes" })).toThrow();
    expect(() => parseStudentMe({ ...me, classes: undefined })).toThrow();
    expect(() => parseWaitingAnswer({ status: "maybe" })).toThrow();
    expect(() => parseJoins({ joins: [{ studentId: "s", name: "M", joinedAt: 1, way: "magic" }] })).toThrow();
  });
});

describe("assignments and what was given", () => {
  const settings = { check: "later" };
  const question = { id: "question-one-1234", type: "number", prompt: "2 + 2", points: null };
  const body = {
    id: "a1",
    organizationId: "o1",
    boardId: "b1",
    title: "Lines",
    settings,
    questions: [question],
    version: 2,
    createdAt: 1,
    updatedAt: 2,
  };

  it("reads an assignment, its questions checked as the server checks them", () => {
    expect(parseAssignment(body)).toMatchObject({ settings: { check: "later", tries: null }, given: [] });
    expect(() => parseAssignment({ ...body, questions: [{ ...question, type: "riddle" }] })).toThrow();
    expect(() => parseKeys(parseAssignment(body).questions, { keys: {} })).toThrow();
    expect(parseKeys(parseAssignment(body).questions, { keys: { [question.id]: { answer: "4" } } })).toHaveProperty(
      question.id,
    );
  });

  it("refuses a list or a given work that isn't what was asked for", () => {
    expect(() => parseGivenList({ given: [{ id: "g1" }] })).toThrow();
    expect(() => parseAssignments({ assignments: {} })).toThrow();
  });
});

describe("a student's work", () => {
  const question = { id: "question-one-1234", type: "number", prompt: "2 + 2", points: 2 };
  const settings = { check: "later" };
  // The shape server/src/work.ts `studentView` returns (that function is typed as this).
  const held: StudentWorkBody = {
    id: "w1",
    title: "Lines",
    status: "started",
    settings: parseAssignment({
      id: "a",
      organizationId: "o",
      boardId: "b",
      title: "t",
      settings,
      questions: [question],
      version: 1,
      createdAt: 1,
      updatedAt: 1,
    }).settings,
    questions: [{ id: question.id, type: "number", prompt: "2 + 2", points: 2 }],
    answers: { [question.id]: { text: "4" } },
    triesUsed: { [question.id]: 1 },
    notCounted: { e2: "after_hand_in" },
    round: 1,
    handedInAt: null,
    locked: false,
    timeLeft: 120_000,
    key: "held",
    mark: null,
    teacher: {},
  };
  const known: typeof held = {
    ...held,
    key: {
      keys: { [question.id]: { answer: "4", form: "equal", tolerance: 0 } },
      results: {
        [question.id]: {
          verdict: "right",
          share: 1,
          answer: { text: "4" },
          entryId: "e1",
          triesUsed: 1,
          notCounted: { e2: "after_hand_in" },
        },
      },
    },
    mark: { done: true, points: 2, outOf: 2, needsLook: false },
    teacher: { [question.id]: { done: true, points: 2, comment: "Good", by: "u1", at: 5 } },
  };

  it("reads the list", () => {
    const item = { id: "w1", title: "Lines", due: null, test: { minutes: 45 }, status: "started", mark: null };
    expect(parseStudentWorkList({ work: [item] })).toEqual([item]);
    const done = { ...item, due: 5, test: null, mark: { done: true, points: 1, outOf: 2, needsLook: false } };
    expect(parseStudentWorkList({ work: [done] })).toEqual([done]);
    expect(parseStudentWorkList({ work: [] })).toEqual([]);
  });

  it("reads a view as the server builds it, held back or known, with what it names back", () => {
    expect(parseStudentWork(held)).toEqual(held);
    expect(parseStudentWork(known)).toEqual(known);
    expect(parseStudentWork({ ...held, unknown: ["e9"] }).unknown).toEqual(["e9"]);
    expect(parseStudentWork(held)).not.toHaveProperty("unknown");
  });

  it("reads the supports", () => {
    expect(parseSupports({ extraTime: 1.5, hints: true, calculator: false })).toEqual({
      extraTime: 1.5,
      hints: true,
      calculator: false,
    });
  });

  it("is refused when any part is wrong", () => {
    expect(() => parseStudentWorkList({ work: [{ id: "w1" }] })).toThrow();
    expect(() =>
      parseStudentWorkList({ work: [{ id: "w", title: "t", due: null, test: null, status: "late", mark: null }] }),
    ).toThrow();
    expect(() => parseStudentWorkList({})).toThrow();
    expect(() => parseStudentWork({ ...held, status: "gone" })).toThrow();
    expect(() => parseStudentWork({ ...held, locked: "no" })).toThrow();
    expect(() => parseStudentWork({ ...held, answers: { [question.id]: { text: 4 } } })).toThrow();
    expect(() => parseStudentWork({ ...held, key: "open" })).toThrow();
    expect(() => parseStudentWork({ ...held, key: { keys: {}, results: {} } })).toThrow();
    expect(() => parseStudentWork({ ...held, timeLeft: -1 })).toThrow();
    expect(() => parseStudentWork({ ...held, notCounted: { e: "because" } })).toThrow();
    expect(() => parseStudentWork({ ...held, unknown: "e9" })).toThrow();
    expect(() => parseSupports({ extraTime: 9, hints: true, calculator: true })).toThrow();
    expect(() => parseSupports({ extraTime: 1, hints: "yes", calculator: true })).toThrow();
  });
});
