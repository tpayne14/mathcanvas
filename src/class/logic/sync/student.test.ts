// A student's changes that were never sent (the queue's part for step Q3): they stay when the device is cleared, the
// next student can't see or send them, and they go on sending when their owner returns.
import "fake-indexeddb/auto";
import { afterEach, describe, expect, it } from "vitest";
import * as Y from "yjs";
import { noteStudent, studentRecord, wipeStudent } from "../../../persistence/studentDevice";
import { studentNames } from "../boards/device";
import { waitingBoards } from "../boards/outbox";
import { deviceCopy, CacheDb, QueueDb } from "./db";
import { FakeServer } from "./fake";
import { createSync, type Sync } from "./sync";

const open: Sync[] = [];
afterEach(async () => {
  await Promise.all(open.splice(0).map((s) => s.close()));
  localStorage.clear();
});

function tab(server: FakeServer, student: string) {
  const doc = new Y.Doc();
  const sync = createSync({
    board: "work-1",
    names: studentNames(student),
    doc,
    transport: server.transport(student),
    backup: localStorage,
    auto: false,
  });
  open.push(sync);
  return { doc, sync, map: doc.getMap<string>("m") };
}

describe("a student's unsent work on a shared device", () => {
  it("stays through clearing the device, is hidden from the next student, and is sent when its owner returns", async () => {
    const server = new FakeServer("ana");
    server.offline = true;
    await noteStudent("ana", true, null);
    const first = tab(server, "ana");
    first.map.set("answer", "from ana");
    expect(await first.sync.kept()).toBe(true);
    // Something not yet written when the page closes is in the backup, which stays too.
    first.map.set("late", "also from ana");
    first.sync.backup();
    await first.sync.close();
    await wipeStudent(studentRecord()!);

    // The next student, on the same piece of work's address.
    server.offline = false;
    await noteStudent("ben", true, null);
    expect((await waitingBoards(studentNames("ben"))).size).toBe(0);
    const next = tab(server, "ben");
    expect(await next.sync.ready).toBe(false);
    await next.sync.send();
    await next.sync.pull();
    expect(next.map.size).toBe(0);
    expect(server.doc().getMap("m").size).toBe(0);
    const queue = new QueueDb(studentNames("ben").queue);
    const cache = new CacheDb(studentNames("ben").cache);
    expect((await deviceCopy(queue, cache, "work-1")).getMap("m").size).toBe(0);
    queue.close();
    cache.close();
    await next.sync.close();
    await wipeStudent(studentRecord()!);

    await noteStudent("ana", true, null);
    const back = tab(server, "ana");
    expect(await back.sync.ready).toBe(true);
    await back.sync.send();
    expect(back.sync.status().unsent).toBe(0);
    expect(server.doc().getMap("m").toJSON()).toEqual({ answer: "from ana", late: "also from ana" });
  });
});
