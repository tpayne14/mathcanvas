import { afterEach, describe, expect, it, vi } from "vitest";
import { createAnswers } from "./work/answers";
import { FakeWork } from "./work/fakeWork";
import { noteStudent } from "../../persistence/studentDevice";
import { refresh, useStudent } from "./student";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

afterEach(() => localStorage.clear());

describe("signing in again", () => {
  it("sends the answers that waited on this device, without holding up the page", async () => {
    const outbox = createAnswers({
      studentId: "stu-1",
      workId: "work-1",
      send: new FakeWork().senders,
      auto: false,
    });
    outbox.add("question-one-1234", { text: "4" }, false);
    outbox.close();
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push(`${init?.method ?? "GET"} ${url}`);
        if (url === "/api/student/me")
          return json({
            student: { id: "stu-1", name: "Maya R." },
            classes: [],
            sharedDevice: false,
            notice: { needed: false, version: "1" },
          });
        if (url === "/api/join/waiting") return json({ error: { code: "not_found" } }, 404);
        // Anything else is refused: only the sending is looked at.
        return json({ error: { code: "internal" } }, 500);
      }),
    );
    await refresh();
    await vi.waitFor(() =>
      expect(calls.some((c) => c.startsWith("POST /api/work/work-1/answers?as=stu-1"))).toBe(true),
    );
    vi.unstubAllGlobals();
  });
});

describe("a sign-in ended elsewhere", () => {
  it("still says so when two parts of the page notice it at once", async () => {
    await noteStudent("stu-1", true, null);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url === "/api/student/me") return json({ error: { code: "signed_out" } }, 401);
        if (url === "/api/join/waiting") return json({ error: { code: "not_found" } }, 404);
        return json({ error: { code: "internal" } }, 500);
      }),
    );
    // The sign-in check looks first and clears the device; the work list's look comes just after.
    await Promise.all([refresh(), refresh()]);
    await refresh();
    expect(useStudent.getState().state).toEqual({ status: "out", teacher: null, ended: true });
    vi.unstubAllGlobals();
  });
});
