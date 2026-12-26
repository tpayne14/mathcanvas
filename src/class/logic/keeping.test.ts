import { afterEach, describe, expect, it, vi } from "vitest";
import type { MeBody } from "../../../shared/auth";
import { parseAccessLog, parseMe, parseOrganizationLicenses } from "../../../shared/replies";
import { ApiFailure } from "./api";
import { api } from "./endpoints";
import { deletionWarning, readOnly } from "./keeping";
import { deleteAccount, useSession } from "./session";

const me: MeBody = {
  user: { id: "u", name: "Tess", email: "t@example.test", owner: false },
  organizations: [
    { id: "a", name: "A", kind: "school", admin: false, license: { live: true, until: "2028-06-30" } },
    { id: "b", name: "B", kind: "individual", admin: true, license: { live: false, until: null } },
  ],
  deletions: [
    { classId: "later", name: "Geometry", deleteOn: "2028-08-31" },
    { classId: "c", name: "Algebra", deleteOn: "2027-08-31" },
  ],
};

/** A server that answers each address from `replies`, and records what was asked. */
function server(replies: Record<string, [number, unknown]>) {
  const asked: string[] = [];
  vi.stubGlobal("fetch", async (address: string, init: RequestInit) => {
    asked.push(`${init.method} ${address}`);
    const [status, body] = replies[address] ?? [404, { error: { code: "not_found" } }];
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  });
  return asked;
}

afterEach(() => vi.unstubAllGlobals());

describe("licenses and keeping on the device", () => {
  it("says whose classes are read-only", () => {
    expect([readOnly(me, "a"), readOnly(me, "b"), readOnly(me, "nowhere")]).toEqual([false, true, false]);
    // Nothing said (remembered from before): not taken to be read-only.
    expect(readOnly({ ...me, organizations: [{ id: "a", name: "A", kind: "school", admin: false }] }, "a")).toBe(false);
  });

  it("warns of the classes that go next, and more urgently in the last week", () => {
    const first = deletionWarning(me, new Date(2027, 7, 1, 12));
    expect(first).toMatchObject({ deleteOn: "2027-08-31", daysLeft: 30, lastWeek: false });
    expect(first!.classes.map((c) => c.classId)).toEqual(["c"]);
    expect(deletionWarning(me, new Date(2027, 7, 23))).toMatchObject({ daysLeft: 8, lastWeek: false });
    expect(deletionWarning(me, new Date(2027, 7, 24))).toMatchObject({ daysLeft: 7, lastWeek: true });
    expect(deletionWarning(me, new Date(2027, 8, 1))).toMatchObject({ daysLeft: 0 });
    expect(deletionWarning({ ...me, deletions: [] })).toBeNull();
  });

  it("takes the server's answers, and refuses any that are wrong", () => {
    expect(parseMe(me)).toEqual(me);
    const licenses = {
      live: true,
      until: "2028-06-30",
      licenses: [{ id: "l", startsOn: "2027-07-01", endsOn: "2028-06-30", endedAt: null }],
    };
    expect(parseOrganizationLicenses(licenses)).toEqual(licenses);
    const log = {
      lines: [
        {
          id: "x",
          at: 1,
          actor: { kind: "deleted", name: null },
          action: "open_work",
          target: { kind: "student", name: "Maya R." },
          classId: "c",
        },
      ],
      next: "1.x",
    };
    expect(parseAccessLog(log)).toEqual(log);
    expect(() => parseAccessLog({ ...log, lines: [{ ...log.lines[0], action: "peek" }] })).toThrow();
    expect(() => parseOrganizationLicenses({ ...licenses, live: "yes" })).toThrow();
    expect(() => parseMe({ ...me, deletions: [{ classId: "c" }] })).toThrow();
  });

  it("asks at the server's addresses", async () => {
    const asked = server({});
    await Promise.all(
      [
        api.licenses("o"),
        api.allLicenses(),
        api.addLicense("o", { startsOn: "2027-07-01", endsOn: "2028-06-30", note: "" }),
        api.changeLicense("o", "l", { startsOn: "2027-07-01", endsOn: "2028-06-30", note: "" }),
        api.endLicense("o", "l"),
        api.reopenClass("c", 2),
        api.classAccessLog("c"),
        api.organizationAccessLog("o", "12.ab"),
      ].map((call) => call.catch(() => {})),
    );
    expect(asked).toEqual([
      "GET /api/organizations/o/licenses",
      "GET /api/licenses",
      "POST /api/organizations/o/licenses",
      "PATCH /api/organizations/o/licenses/l",
      "POST /api/organizations/o/licenses/l/end",
      "POST /api/classes/c/reopen",
      "GET /api/classes/c/access-log",
      "GET /api/organizations/o/access-log?before=12.ab",
    ]);
  });

  it("stays signed in when deleting the account is refused, and signs out when it is done", async () => {
    useSession.setState({ session: { status: "signed-in", me } });
    server({ "/api/me": [409, { error: { code: "last_teacher" } }] });
    await expect(deleteAccount()).rejects.toEqual(new ApiFailure("last_teacher"));
    expect(useSession.getState().session.status).toBe("signed-in");

    const asked = server({ "/api/me": [200, { status: "ok" }], "/api/auth/providers": [200, { providers: [] }] });
    await deleteAccount();
    expect(asked[0]).toBe("DELETE /api/me");
    expect(useSession.getState().session.status).toBe("signed-out");
  });
});
