import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiFailure, call, fetchText, onSignedOut } from "./api";
import { startFailure } from "./session";

const answer = (status: number, body: string, type = "application/json") =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(body, { status, headers: { "Content-Type": type } })),
  );

const failure = async (promise: Promise<unknown>) =>
  promise.then(
    () => "none",
    (error) => (error as ApiFailure).code,
  );
const same = (value: unknown) => value;

afterEach(() => vi.unstubAllGlobals());

describe("calling the server", () => {
  it("tells the ways a request can fail apart", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))),
    );
    expect(await failure(call("GET", "classes", same))).toBe("offline");
    answer(404, '{"error":{"code":"not_found"}}');
    expect(await failure(call("GET", "classes", same))).toBe("not_found");
    answer(404, "<!doctype html>", "text/html");
    expect(await failure(call("GET", "classes", same))).toBe("unavailable");
    answer(200, "<!doctype html>", "text/html");
    expect(await failure(call("GET", "classes", same))).toBe("unavailable");
    answer(502, "bad gateway", "text/plain");
    expect(await failure(call("GET", "classes", same))).toBe("bad_response");
    answer(409, '{"error":{"code":"conflict"}}');
    expect(await failure(call("GET", "classes", same))).toBe("conflict");
    answer(400, '{"error":{"code":"something else"}}');
    expect(await failure(call("GET", "classes", same))).toBe("bad_response");
  });

  it("refuses an answer that doesn't pass its check", async () => {
    answer(200, "{}");
    expect(
      await failure(
        call("GET", "classes", () => {
          throw new Error("no");
        }),
      ),
    ).toBe("bad_response");
    answer(200, "not json");
    expect(await failure(call("GET", "classes", same))).toBe("bad_response");
  });

  it("sends changing requests as JSON, and reading ones with no body", async () => {
    const fetched = vi.fn(async () => Response.json({ ok: 1 }));
    vi.stubGlobal("fetch", fetched);
    await call("GET", "classes", same);
    await call("DELETE", "classes/a", same);
    const [read, change] = fetched.mock.calls as unknown as [string, RequestInit][];
    expect(read![0]).toBe("/api/classes");
    expect(read![1].body).toBeUndefined();
    expect(change![1]).toMatchObject({ method: "DELETE", body: "{}", headers: { "Content-Type": "application/json" } });
  });

  it("says when the session is over, whatever asked", async () => {
    const heard = vi.fn();
    const stop = onSignedOut(heard);
    answer(401, '{"error":{"code":"signed_out"}}');
    expect(await failure(fetchText("classes/a/export", "text/csv"))).toBe("signed_out");
    expect(heard).toHaveBeenCalledOnce();
    stop();
  });

  it("takes 'no such thing' at the start to mean there is no server", () => {
    expect(startFailure("not_found")).toEqual({ status: "unavailable" });
    expect(startFailure("unavailable")).toEqual({ status: "unavailable" });
    expect(startFailure("offline")).toEqual({ status: "failed", failure: "offline" });
  });
});
