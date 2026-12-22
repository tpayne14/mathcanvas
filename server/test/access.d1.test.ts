// The same comparison through the real data layer: made-up schools go into a local D1, and load.ts and the rules run
// inside workerd. Fewer schools than access.test.ts, as each takes a second or so.
import fc from "fast-check";
import type { Miniflare } from "miniflare";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Decision } from "../src/access/rules";
import { bundleWorker } from "./build";
import { startWorker } from "./d1";
import { actors, expected, NOW, ownerList, requests, seed, TABLE, worlds } from "./world";

let mf: Miniflare;
let db: D1Database;

beforeAll(async () => {
  ({ mf, db } = await startWorker({ script: (await bundleWorker("server/test/entry.ts")).code }));
});
afterAll(() => mf?.dispose());

describe("access rules over D1", () => {
  it("answers every request as the table says, for everyone", async () => {
    const granted = new Set<string>();
    await fc.assert(
      fc.asyncProperty(worlds({ orgs: 2, users: 3, classes: 3, students: 3 }), async (world) => {
        await seed(db, world);
        const checks = actors(world).flatMap((actor) => requests(world).map((request) => [actor, request] as const));
        const response = await mf.dispatchFetch("http://api.test/api/test/authorize", {
          method: "POST",
          headers: { Origin: "http://api.test", "Content-Type": "application/json" },
          body: JSON.stringify({ now: NOW, owners: ownerList(world), checks }),
        });
        expect(response.status).toBe(200);
        const { decisions } = (await response.json()) as { decisions: Decision[] };
        const wrong = checks.flatMap(([actor, request], i) => {
          const want = expected(world, actor, request);
          return JSON.stringify(decisions[i]) === JSON.stringify(want) ? [] : [{ actor, request, got: decisions[i] }];
        });
        expect(wrong.slice(0, 3)).toEqual([]);
        checks.forEach(([, request], i) => decisions[i]!.allowed && granted.add(request.action));
      }),
      { numRuns: 15, endOnFailure: true, interruptAfterTimeLimit: 240_000 },
    );
    // Every action was let through somewhere, so the comparison saw both answers.
    expect([...granted].sort()).toEqual(Object.keys(TABLE).sort());
  });
});
