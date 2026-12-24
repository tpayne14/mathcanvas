// A picture is "kept" only once its bytes are in storage (the app drops its copy on that answer). The routes run here
// in Node over the local D1, with a picture store whose puts wait to be told how they went.
import type { Miniflare } from "miniflare";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import type { Env } from "../src/env";
import { newId } from "../src/ids";
import { boardRoutes } from "../src/routes/boards";
import { createSession } from "../src/sessions";
import { startWorker } from "./d1";

const SITE = "https://app.test";
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 1]);

let mf: Miniflare;
let db: D1Database;
let cookie: string;
let boardId: string;

/** Puts that are waiting: call `finish` or `fail`. */
let puts: { finish(): void; fail(): void }[] = [];
const stored = new Set<string>();
const app = createApp(boardRoutes, () => {});
const store = {
  put: (key: string) =>
    new Promise<void>((resolve, reject) =>
      puts.push({
        finish: () => (stored.add(key), resolve()),
        fail: () => reject(new Error("no room")),
      }),
    ),
  delete: async (key: string) => void stored.delete(key),
} as unknown as R2Bucket;

beforeAll(async () => {
  ({ mf, db } = await startWorker());
});
afterAll(() => mf?.dispose());

beforeEach(async () => {
  puts = [];
  stored.clear();
  await db.batch(["boards", "organizations", "users", "sessions"].map((t) => db.prepare(`DELETE FROM ${t}`)));
  const [organization, user] = [newId(), newId()];
  boardId = newId();
  await db.batch([
    db.prepare("INSERT INTO organizations VALUES (?1, 'school', 'A school', 0)").bind(organization),
    db.prepare("INSERT INTO users VALUES (?1, 'google', ?1, 'a@example.test', 'Tess', 0)").bind(user),
    db.prepare("INSERT INTO organization_members VALUES (?1, ?2, 0, 0, NULL)").bind(organization, user),
    db
      .prepare(
        "INSERT INTO boards (id, organization_id, owner_id, name, created_at, updated_at) VALUES (?1,?2,?3,'B',0,0)",
      )
      .bind(boardId, organization, user),
  ]);
  const session = await createSession(db, { actor: { kind: "user", userId: user }, sharedDevice: false }, Date.now());
  cookie = session.cookie.split(";")[0]!;
});

const send = () =>
  app(
    new Request(`${SITE}/api/boards/${boardId}/pictures?id=picture-0000001`, {
      method: "POST",
      headers: { Cookie: cookie, Origin: SITE, "Content-Type": "application/octet-stream" },
      body: PNG,
    }),
    { DB: db, PICTURES: store } as Env,
  );
const rows = () => db.prepare("SELECT stored FROM board_pictures").all<{ stored: number }>();
const waiting = async (n: number) => {
  for (let i = 0; i < 500 && puts.length < n; i++) await new Promise((r) => setTimeout(r, 10));
  expect(puts.length).toBe(n);
};

describe("a picture sent again while the first is still on its way", () => {
  it("is not called kept when the first put fails before the retry's is done", async () => {
    const first = send();
    await waiting(1);
    const retry = send();
    await waiting(2);
    puts[0]!.fail();
    expect((await first).status).toBe(500);
    puts[1]!.finish();
    expect((await retry).status).toBe(409);
    expect((await rows()).results).toEqual([]);
    expect(stored.size).toBe(0);
    // Sent once more, it is kept.
    const again = send();
    await waiting(3);
    puts[2]!.finish();
    expect((await again).status).toBe(201);
    expect((await rows()).results).toEqual([{ stored: 1 }]);
  });

  it("stays kept when the retry's put succeeds and the first fails afterwards", async () => {
    const first = send();
    await waiting(1);
    const retry = send();
    await waiting(2);
    puts[1]!.finish();
    expect((await retry).status).toBe(200);
    puts[0]!.fail();
    expect((await first).status).toBe(500);
    expect((await rows()).results).toEqual([{ stored: 1 }]);
    expect(stored.size).toBe(1);
    expect((await send()).status).toBe(200);
  });
});
