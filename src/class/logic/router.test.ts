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
];

describe("the class area's addresses", () => {
  it("reads back every address it writes", () => {
    for (const route of routes) expect(parsePath(pathOf(route)), pathOf(route)).toEqual(route);
  });

  it("finds nothing at an address it doesn't have", () => {
    for (const path of ["/class/a/b", "/class/a/people/x", "/class/new/x", "/class/school", "/class/a%20b", "/classes"])
      expect(parsePath(path), path).toEqual({ name: "not-found" });
    expect(parsePath("/class/")).toEqual({ name: "classes" });
  });

  it("knows the reasons a sign-in can fail, and nothing else", () => {
    expect(refusalFrom("?sign-in=not-invited")).toBe("not-invited");
    expect(refusalFrom("?sign-in=<b>")).toBeNull();
    expect(refusalFrom("")).toBeNull();
  });
});
