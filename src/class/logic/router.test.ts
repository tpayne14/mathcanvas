import { describe, expect, it } from "vitest";
import { parsePath, pathOf, refusalFrom, type Route } from "./router";

const routes: Route[] = [
  { name: "classes" },
  { name: "new-class" },
  { name: "approval", organizationId: "org_1" },
  { name: "approval-document" },
  { name: "students", classId: "abc" },
  { name: "add-students", classId: "abc" },
  { name: "people", classId: "abc" },
  { name: "class-settings", classId: "abc" },
  { name: "joining", classId: "abc" },
  { name: "school", organizationId: "org_1" },
  { name: "invitations" },
  { name: "join" },
  { name: "student-work", workId: "w_1" },
  { name: "boards" },
  { name: "board", boardId: "b1" },
  { name: "assignments" },
  { name: "shared-copy" },
  { name: "assignment", assignmentId: "a1" },
  { name: "assignment-form", assignmentId: "a1" },
  { name: "assignment-settings", assignmentId: "a1" },
  { name: "assignment-give", assignmentId: "a1" },
  { name: "work", classId: "abc" },
  { name: "marking", classId: "abc", workId: "w_1" },
  { name: "work-board", classId: "abc", workId: "w_1" },
  { name: "work-replay", classId: "abc", workId: "w_1" },
  { name: "goals", classId: "abc" },
  { name: "goal", classId: "abc", studentId: "s_1", goalId: "g_1" },
  { name: "report", classId: "abc", studentId: "s_1", goalId: "g_1" },
];

describe("the class area's addresses", () => {
  it("reads back every address it writes", () => {
    for (const route of routes) expect(parsePath(pathOf(route)), pathOf(route)).toEqual(route);
  });

  it("finds nothing at an address it doesn't have", () => {
    for (const path of [
      "/class/a/b",
      "/class/a/people/x",
      "/class/new/x",
      "/class/school",
      "/class/a%20b",
      "/classes",
      "/class/assignment",
      "/class/copy/x",
      "/class/copy/x/y",
      "/class/assignment/a1/keys",
      "/join/work",
      "/join/work/w1/x",
      "/join/work/a%20b",
      "/join/other",
      "/class/abc/work/w1/x",
      "/class/abc/work/w1/replay/x",
      "/class/abc/work/w1/constructor",
      "/class/abc/work/w1/board/x",
      "/class/boards/work/w1/board",
      "/class/abc/work/a%20b",
      "/class/boards/work/w1",
      "/class/abc/people/w1",
      "/class/abc/goals/s1",
      "/class/abc/goals/s1/g1/x",
      "/class/abc/goals/s1/g1/report/x",
      "/class/boards/goals/s1/g1",
      "/class/abc/goals/s1/a%20b",
    ])
      expect(parsePath(path), path).toEqual({ name: "not-found" });
    expect(parsePath("/class/")).toEqual({ name: "classes" });
  });

  it("keeps a student's work under /join", () => {
    expect(pathOf({ name: "student-work", workId: "w1" })).toBe("/join/work/w1");
    expect(parsePath("/join/work/w1/")).toEqual({ name: "student-work", workId: "w1" });
    expect(parsePath("/class/work/w1")).toEqual({ name: "not-found" });
  });

  it("knows the reasons a sign-in can fail, and nothing else", () => {
    expect(refusalFrom("?sign-in=not-invited")).toBe("not-invited");
    expect(refusalFrom("?sign-in=<b>")).toBeNull();
    expect(refusalFrom("")).toBeNull();
  });
});
