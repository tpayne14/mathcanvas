// The bundle that would be deployed, run in workerd (docs/phase3-plan.md, section 2: no test shortcut can ship).
import path from "node:path";
import type { Miniflare } from "miniflare";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bundleWorker, type Bundle } from "./build";
import { startWorker } from "./d1";

const SITE = "http://api.test";
let deployed: Bundle;
let testing: Bundle;
let mf: Miniflare;
let testMf: Miniflare;
let db: D1Database;

beforeAll(async () => {
  [deployed, testing] = await Promise.all([bundleWorker("server/src/index.ts"), bundleWorker("server/test/entry.ts")]);
  ({ mf } = await startWorker(deployed.code));
  ({ mf: testMf, db } = await startWorker(testing.code));
});
afterAll(async () => {
  await mf?.dispose();
  await testMf?.dispose();
});

const post = (worker: Miniflare, path: string, body: unknown) =>
  worker.dispatchFetch(`${SITE}${path}`, {
    method: "POST",
    headers: { Origin: SITE, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

/** What must not be in a deployed bundle. */
function testShortcuts({ code, inputs }: Bundle): string[] {
  return [
    ...inputs.filter((input) => !/^(server[/\\]src|shared)[/\\]/.test(input) || /\.test\.ts$/.test(input)),
    ...["mathcanvas-test-only", "/api/test", "TEST_ONLY"].filter((marker) => code.includes(marker)),
  ];
}

describe("the deployed bundle", () => {
  it("holds nothing made for tests", () => {
    expect(deployed.inputs).toContain(path.join("server", "src", "app.ts"));
    expect(testShortcuts(deployed)).toEqual([]);
    // The check can see them: the tests' own bundle is full of them.
    expect(testShortcuts(testing).length).toBeGreaterThan(2);
  });

  it("answers the health check and has no way to sign in", async () => {
    const health = await mf.dispatchFetch(`${SITE}/api/health`);
    expect([health.status, await health.json()]).toEqual([200, { status: "ok" }]);
    expect(health.headers.get("Cache-Control")).toBe("no-store");
    for (const path of ["/api/test/session", "/api/session", "/api/sign-in"]) {
      expect((await post(mf, path, { userId: "u" })).status, path).toBe(404);
    }
  });

  it("carries a session from its cookie to the person, in workerd", async () => {
    const userId = "teacher_______________";
    await db
      .prepare(
        `INSERT INTO users (id, provider, subject, email, name, created_at)
         VALUES (?1, 'google', 'x', 'a@example.test', 'A teacher', 0)`,
      )
      .bind(userId)
      .run();
    const signedIn = await post(testMf, "/api/test/session", { userId });
    const cookie = signedIn.headers.get("Set-Cookie")!.split(";")[0]!;
    const who = await testMf.dispatchFetch(`${SITE}/api/test/whoami`, { headers: { Cookie: cookie } });
    expect([who.status, await who.json()]).toEqual([200, { kind: "user", userId }]);
    const nobody = await testMf.dispatchFetch(`${SITE}/api/test/whoami`);
    expect(nobody.status).toBe(401);
  });
});
