// The queue of changes (step F3): every answer's outcome, what survives, and whose it is.
import Dexie from "dexie";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { changesOf, QueueDb } from "./db";
import { FakeServer } from "./fake";
import { timeLimit } from "./transport";
import { createSync, RETRY_FIRST, type Names, type Sync, type Locks, type SyncOptions } from "./sync";

let n = 0;
const namesFor = (who = "tess"): Names => ({ queue: `q-${who}-${++n}`, cache: `c-${who}-${n}` });
const open: Sync[] = [];

afterEach(async () => {
  await Promise.all(open.splice(0).map((s) => s.close()));
  localStorage.clear();
  vi.useRealTimers();
});

/** A tab with the board open. */
function tab(server: FakeServer, names: Names, options: Partial<SyncOptions> = {}, person = server.owner) {
  const doc = new Y.Doc();
  const sync = createSync({
    board: "board-1",
    names,
    doc,
    transport: server.transport(person),
    auto: false,
    ...options,
  });
  open.push(sync);
  const map = doc.getMap<string>("m");
  return { doc, sync, map, has: (other: Y.Doc) => expect(other.getMap("m").toJSON()).toEqual(map.toJSON()) };
}

const queued = async (names: Names) => {
  const db = new QueueDb(names.queue);
  const all = await changesOf(db, "board-1");
  db.close();
  return all;
};

describe("a change", () => {
  it("is in the queue before it is called kept, and leaves it only once the server has it", async () => {
    const server = new FakeServer("tess");
    server.offline = true;
    const names = namesFor();
    const a = tab(server, names);
    a.map.set("one", "1");
    expect(a.sync.status().device).toBe("saving");
    expect(await a.sync.kept()).toBe(true);
    expect(await queued(names)).toHaveLength(1);
    expect(a.sync.status()).toMatchObject({ device: "saved", unsent: 1 });
    await a.sync.send();
    expect(a.sync.status()).toMatchObject({ server: "offline", unsent: 1 });
    expect(await queued(names)).toHaveLength(1);
    server.offline = false;
    await a.sync.send();
    expect(await queued(names)).toEqual([]);
    expect(a.sync.status()).toMatchObject({ server: "synced", unsent: 0 });
    a.has(server.doc());
  });

  it("made close to others goes with them, but one that may have been sent is never changed", async () => {
    const server = new FakeServer("tess");
    const a = tab(server, namesFor());
    a.map.set("one", "1");
    await a.sync.kept();
    a.map.set("two", "2");
    await a.sync.kept();
    server.lose = 1;
    await a.sync.send();
    expect(server.asked).toHaveLength(1);
    a.map.set("three", "3");
    await a.sync.kept();
    await a.sync.send();
    // The same bytes under the same id, then what came after under another.
    expect(server.asked.map((r) => r.id)).toEqual([server.asked[0]!.id, server.asked[0]!.id, expect.any(String)]);
    expect(server.asked[1]!.bytes).toEqual(server.asked[0]!.bytes);
    expect(server.asked[2]!.id).not.toBe(server.asked[0]!.id);
    expect(server.kept.size).toBe(2);
    a.has(server.doc());
  });

  it("is still there, and sent, after the tab is closed", async () => {
    const server = new FakeServer("tess");
    server.offline = true;
    const names = namesFor();
    const a = tab(server, names);
    a.map.set("one", "1");
    await a.sync.close();
    server.offline = false;
    const b = tab(server, names);
    await b.sync.ready;
    expect(b.map.get("one")).toBe("1");
    await b.sync.send();
    b.has(server.doc());
    expect(server.doc().getMap("m").toJSON()).toEqual({ one: "1" });
  });

  it("not written yet when the page goes is found again in storage, once", async () => {
    const server = new FakeServer("tess");
    server.offline = true;
    const names = namesFor();
    const a = tab(server, names, { backup: localStorage });
    a.map.set("one", "1");
    // Nothing awaited: the page goes before the database has it.
    a.sync.backup();
    expect(localStorage.length).toBe(1);
    const stored = { ...localStorage };
    await a.sync.close();
    // As if the database had never got it.
    await Dexie.delete(names.queue);
    await Dexie.delete(names.cache);
    for (const [key, value] of Object.entries(stored)) localStorage.setItem(key, value);
    server.offline = false;
    const b = tab(server, names, { backup: localStorage });
    await b.sync.send();
    expect(b.map.toJSON()).toEqual({ one: "1" });
    b.has(server.doc());
    expect(localStorage.length).toBe(0);
  });

  it("is never called kept when the device can't write it, is still sent, and is written once it can be", async () => {
    const server = new FakeServer("tess");
    const names = namesFor();
    const a = tab(server, names);
    await a.sync.ready;
    const full = vi.spyOn(IDBObjectStore.prototype, "add").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    a.map.set("one", "1");
    expect(await a.sync.kept()).toBe(false);
    expect(a.sync.status()).toMatchObject({ device: "failed", unsent: 1 });
    await a.sync.send();
    expect(server.doc().getMap("m").toJSON()).toEqual({ one: "1" });
    full.mockRestore();
    warn.mockRestore();
    expect(await a.sync.kept()).toBe(true);
    expect(a.sync.status().device).toBe("saved");
  });
});

describe("what the server answers", () => {
  const start = async (change: (server: FakeServer) => void) => {
    const server = new FakeServer("tess");
    change(server);
    const names = namesFor();
    const a = tab(server, names);
    a.map.set("one", "1");
    await a.sync.kept();
    await a.sync.send();
    return { server, names, a };
  };

  for (const [name, state, set] of [
    ["no room", "full", (s: FakeServer, on: boolean) => (s.full = on)],
    ["signed out", "signed_out", (s: FakeServer, on: boolean) => (s.signedIn = on ? null : "tess")],
    ["handed in", "locked", (s: FakeServer, on: boolean) => (s.locked = on)],
    ["a failing server", "server", (s: FakeServer, on: boolean) => (s.broken = on)],
  ] as const) {
    it(`${name}: keeps the change and says so`, async () => {
      const { server, names, a } = await start((s) => set(s, true));
      expect(a.sync.status()).toMatchObject({ server: state, unsent: 1 });
      expect(await queued(names)).toHaveLength(1);
      expect(server.kept.size).toBe(0);
      if (state === "locked") return;
      set(server, false);
      await a.sync.send();
      expect(a.sync.status()).toMatchObject({ server: "synced", unsent: 0 });
      a.has(server.doc());
    });
  }

  it("handed in, then sent back: unlock sends what waited, in order, once", async () => {
    const { server, names, a } = await start((s) => (s.locked = true));
    a.map.set("two", "2");
    await a.sync.kept();
    await a.sync.send();
    expect(a.sync.status()).toMatchObject({ server: "locked", unsent: 2 });
    // Locked: unlock without the server's say changes nothing for good, it is refused again.
    await a.sync.unlock();
    expect(a.sync.status()).toMatchObject({ server: "locked", unsent: 2 });
    expect(server.kept.size).toBe(0);
    server.locked = false;
    await a.sync.unlock();
    expect(a.sync.status()).toMatchObject({ server: "synced", unsent: 0 });
    expect(await queued(names)).toEqual([]);
    expect(server.kept.size).toBe(2);
    a.has(server.doc());
  });

  it("unlock does nothing when the queue didn't stop on locked", async () => {
    const { server, a } = await start((s) => (s.offline = true));
    await a.sync.unlock();
    expect(server.asked).toEqual([]);
    expect(a.sync.status().server).toBe("offline");
  });

  it("gone: keeps the board on the device and sends nothing more", async () => {
    const { server, names, a } = await start((s) => (s.gone = true));
    expect(a.sync.status()).toMatchObject({ server: "gone", unsent: 1 });
    a.map.set("two", "2");
    await a.sync.kept();
    await a.sync.send();
    expect(await queued(names)).toHaveLength(2);
    expect(server.asked).toEqual([]);
  });

  it("someone else signed in here: nothing is sent as them", async () => {
    const { server, a } = await start((s) => (s.signedIn = "cole"));
    await a.sync.send();
    await a.sync.pull();
    expect(server.asked).toEqual([]);
    expect(a.sync.status()).toMatchObject({ server: "signed_out", unsent: 1 });
  });

  it("a bad change is set aside and told of, and what came after it still arrives, whole", async () => {
    const server = new FakeServer("tess");
    const names = namesFor();
    const a = tab(server, names);
    a.map.set("poison", "x");
    await a.sync.kept();
    // The first request only: the change itself, never what makes up for it.
    let refused = false;
    server.refuses = () => (refused ? false : (refused = true));
    await a.sync.send();
    a.map.set("after", "y");
    await a.sync.kept();
    await a.sync.send();
    expect(a.sync.status()).toMatchObject({ server: "synced", bad: 1, unsent: 1 });
    a.has(server.doc());
  });

  it("a board that is bad as a whole is tried once, not for ever", async () => {
    const { server, a } = await start((s) => (s.refuses = () => true));
    expect(server.asked).toHaveLength(2);
    expect(a.sync.status()).toMatchObject({ bad: 2 });
  });
});

describe("waiting and trying again", () => {
  it("waits longer after each failure, and sends by itself", async () => {
    const server = new FakeServer("tess");
    server.offline = true;
    const sent = vi.spyOn(server, "transport");
    const a = tab(server, namesFor(), { auto: true, settle: 10 });
    expect(sent).toHaveBeenCalled();
    a.map.set("one", "1");
    await vi.waitFor(() => expect(a.sync.status().server).toBe("offline"));
    server.offline = false;
    await vi.waitFor(() => expect(a.sync.status().server).toBe("synced"), { timeout: RETRY_FIRST * 4 });
    a.has(server.doc());
  });

  it("sends from one tab at a time with locks, and safely from both without", async () => {
    const server = new FakeServer("tess");
    const names = namesFor();
    let held = false;
    const locks = {
      request: async (_name: string, _options: unknown, run: (lock: object | null) => Promise<void>) => {
        if (held) return run(null);
        held = true;
        try {
          await run({});
        } finally {
          held = false;
        }
      },
    } as unknown as Locks;
    for (const use of [locks, null]) {
      const a = tab(server, names, { locks: use });
      const b = tab(server, names, { locks: use });
      a.map.set(`a-${use ? 1 : 2}`, "1");
      b.map.set(`b-${use ? 1 : 2}`, "1");
      await Promise.all([a.sync.kept(), b.sync.kept()]);
      await Promise.all([a.sync.send(), b.sync.send()]);
      await a.sync.send();
      expect(await queued(names)).toEqual([]);
    }
    expect(Object.keys(server.doc().getMap("m").toJSON()).sort()).toEqual(["a-1", "a-2", "b-1", "b-2"]);
  });

  it("takes in changes from elsewhere, once, and opens them again without internet", async () => {
    const server = new FakeServer("tess");
    const phone = tab(server, namesFor("phone"));
    phone.map.set("from the phone", "1");
    await phone.sync.kept();
    await phone.sync.send();
    const names = namesFor("laptop");
    const laptop = tab(server, names);
    await laptop.sync.pull();
    await laptop.sync.pull();
    expect(laptop.map.toJSON()).toEqual({ "from the phone": "1" });
    expect(await queued(names)).toEqual([]);
    server.offline = true;
    await laptop.sync.close();
    const again = tab(server, names);
    await again.sync.ready;
    expect(again.map.toJSON()).toEqual({ "from the phone": "1" });
  });

  it("doesn't count one as taken in until this device has written it", async () => {
    const server = new FakeServer("tess");
    const phone = tab(server, namesFor("phone"));
    phone.map.set("from the phone", "1");
    await phone.sync.kept();
    await phone.sync.send();
    const names = namesFor("laptop");
    const laptop = tab(server, names);
    await laptop.sync.ready;
    const full = vi.spyOn(IDBObjectStore.prototype, "add").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await laptop.sync.pull();
    full.mockRestore();
    warn.mockRestore();
    await laptop.sync.close();
    // Opened again with room: it is fetched again, and then is here without internet.
    const next = tab(server, names);
    await next.sync.pull();
    await next.sync.close();
    server.offline = true;
    const offline = tab(server, names);
    await offline.sync.ready;
    expect(offline.map.toJSON()).toEqual({ "from the phone": "1" });
  });
});

describe("how long a request is given", () => {
  it("grows with what is sent, so a board with large pictures gets through a slow connection", () => {
    expect(timeLimit("POST", 100)).toBeLessThan(61_000);
    // The most a board may hold, at 25 KB a second.
    expect(timeLimit("POST", 20 * 1024 * 1024)).toBeGreaterThan(800_000);
    expect(timeLimit("GET", 0)).toBe(300_000);
  });
});

describe("a change made while an earlier one is being written", () => {
  it("is written and sent too, not dropped with the earlier one", async () => {
    const server = new FakeServer("tess");
    const names = namesFor();
    const a = tab(server, names);
    await a.sync.ready;
    const add = IDBObjectStore.prototype.add;
    let during = 0;
    const spy = vi.spyOn(IDBObjectStore.prototype, "add").mockImplementation(function (this: IDBObjectStore, ...args) {
      // The first write is under way: the next edit lands now.
      if (during++ === 0) a.map.set("two", "made during the write");
      return add.apply(this, args);
    });
    a.map.set("one", "1");
    expect(await a.sync.kept()).toBe(true);
    spy.mockRestore();
    await a.sync.send();
    expect(during).toBeGreaterThan(0);
    expect(a.sync.status()).toMatchObject({ server: "synced", unsent: 0 });
    expect(server.doc().getMap("m").toJSON()).toEqual({ one: "1", two: "made during the write" });
  });
});
