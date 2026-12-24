// The check after a deploy (scripts/deploy-api.mjs), on the deployed bundle in workerd.
import { createHash } from "node:crypto";
import type { Miniflare } from "miniflare";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bundleWorker } from "./build";
import { Browser } from "./client";
import { startWorker } from "./d1";

let mf: Miniflare;
let db: D1Database;
let logs: string[];

beforeAll(async () => {
  ({ mf, db, logs } = await startWorker({ script: (await bundleWorker("server/src/index.ts")).code }));
});
afterAll(() => mf?.dispose());

const sha = (text: string) => createHash("sha256").update(text).digest("hex");
const ask = (address: string, said: string) => new Browser(mf, address).post("/api/health/ready", { address: said });

describe("the check after a deploy", () => {
  it("says whether the Worker sees the visitor's address, without ever telling one", async () => {
    const reply = await ask("198.51.100.7", sha("198.51.100.7"));
    expect([reply.status, reply.json]).toEqual([200, { status: "ok", visitorAddress: true }]);
    expect((await ask("198.51.100.7", sha("2a06:98c0:3600::103"))).json).toEqual({
      status: "ok",
      visitorAddress: false,
    });
    expect((await ask("", sha(""))).json).toEqual({ status: "ok", visitorAddress: false });
    for (const text of [reply.text, ...logs]) expect(String(text)).not.toContain("198.51.100.7");
  });

  it("fails when the database isn't there as it should be", async () => {
    await db.prepare("ALTER TABLE students RENAME TO students_gone").run();
    const reply = await ask("198.51.100.8", sha("198.51.100.8"));
    expect([reply.status, reply.json]).toEqual([500, { error: { code: "internal" } }]);
    await db.prepare("ALTER TABLE students_gone RENAME TO students").run();
  });
});
