import { describe, expect, it } from "vitest";
import {
  parseCaseManagers,
  parseClass,
  parseInvitations,
  parseMatches,
  parseMe,
  parseMembers,
  parseProviders,
  parseStaffList,
  parseStatus,
  parseStudents,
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
