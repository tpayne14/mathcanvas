import { describe, expect, it } from "vitest";
import type { ClassBody } from "../../../shared/classes";
import { ApiFailure } from "./api";
import { save } from "./changes";
import { checkForm } from "./classForm";
import { keptDraft, placesForClasses } from "./newClass";
import { isOpen, may, todayFor } from "./permissions";
import { readRoster, sendable, toAdd, type Candidate } from "./roster";

const cls = (over: Partial<ClassBody> = {}): ClassBody => ({
  id: "c",
  organizationId: "o",
  name: "Algebra 1",
  status: "active",
  startsOn: null,
  endsOn: null,
  deleteOn: "2027-08-31",
  role: "teacher",
  version: 1,
  ...over,
});
const NOW = Date.parse("2027-03-15T20:00:00Z");

describe("saving a change made from a version", () => {
  const conflict = () => Promise.reject(new ApiFailure("conflict"));

  it("shows what is there now when someone changed it first, and saves nothing over it", async () => {
    expect(await save(conflict, async () => "theirs")).toEqual({ kind: "changed-elsewhere", now: "theirs" });
    expect(await save(conflict, async () => null)).toEqual({ kind: "changed-elsewhere", now: null });
  });

  it("passes other failures on, the reload's too", async () => {
    const offline = () => Promise.reject(new ApiFailure("offline"));
    expect(await save(offline, async () => "x")).toEqual({ kind: "failed", failure: "offline" });
    expect(await save(conflict, offline)).toEqual({ kind: "failed", failure: "offline" });
    expect(await save(async () => 2, offline)).toEqual({ kind: "saved", value: 2 });
  });
});

describe("a class's name and dates", () => {
  it("are checked before they are sent", () => {
    expect(checkForm({ name: "  ", startsOn: "", endsOn: "" })).toEqual({ problem: "no-name" });
    expect(checkForm({ name: "x".repeat(201), startsOn: "", endsOn: "" })).toEqual({ problem: "name-too-long" });
    expect(checkForm({ name: "A", startsOn: "2027-02-02", endsOn: "2027-02-01" })).toEqual({
      problem: "dates-backwards",
    });
    expect(checkForm({ name: " A ", startsOn: "", endsOn: "2027-02-01" })).toEqual({
      details: { name: "A", startsOn: null, endsOn: "2027-02-01" },
    });
  });
});

describe("what is offered", () => {
  it("follows the role, and ends with the class", () => {
    const offered = (c: Parameters<typeof may>[0]) => may(c, NOW);
    const all = { change: true, manage: true, live: true, mark: true, goalsChange: true, goalsAdd: true };
    expect(offered(cls())).toEqual(all);
    // An aide records data but sets no goals; a case manager does both, and nothing else here.
    const aide = { ...all, change: false, manage: false, goalsChange: false };
    expect(offered(cls({ role: "aide" }))).toEqual(aide);
    const caseManager = { ...aide, live: false, mark: false, goalsChange: true };
    expect(offered(cls({ role: null }))).toEqual(caseManager);
    expect(offered(cls({ status: "ended" }))).toEqual({
      ...all,
      change: false,
      live: false,
      mark: false,
      goalsChange: false,
      goalsAdd: false,
    });
    expect(isOpen(cls({ endsOn: todayFor(NOW) }), NOW)).toBe(true);
    expect(isOpen(cls({ endsOn: "2027-03-14" }), NOW)).toBe(false);
    expect(isOpen(cls({ deleteOn: "2027-03-14" }), NOW)).toBe(false);
  });

  it("makes classes only in schools and one's own space", () => {
    const organizations = [
      { id: "s", name: "S", kind: "school" as const, admin: false },
      { id: "mine", name: "M", kind: "individual" as const, admin: true },
      { id: "other", name: "O", kind: "individual" as const, admin: false },
    ];
    const me = { user: { id: "u", name: "U", email: "u@example.test", owner: false }, organizations };
    expect(placesForClasses(me).map((o) => o.id)).toEqual(["s", "mine"]);
    expect(keptDraft("s")).toBeNull();
  });
});

describe("a list of students", () => {
  it("is only sent when every line could be read", () => {
    expect(sendable(readRoster("Maya R.\nSam T."))).toBe(true);
    expect(sendable(readRoster(""))).toBe(false);
    expect(sendable(readRoster('"Maya'))).toBe(false);
    expect(sendable(readRoster("x".repeat(90)))).toBe(false);
  });

  it("adds a student one already teaches once, and never without being asked", () => {
    const candidate = (name: string, sameAs: string | null): Candidate => ({
      name,
      duplicate: false,
      matches: ["s1"],
      sameAs,
    });
    expect(toAdd([candidate("Maya R.", "s1"), candidate("Maya R.", "s1"), candidate("Sam T.", null)])).toEqual([
      { studentId: "s1" },
      { name: "Maya R." },
      { name: "Sam T." },
    ]);
  });
});
