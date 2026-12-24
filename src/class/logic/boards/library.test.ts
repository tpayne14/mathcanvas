// What leaves the device on signing out: copies of boards, and only when everything on them is online.
import "fake-indexeddb/auto";
import Dexie from "dexie";
import { describe, expect, it } from "vitest";
import { addChange, addRow, CacheDb, QueueDb, removeSent } from "../sync/db";
import { namesFor } from "./device";
import { clearCopies } from "./library";
import { waitingBoards } from "./outbox";

describe("signing out", () => {
  it("keeps the copies while something was never sent, and clears them once nothing waits", async () => {
    const names = namesFor("tess");
    const queue = new QueueDb(names.queue);
    const cache = new CacheDb(names.cache);
    await addRow(cache, "board-1", new Uint8Array([1, 2, 3]));
    await addChange(queue, { board: "board-1", id: "a", deviceAt: 1, bytes: new Uint8Array([1, 2, 3]) });
    await clearCopies("tess");
    expect(await Dexie.exists(names.cache)).toBe(true);
    expect((await waitingBoards(names)).get("board-1")).toBe(1);

    await removeSent(queue, (await queue.changes.toArray())[0]!);
    cache.close();
    await clearCopies("tess");
    expect(await Dexie.exists(names.cache)).toBe(false);
    queue.close();
  });
});
