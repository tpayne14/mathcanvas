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

beforeAll(async () => {
  [deployed, testing] = await Promise.all([bundleWorker("server/src/index.ts"), bundleWorker("server/test/entry.ts")]);
  ({ mf } = await startWorker({ script: deployed.code }));
});
afterAll(async () => {
  await mf?.dispose();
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
    // Our own source, and the libraries the server uses.
    ...inputs.filter(
      (input) =>
        !/^(server[/\\]src|shared|node_modules[/\\](oauth4webapi|yjs|lib0))[/\\]/.test(input) ||
        /\.test\.ts$/.test(input),
    ),
    ...[
      "mathcanvas-test-only",
      "mathcanvas-bench",
      "/api/test",
      "TEST_ONLY",
      "test-client",
      "BEGIN PRIVATE KEY",
    ].filter((marker) => code.includes(marker)),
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
});
