// The app's queue of changes (src/class/logic/sync, step F3) against the real Worker: the same property as against the
// stand-in (two devices, two tabs, anything going wrong), and that nothing is ever kept under another sign-in.
import "fake-indexeddb/auto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as Y from "yjs";
import { holdsThroughAnything } from "../../src/class/logic/sync/harness";
import { transportTo, type Fetcher } from "../../src/class/logic/sync/transport";
import { BOARD_BYTES_MAX, decodeUpdates } from "../../shared/boards";
import type { Browser } from "./client";
import { startSchool, type School } from "./school";

let school: School;
let tess: { id: string; browser: Browser };
let cole: typeof tess;
let org: string;

beforeAll(async () => {
  school = await startSchool();
  org = await school.organization();
  tess = await school.teacher(org, "tess");
  cole = await school.teacher(org, "cole");
});
afterAll(() => school.mf.dispose());

/** The app's requests, through a test browser. */
const through =
  (browser: () => Browser, saw: (status: number, browser: Browser, method: string) => void = () => {}): Fetcher =>
  async (path, { method, body }) => {
    const who = browser();
    const reply = await who.send(method, path, body);
    saw(reply.status, who, method);
    return new Response(reply.raw.slice(), {
      status: reply.status,
      headers: [["Content-Type", reply.headers.get("Content-Type") ?? ""]],
    });
  };

async function makeBoard(): Promise<string> {
  const reply = await tess.browser.post("/api/boards", { organizationId: org, name: "Synced" });
  expect(reply.status).toBe(201);
  return (reply.json as { id: string }).id;
}

async function held(board: string): Promise<Y.Doc> {
  const doc = new Y.Doc();
  let after = 0;
  for (let more = true; more;) {
    const read = decodeUpdates((await tess.browser.get(`/api/boards/${board}/updates?after=${after}`)).raw);
    for (const update of read.updates) Y.applyUpdate(doc, update.data);
    after = read.updates.at(-1)?.seq ?? after;
    more = read.more;
  }
  return doc;
}

describe("the queue against the server", () => {
  it("ends with the same board on both devices and the server, with nothing called kept missing", async () => {
    // Boards would pass the teacher's limit of 500 only after far more runs than this.
    await holdsThroughAnything(async () => {
      const board = await makeBoard();
      let othersKept = 0;
      return {
        board,
        transport: (owner) =>
          transportTo(
            { path: `boards/${board}`, as: tess.id },
            through(
              () => (owner() ? tess.browser : cole.browser),
              (status, browser, method) => {
                if (method === "POST" && status === 200 && browser !== tess.browser) othersKept++;
              },
            ),
          ),
        setFull: async (on) => {
          await school.db
            .prepare(
              "UPDATE boards SET update_bytes = CASE WHEN ?2 THEN ?3 ELSE MIN(update_bytes, 0) END WHERE id = ?1",
            )
            .bind(board, Number(on), BOARD_BYTES_MAX)
            .run();
        },
        doc: () => held(board),
        keptForAnyoneElse: async () => othersKept,
      };
    }, 25);
  }, 240_000);

  it("is refused under anyone else's sign-in, even where that person may write", async () => {
    const board = await makeBoard();
    const doc = new Y.Doc();
    doc.getMap("m").set("a", 1);
    const change = { id: "change-000001", bytes: Y.encodeStateAsUpdate(doc), deviceAt: 1 };
    const as = (person: string, browser: Browser) =>
      transportTo(
        { path: `boards/${board}`, as: person },
        through(() => browser),
      );
    // Tess's change, with Cole's cookie now in the browser; and Cole's name on Tess's cookie.
    expect(await as(tess.id, cole.browser).send(change)).toEqual({ kind: "signed_out" });
    expect(await as(tess.id, cole.browser).pull(0)).toEqual({ kind: "signed_out" });
    expect(await as(cole.id, tess.browser).send(change)).toEqual({ kind: "signed_out" });
    expect((await held(board)).getMap("m").size).toBe(0);
    expect((await as(tess.id, tess.browser).send(change)).kind).toBe("kept");
  });

  it("is told what became of a board: gone once deleted, and full without room", async () => {
    const board = await makeBoard();
    const mine = transportTo(
      { path: `boards/${board}`, as: tess.id },
      through(() => tess.browser),
    );
    const doc = new Y.Doc();
    doc.getMap("m").set("a", 1);
    const change = (id: string) => ({ id, bytes: Y.encodeStateAsUpdate(doc), deviceAt: 1 });
    await school.db.prepare("UPDATE boards SET update_bytes = ?2 WHERE id = ?1").bind(board, BOARD_BYTES_MAX).run();
    expect(await mine.send(change("change-full-1"))).toEqual({ kind: "full" });
    expect((await mine.send({ id: "change-bad-01", bytes: new Uint8Array([9, 9, 9]), deviceAt: 1 })).kind).toBe("full");
    await school.db.prepare("UPDATE boards SET update_bytes = 0 WHERE id = ?1").bind(board).run();
    expect((await mine.send({ id: "change-bad-02", bytes: new Uint8Array([9, 9, 9]), deviceAt: 1 })).kind).toBe("bad");
    await tess.browser.send("DELETE", `/api/boards/${board}`);
    expect(await mine.send(change("change-gone-1"))).toEqual({ kind: "gone" });
  });
});
