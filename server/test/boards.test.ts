// Boards saved online (docs/phase3-plan.md, step B5), on the deployed bundle in workerd: D1, the boards' own Durable
// Objects and R2.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { parseErrorBody } from "../../shared/api";
import { BOARD_BYTES_MAX, decodeUpdates, TEACHER_BYTES_MAX, type BoardBody, type Usage } from "../../shared/boards";
import { deleteBoard, retryCleanups } from "../src/boards";
import type { BoardRoom } from "../src/boardRoom";
import type { Env } from "../src/env";
import { roomFor } from "../src/rooms";
import { sessionFor, type Browser, type Reply } from "./client";
import { addStudents, makeClass, startSchool, type School } from "./school";

let school: School;
let org: string;
let tess: Awaited<ReturnType<School["teacher"]>>;
let cole: typeof tess;

beforeAll(async () => {
  school = await startSchool();
});
afterAll(() => school?.mf.dispose());

beforeEach(async () => {
  await school.db.prepare("DELETE FROM board_cleanups").run();
  await school.reset();
  org = await school.organization();
  [tess, cole] = [
    await school.teacher(org, "tess", { admin: true }),
    await school.teacher(org, "cole", { admin: true }),
  ];
});

const code = (reply: Reply) => [reply.status, parseErrorBody(reply.json).error.code];
const NOT_FOUND = [404, "not_found"];
const run = (sql: string, ...values: unknown[]) =>
  school.db
    .prepare(sql)
    .bind(...values)
    .run();
const count = async (table: string) =>
  (await school.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<number>("n"))!;

async function makeBoard(who: Browser = tess.browser, name = "Lesson 1") {
  const reply = await who.post("/api/boards", { organizationId: org, name });
  if (reply.status !== 201) throw new Error(`no board: ${reply.text}`);
  return reply.json as BoardBody;
}

/** A document, and the update each change to it sends. */
function writer() {
  const doc = new Y.Doc();
  const sent: Uint8Array[] = [];
  doc.on("update", (update: Uint8Array) => sent.push(update));
  return {
    doc,
    write(text: string) {
      doc.getText("t").insert(doc.getText("t").length, text);
      return sent.at(-1)!;
    },
  };
}

let ids = 0;
const save = (board: string, update: Uint8Array, id = `update-${++ids}-xx`, who = tess.browser) =>
  who.post(`/api/boards/${board}/updates?id=${id}`, update);

async function load(board: string, who = tess.browser) {
  const doc = new Y.Doc();
  let after = 0;
  for (;;) {
    const reply = await who.get(`/api/boards/${board}/updates?after=${after}`);
    expect(reply.status).toBe(200);
    const page = decodeUpdates(reply.raw);
    for (const { seq, data } of page.updates) {
      Y.applyUpdate(doc, data);
      after = seq;
    }
    if (!page.more) return { text: doc.getText("t").toString(), latest: page.latest };
  }
}

const picture = (type: "png" | "jpeg" | "gif" | "webp", size = 64) => {
  const head = {
    png: "\x89PNG\r\n\x1a\n",
    jpeg: "\xff\xd8\xff\xe0",
    gif: "GIF89a",
    webp: "RIFF\x00\x00\x00\x00WEBP",
  }[type];
  const bytes = new Uint8Array(size);
  bytes.set([...head].map((c) => c.charCodeAt(0)));
  return bytes;
};
const addPicture = (board: string, bytes: Uint8Array, id = `picture-${++ids}`, who = tess.browser) =>
  who.post(`/api/boards/${board}/pictures?id=${id}`, bytes);

const rooms = async () => (await school.mf.getDurableObjectNamespace("ROOMS")) as unknown as Env["ROOMS"];
async function inRoom(board: string) {
  const ns = await rooms();
  const room = ns.get(ns.idFromName(board)) as unknown as BoardRoom;
  return (await room.read(0, 1_000_000)).updates.length;
}
const inR2 = async (board: string) =>
  (await (await school.mf.getR2Bucket("PICTURES")).list({ prefix: `boards/${board}/` })).objects.length;

describe("boards", () => {
  it("makes, lists, renames and deletes a teacher's own boards", async () => {
    const board = await makeBoard(tess.browser, "  Slopes ");
    expect(board).toMatchObject({ name: "Slopes", organizationId: org, version: 1, used: 0 });
    const list = await tess.browser.get("/api/boards");
    expect(list.json).toEqual({ boards: [board], used: 0, limit: TEACHER_BYTES_MAX, boardLimit: BOARD_BYTES_MAX });
    const rename = (version: number) => tess.browser.send("PATCH", `/api/boards/${board.id}`, { name: "New", version });
    expect((await rename(1)).json).toMatchObject({ name: "New", version: 2 });
    expect(code(await rename(1))).toEqual([409, "conflict"]);
    expect((await tess.browser.send("DELETE", `/api/boards/${board.id}`)).status).toBe(200);
    expect((await tess.browser.get("/api/boards")).json).toMatchObject({ boards: [] });
  });

  it("gives nothing of a board to anyone else: another teacher, an admin, a student or a removed owner", async () => {
    const board = await makeBoard();
    await save(board.id, writer().write("secret"), "update-secret");
    await addPicture(board.id, picture("png"), "picture-secret");
    const made = await makeClass(tess.browser, org);
    const [sam] = await addStudents(tess.browser, made.id, "Sam K.");
    const student = await sessionFor(school.mf, school.db, { studentId: sam!.id });
    const tries = (who: Browser) => [
      who.send("PATCH", `/api/boards/${board.id}`, { name: "Mine", version: 1 }),
      who.send("DELETE", `/api/boards/${board.id}`),
      who.get(`/api/boards/${board.id}/updates`),
      save(board.id, writer().write("x"), "update-theirs", who),
      who.get(`/api/boards/${board.id}/pictures/picture-secret`),
      addPicture(board.id, picture("png"), "picture-theirs", who),
    ];
    for (const who of [cole.browser, student]) {
      for (const reply of await Promise.all(tries(who))) expect(code(reply)).toEqual(NOT_FOUND);
    }
    expect(code(await student.get("/api/boards"))).toEqual(NOT_FOUND);
    expect((await cole.browser.get("/api/boards")).json).toMatchObject({ boards: [], used: 0 });
    expect((await load(board.id)).text).toBe("secret");

    await tess.browser.post(`/api/classes/${made.id}/staff`, { email: cole.email, role: "co-teacher" });
    await cole.browser.send("DELETE", `/api/organizations/${org}/members/${tess.id}`);
    for (const reply of await Promise.all(tries(tess.browser))) expect(code(reply)).toEqual(NOT_FOUND);
    expect((await tess.browser.get("/api/boards")).json).toMatchObject({ boards: [] });
  });

  it("keeps updates in order, and one sent again adds nothing", async () => {
    const board = await makeBoard();
    const app = writer();
    const first = app.write("Hello ");
    expect((await save(board.id, first, "update-one-1")).json).toMatchObject({ seq: 1, boardUsed: first.byteLength });
    const second = app.write("world");
    const reply = (await save(board.id, second, "update-two-2")).json as Usage;
    expect(reply).toMatchObject({ seq: 2, used: first.byteLength + second.byteLength, limit: TEACHER_BYTES_MAX });
    const again = await save(board.id, first, "update-one-1");
    expect(again.json).toMatchObject({ seq: 1, boardUsed: reply.boardUsed });
    expect(await inRoom(board.id)).toBe(2);
    expect(await load(board.id)).toEqual({ text: "Hello world", latest: 2 });
    expect(decodeUpdates((await tess.browser.get(`/api/boards/${board.id}/updates?after=1`)).raw).updates).toHaveLength(
      1,
    );
  });

  it("merges many updates without losing any", async () => {
    const board = await makeBoard();
    const app = writer();
    for (let i = 0; i < 210; i++) await save(board.id, app.write(`${i} `));
    expect(await inRoom(board.id)).toBeLessThan(20);
    expect((await load(board.id)).text).toBe(app.doc.getText("t").toString());
    const used = ((await tess.browser.get("/api/boards")).json as { used: number }).used;
    const ns = await rooms();
    const room = ns.get(ns.idFromName(board.id)) as unknown as BoardRoom;
    const kept = (await room.read(0, 1_000_000)).updates.reduce((sum, u) => sum + u.data.byteLength, 0);
    expect(used).toBe(kept);
  });

  it("refuses what isn't an update, and leaves the board as it was", async () => {
    const board = await makeBoard();
    await save(board.id, writer().write("kept"));
    const before = (await tess.browser.get("/api/boards")).text;
    for (const [bytes, id] of [
      [new Uint8Array([255, 255, 255, 255]), "update-junk-1"],
      [new Uint8Array(0), "update-junk-2"],
      [writer().write("x"), "no"],
    ] as const) {
      expect(code(await save(board.id, bytes, id)), id).toEqual([400, "bad_request"]);
    }
    expect((await load(board.id)).text).toBe("kept");
    expect((await tess.browser.get("/api/boards")).json).toMatchObject({
      used: (JSON.parse(before) as { used: number }).used,
    });
    // Bytes only, and JSON elsewhere.
    expect(code(await tess.browser.post(`/api/boards/${board.id}/updates?id=update-json-1`, {}))).toEqual([
      415,
      "unsupported_type",
    ]);
    expect(code(await tess.browser.post("/api/boards", new Uint8Array([1])))).toEqual([415, "unsupported_type"]);
    expect(code(await tess.browser.get(`/api/boards/${board.id}/updates?after=-1`))).toEqual([400, "bad_request"]);
    const elsewhere = await tess.browser.send(
      "POST",
      `/api/boards/${board.id}/updates?id=update-evil-1`,
      writer().write("x"),
      {
        Origin: "https://evil.test",
      },
    );
    expect(code(elsewhere)).toEqual([403, "forbidden"]);
  });
});

describe("limits", () => {
  const fill = (board: string, bytes: number) => run("UPDATE boards SET update_bytes = ?2 WHERE id = ?1", board, bytes);

  it("stops saving at 20 MB a board, and still reads, renames and deletes", async () => {
    const board = await makeBoard();
    const app = writer();
    const first = app.write("a");
    await save(board.id, first, "update-first");
    await fill(board.id, BOARD_BYTES_MAX - 4);
    expect(code(await save(board.id, app.write("b")))).toEqual([409, "full"]);
    expect(code(await addPicture(board.id, picture("png")))).toEqual([409, "full"]);
    // One already kept is still answered.
    expect((await save(board.id, first, "update-first")).status).toBe(200);
    expect((await load(board.id)).text).toBe("a");
    expect((await tess.browser.send("PATCH", `/api/boards/${board.id}`, { name: "Full", version: 1 })).status).toBe(
      200,
    );
    expect((await tess.browser.send("DELETE", `/api/boards/${board.id}`)).status).toBe(200);
  });

  it("stops at 1 GB of a teacher's boards together, pictures included", async () => {
    const [one, two] = [await makeBoard(), await makeBoard()];
    await fill(one.id, TEACHER_BYTES_MAX - 100);
    expect((await addPicture(two.id, picture("png", 60))).status).toBe(201);
    expect(code(await addPicture(two.id, picture("png", 60)))).toEqual([409, "full"]);
    expect(code(await save(two.id, writer().write("x".repeat(60))))).toEqual([409, "full"]);
    // Another teacher has their own.
    const theirs = await makeBoard(cole.browser);
    expect((await save(theirs.id, writer().write("y"), "update-cole-1", cole.browser)).status).toBe(200);
  });

  it("lets through only what fits when saves arrive at once", async () => {
    for (let round = 0; round < 3; round++) {
      const board = await makeBoard();
      const updates = Array.from({ length: 6 }, () => writer().write("z".repeat(500)));
      const size = updates[0]!.byteLength;
      await fill(board.id, BOARD_BYTES_MAX - Math.floor(2.5 * size));
      const replies = await Promise.all(updates.map((update) => save(board.id, update)));
      expect(replies.filter((r) => r.status === 200)).toHaveLength(2);
      const used = await school.db
        .prepare("SELECT update_bytes FROM boards WHERE id = ?1")
        .bind(board.id)
        .first<number>("update_bytes");
      expect(used).toBeLessThanOrEqual(BOARD_BYTES_MAX);

      await fill(board.id, BOARD_BYTES_MAX - 250);
      const pictures = await Promise.all(Array.from({ length: 6 }, () => addPicture(board.id, picture("png", 100))));
      expect(pictures.filter((r) => r.status === 201)).toHaveLength(2);
    }
  });
});

describe("pictures", () => {
  it("keeps the types the app makes, told from the bytes, and serves them so they can do nothing", async () => {
    const board = await makeBoard();
    for (const type of ["png", "jpeg", "gif", "webp"] as const) {
      const bytes = picture(type);
      expect((await addPicture(board.id, bytes, `picture-${type}`)).status).toBe(201);
      const reply = await tess.browser.get(`/api/boards/${board.id}/pictures/picture-${type}`);
      expect(reply.raw).toEqual(bytes);
      expect(Object.fromEntries(reply.headers)).toMatchObject({
        "content-type": `image/${type}`,
        "x-content-type-options": "nosniff",
        "content-security-policy": "sandbox; default-src 'none'; base-uri 'none'; frame-ancestors 'none'",
        "content-disposition": `attachment; filename="picture.${type}"`,
        "cache-control": "private, no-store",
        "strict-transport-security": "max-age=31536000; includeSubDomains",
        "cross-origin-resource-policy": "same-origin",
      });
    }
    for (const other of ['<svg xmlns="http://www.w3.org/2000/svg"/>', "<html></html>", "%PDF-1.7", ""]) {
      const reply = await addPicture(board.id, new TextEncoder().encode(other));
      expect(code(reply), other).toEqual([415, "unsupported_type"]);
    }
    expect(await inR2(board.id)).toBe(4);
    const used = ((await tess.browser.get("/api/boards")).json as { used: number }).used;
    expect((await addPicture(board.id, picture("png"), "picture-png")).status).toBe(200);
    expect(((await tess.browser.get("/api/boards")).json as { used: number }).used).toBe(used);
    expect(used).toBe(4 * 64);
    expect(code(await tess.browser.get(`/api/boards/${board.id}/pictures/picture-none`))).toEqual(NOT_FOUND);
    // Asked for through another of one's boards, it isn't there.
    const other = await makeBoard();
    expect(code(await tess.browser.get(`/api/boards/${other.id}/pictures/picture-png`))).toEqual(NOT_FOUND);
  });
});

describe("deleting a board", () => {
  it("clears the database, the room and the pictures", async () => {
    const [board, kept] = [await makeBoard(), await makeBoard()];
    for (const id of [board.id, kept.id]) {
      await save(id, writer().write("x"));
      await addPicture(id, picture("png"));
    }
    expect([await inRoom(board.id), await inR2(board.id)]).toEqual([1, 1]);
    await tess.browser.send("DELETE", `/api/boards/${board.id}`);
    expect([await inRoom(board.id), await inR2(board.id)]).toEqual([0, 0]);
    expect([await inRoom(kept.id), await inR2(kept.id)]).toEqual([1, 1]);
    expect([await count("boards"), await count("board_pictures"), await count("board_cleanups")]).toEqual([1, 1, 0]);
    expect(code(await tess.browser.get(`/api/boards/${board.id}/updates`))).toEqual(NOT_FOUND);
  });

  it("takes access away at once even when clearing fails part way, and finishes on the daily run", async () => {
    const board = await makeBoard();
    await save(board.id, writer().write("x"));
    await addPicture(board.id, picture("png"));
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const bucket = (await school.mf.getR2Bucket("PICTURES")) as unknown as R2Bucket;
    let broken = true;
    let destroyed = 0;
    const env = {
      DB: school.db,
      PICTURES: {
        list: (options: R2ListOptions) => bucket.list(options),
        delete: (keys: string[]) => (broken ? Promise.reject(new Error("no")) : bucket.delete(keys)),
      },
      ROOMS: {
        jurisdiction: () => ({ idFromName: (name: string) => name, get: () => ({ destroy: () => void destroyed++ }) }),
      },
    } as unknown as Env;
    await deleteBoard(env, board.id, Date.now());
    expect([await count("boards"), await count("board_cleanups"), await inR2(board.id)]).toEqual([0, 1, 1]);
    expect(code(await tess.browser.get(`/api/boards/${board.id}/updates`))).toEqual(NOT_FOUND);
    await retryCleanups(env);
    expect(await count("board_cleanups")).toBe(1);
    broken = false;
    await retryCleanups(env);
    expect([await count("board_cleanups"), await inR2(board.id), destroyed]).toEqual([0, 0, 3]);
    log.mockRestore();
  });

  it("is finished by the Worker's own daily run", async () => {
    const board = await makeBoard();
    await save(board.id, writer().write("x"));
    await addPicture(board.id, picture("png"));
    // As left by a deletion that stopped after the database.
    await run("INSERT INTO board_cleanups VALUES (?1, 0)", board.id);
    await run("DELETE FROM boards WHERE id = ?1", board.id);
    const worker = await school.mf.getWorker();
    expect((await worker.scheduled({ cron: "23 9 * * *" })).outcome).toBe("ok");
    expect([await count("board_cleanups"), await inR2(board.id), await inRoom(board.id)]).toEqual([0, 0, 0]);
  });
});

describe("a board's room", () => {
  it("is made in the us jurisdiction, and nowhere else if that fails", () => {
    const asked: string[] = [];
    const namespace = { idFromName: (name: string) => name, get: () => "room" };
    const env = {
      ROOMS: {
        jurisdiction: (where: string) => {
          asked.push(where);
          return namespace;
        },
      },
    } as unknown as Env;
    expect(roomFor(env, "a")).toBe("room");
    expect(asked).toEqual(["us"]);
    const failing = {
      ROOMS: {
        ...namespace,
        jurisdiction: () => {
          throw new Error("jurisdiction is not available");
        },
      },
    } as unknown as Env;
    expect(() => roomFor(failing, "a")).toThrow();
  });
});
