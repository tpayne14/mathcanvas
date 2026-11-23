import Dexie from "dexie";
import fc from "fast-check";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { createActions } from "../doc/actions";
import { createWorkspaceStore, type WorkspaceStore } from "../doc/store";
import type { WorkspaceDocument } from "../doc/types";
import { objectsOf, toYDoc } from "../doc/ydoc";
import { anyCommand } from "../test/commands";
import { sampleDocument, validDocument } from "../test/documents";
import { BOARD, compactBoard, loadSavedBoard, MathCanvasDB, startAutosave, useSaveStatus } from "./autosave";
import { toBase64 } from "./bytes";

const RUNS = Number(import.meta.env.FUZZ_RUNS ?? 25);

const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as unknown;

const dbs: MathCanvasDB[] = [];
/** A database for one test; the same name opens it again, as another tab would. */
function openDb(name = `test-${Math.random()}`): MathCanvasDB {
  const db = new MathCanvasDB(name);
  dbs.push(db);
  return db;
}

afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  for (const db of dbs.splice(0)) await db.delete();
  localStorage.clear();
});

/** A tab: a store that loads the saved board, then autosaves. */
async function openTab(db: MathCanvasDB, start?: WorkspaceDocument, delayMs = 5, compactAfter?: number) {
  const store = createWorkspaceStore(start);
  const loaded = await loadSavedBoard(store, db);
  const stop = startAutosave(store, db, { delayMs, after: loaded.lastSeq, compactAfter });
  return { store, loaded, stop };
}

/** What a fresh page load would show. */
async function reload(db: MathCanvasDB): Promise<{ store: WorkspaceStore; doc: unknown }> {
  const store = createWorkspaceStore();
  await loadSavedBoard(store, db);
  return { store, doc: json(store.getState().doc) };
}

function addText(store: WorkspaceStore, text: string, x = 0) {
  return createActions(store).addText({ text, position: { x, y: 0 } });
}

describe("saving Yjs updates", () => {
  it("saves random documents and random commands, undos and redos, and loads them back the same", async () => {
    await fc.assert(
      fc.asyncProperty(
        validDocument(6),
        fc.array(fc.nat(5), { minLength: 1, maxLength: 10 }),
        fc.gen(),
        async (start, ops, g) => {
          const db = openDb();
          const { store, stop } = await openTab(db, start, 0);
          for (const op of ops) {
            if (op === 0) store.getState().undo();
            else if (op === 1) store.getState().redo();
            else {
              const doc = store.getState().doc;
              store.getState().execute(
                g(() => anyCommand(doc)),
                "step",
              );
            }
            // Some saves happen between commands, some merge several.
            if (op === 2) await new Promise((resolve) => setTimeout(resolve, 1));
          }
          await stop();
          expect((await reload(db)).doc).toEqual(json(store.getState().doc));
          await db.delete();
        },
      ),
      { numRuns: RUNS },
    );
  });

  it("saves after changes, says so, and starts the next load with no history", async () => {
    const db = openDb();
    const { store, stop } = await openTab(db);
    addText(store, "saved");
    await vi.waitFor(() => expect(useSaveStatus.getState().status).toBe("saved"));
    await stop();
    const { store: again } = await reload(db);
    expect(again.getState().doc).toEqual(store.getState().doc);
    expect(again.getState().past).toEqual([]);
    expect(again.getState().lastEvent).toMatchObject({ kind: "load", label: "Loaded your saved work" });
    // A later edit builds on the loaded state and saves too.
    const stopAgain = startAutosave(again, db, { delayMs: 0 });
    addText(again, "and more");
    await stopAgain();
    expect((await reload(db)).doc).toEqual(json(again.getState().doc));
  });

  it("merges a burst of changes into one row", async () => {
    const db = openDb();
    const { store, stop } = await openTab(db, undefined, 50);
    const before = await db.updates.count();
    for (let i = 0; i < 10; i++) addText(store, `t${i}`, i);
    await stop();
    expect(await db.updates.count()).toBe(before + 1);
    expect(useSaveStatus.getState().status).toBe("saved");
  });

  it("starts empty when nothing was saved, and still saves what the store made before loading finished", async () => {
    const db = openDb();
    const store = createWorkspaceStore();
    addText(store, "typed while loading");
    const loaded = await loadSavedBoard(store, db);
    expect(loaded).toMatchObject({ setAside: 0, leftOut: 0, moved: false });
    expect(store.getState().doc.order).toHaveLength(1);
    expect((await reload(db)).doc).toEqual(json(store.getState().doc));
  });

  it("sets aside rows it can't read, and loads the rest", async () => {
    const db = openDb();
    const { store, stop } = await openTab(db, undefined, 0);
    addText(store, "first", 0);
    await vi.waitFor(async () => expect(await db.updates.count()).toBe(2));
    addText(store, "second", 100);
    await stop();
    const good = json(store.getState().doc);
    const rows = await db.updates.toArray();
    const real = rows.at(-1)!.bytes;
    await db.updates.bulkAdd([
      { board: BOARD, bytes: real.slice(0, real.length / 2), savedAt: 1 }, // cut short
      { board: BOARD, bytes: new Uint8Array([1, 2, 3, 255]), savedAt: 2 }, // not an update
      { board: BOARD, bytes: "hello" as unknown as Uint8Array, savedAt: 3 }, // not bytes
    ]);
    const store2 = createWorkspaceStore();
    const loaded = await loadSavedBoard(store2, db);
    expect(loaded.setAside).toBe(3);
    expect(json(store2.getState().doc)).toEqual(good);
    const aside = await db.setAside.toArray();
    expect(aside.map((row) => row.savedAt)).toEqual([1, 2, 3]);
    expect(aside.every((row) => row.reason.length > 0)).toBe(true);
    // Moved, not copied: the next load has nothing to set aside.
    expect((await loadSavedBoard(createWorkspaceStore(), db)).setAside).toBe(0);
    expect((await reload(db)).doc).toEqual(good);
  });

  it("leaves out an object that doesn't read as valid, keeps its row, and shows it again once it's fixed", async () => {
    const db = openDb();
    const { store, stop } = await openTab(db, undefined, 0);
    const text = addText(store, "fine");
    const other = addText(store, "will break", 50);
    await stop();
    // A row (say, from a future app) that writes a bad value into one object.
    const ydoc = new Y.Doc();
    for (const row of await db.updates.toArray()) Y.applyUpdate(ydoc, row.bytes);
    const vector = Y.encodeStateVector(ydoc);
    (objectsOf(ydoc).get(other.id) as Y.Map<unknown>).set("position", "nowhere");
    await db.updates.add({ board: BOARD, bytes: Y.encodeStateAsUpdate(ydoc, vector), savedAt: 9 });

    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const broken = createWorkspaceStore();
    const loaded = await loadSavedBoard(broken, db);
    expect(loaded).toMatchObject({ setAside: 0, leftOut: 1 });
    expect(broken.getState().doc.order).toEqual([text.id]);
    expect(warn).toHaveBeenCalled();
    // Writing a valid value brings it back.
    (objectsOf(broken.getState().ydoc).get(other.id) as Y.Map<unknown>).set("position", { x: 1, y: 2 });
    expect(broken.getState().doc.order).toEqual([text.id, other.id]);
  });

  it("sets aside every row when they aren't a board this app reads, as version 1 did", async () => {
    const db = openDb();
    const newer = new Y.Doc();
    newer.getMap("meta").set("schemaVersion", 2);
    await db.updates.add({ board: BOARD, bytes: Y.encodeStateAsUpdate(newer), savedAt: 1 });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const store = createWorkspaceStore();
    expect(await loadSavedBoard(store, db)).toMatchObject({ setAside: 1 });
    expect(store.getState().doc.order).toEqual([]);
    expect(await db.setAside.count()).toBe(1);
    expect(warn).toHaveBeenCalled();
  });

  it("keeps the last edit even if the page closes before IndexedDB finishes", async () => {
    const db = openDb();
    const { store, stop } = await openTab(db, undefined, 60_000); // the timer never fires in this test
    const loadedUpTo = (await db.updates.orderBy("seq").last())!.seq!;
    addText(store, "typed just before closing");
    window.dispatchEvent(new Event("pagehide"));
    // The backup is written synchronously, before the page could go away.
    const keys = Object.keys(localStorage).filter((key) => key.startsWith("mathcanvas-unsaved-updates:"));
    expect(keys).toHaveLength(1);
    const backup = localStorage.getItem(keys[0]!)!;
    expect(JSON.parse(backup)).toMatchObject({ update: expect.any(String) });
    await stop();
    // The IndexedDB save landed, so the backup is gone. Pretend it never landed, then load the page again.
    expect(localStorage.getItem(keys[0]!)).toBeNull();
    await db.updates.where("seq").above(loadedUpTo).delete();
    localStorage.setItem(keys[0]!, backup);
    const { store: again, doc } = await reload(db);
    expect(doc).toEqual(json(store.getState().doc));
    expect(again.getState().doc.order).toHaveLength(1);
    expect(localStorage.getItem(keys[0]!)).toBeNull();
    // Now it's in a row.
    expect((await reload(db)).doc).toEqual(json(store.getState().doc));
  });

  it("takes in every tab's backup, and drops one it can't read", async () => {
    const db = openDb();
    const { store, stop } = await openTab(db, undefined, 0);
    await stop();
    // Two tabs' unsaved changes, built on the saved board.
    const a = createWorkspaceStore();
    await loadSavedBoard(a, db);
    const vector = Y.encodeStateVector(a.getState().ydoc);
    addText(a, "from tab a");
    const b = createWorkspaceStore();
    await loadSavedBoard(b, db);
    const vectorB = Y.encodeStateVector(b.getState().ydoc);
    addText(b, "from tab b", 50);
    const prefix = `mathcanvas-unsaved-updates:${db.name}:${BOARD}:`;
    const entry = (update: Uint8Array) => JSON.stringify({ savedAt: 1, update: toBase64(update) });
    localStorage.setItem(`${prefix}a`, entry(Y.encodeStateAsUpdate(a.getState().ydoc, vector)));
    localStorage.setItem(`${prefix}b`, entry(Y.encodeStateAsUpdate(b.getState().ydoc, vectorB)));
    localStorage.setItem(`${prefix}c`, "{not json");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { store: again } = await reload(db);
    const texts = Object.values(again.getState().doc.objects).map((o) => (o.type === "text" ? o.text : ""));
    expect(texts.sort()).toEqual(["from tab a", "from tab b"]);
    expect(Object.keys(localStorage).filter((key) => key.startsWith(prefix))).toEqual([]);
    expect(warn).toHaveBeenCalled();
    expect(store.getState().doc.order).toEqual([]);
  });
});

describe("two tabs on one board", () => {
  it("each sees the other's changes, and both end the same", async () => {
    const name = `test-${Math.random()}`;
    const a = await openTab(openDb(name));
    const b = await openTab(openDb(name));
    const fromA = addText(a.store, "from a");
    await vi.waitFor(() => expect(b.store.getState().doc.objects[fromA.id]).toBeTruthy());
    const fromB = addText(b.store, "from b", 50);
    await vi.waitFor(() => expect(a.store.getState().doc.objects[fromB.id]).toBeTruthy());
    // At the same time, on the same object: both converge.
    createActions(a.store).setText(fromA.id, "a says");
    createActions(b.store).setText(fromA.id, "b says");
    createActions(b.store).addShape({ kind: "rectangle", position: { x: 0, y: 200 } });
    await vi.waitFor(() => {
      expect(json(a.store.getState().doc)).toEqual(json(b.store.getState().doc));
      expect(a.store.getState().doc.order).toHaveLength(3);
    });
    // Each undoes only its own changes.
    expect(b.store.getState().undo()).toBe(true);
    await vi.waitFor(() => expect(a.store.getState().doc.order).toHaveLength(2));
    await a.stop();
    await b.stop();
    expect((await reload(openDb(name))).doc).toEqual(json(a.store.getState().doc));
  });

  it("converge through random commands, undos and redos in both", async () => {
    await fc.assert(
      fc.asyncProperty(
        validDocument(5),
        fc.array(fc.tuple(fc.boolean(), fc.nat(5)), { minLength: 1, maxLength: 10 }),
        fc.gen(),
        async (start, ops, g) => {
          const name = `test-${Math.random()}`;
          const tabs = [await openTab(openDb(name), start, 0), await openTab(openDb(name), undefined, 0)];
          for (const [second, op] of ops) {
            const { store } = tabs[second ? 1 : 0]!;
            if (op === 0) store.getState().undo();
            else if (op === 1) store.getState().redo();
            else {
              const doc = store.getState().doc;
              store.getState().execute(
                g(() => anyCommand(doc)),
                "step",
              );
            }
            if (op === 2) await new Promise((resolve) => setTimeout(resolve, 2));
          }
          await vi.waitFor(() =>
            expect(json(tabs[0]!.store.getState().doc)).toEqual(json(tabs[1]!.store.getState().doc)),
          );
          for (const tab of tabs) await tab.stop();
          expect((await reload(openDb(name))).doc).toEqual(json(tabs[0]!.store.getState().doc));
        },
      ),
      { numRuns: Math.ceil(RUNS / 2) },
    );
  });

  it("a tab that opens late gets everything, and the others get its changes", async () => {
    const name = `test-${Math.random()}`;
    const a = await openTab(openDb(name), sampleDocument());
    const b = await openTab(openDb(name));
    await vi.waitFor(() => expect(json(b.store.getState().doc)).toEqual(json(a.store.getState().doc)));
    for (let i = 0; i < 5; i++) addText(a.store, `a${i}`, i * 10);
    addText(b.store, "b0");
    await vi.waitFor(() => expect(json(a.store.getState().doc)).toEqual(json(b.store.getState().doc)));
    const c = await openTab(openDb(name));
    expect(json(c.store.getState().doc)).toEqual(json(a.store.getState().doc));
    const fromC = addText(c.store, "late");
    // Edit an object made in another tab: the update builds on state c only has from storage.
    createActions(c.store).setText(a.store.getState().doc.order.at(-1)!, "changed by c");
    await vi.waitFor(() => {
      for (const tab of [a, b]) {
        expect(tab.store.getState().doc.objects[fromC.id]).toBeTruthy();
        expect(json(tab.store.getState().doc)).toEqual(json(c.store.getState().doc));
      }
    });
    for (const tab of [a, b, c]) await tab.stop();
  });

  it("both appending at once is safe: every row lands and the board merges on the next load", async () => {
    const name = `test-${Math.random()}`;
    const tabs = await Promise.all([openTab(openDb(name), undefined, 0), openTab(openDb(name), undefined, 0)]);
    tabs.forEach((tab, t) => {
      for (let i = 0; i < 20; i++) addText(tab.store, `${t}-${i}`, i);
    });
    await Promise.all(tabs.map((tab) => tab.stop()));
    const { store } = await reload(openDb(name));
    expect(store.getState().doc.order).toHaveLength(40);
  });
});

describe("a version 1 database", () => {
  async function makeVersion1(name: string, doc: unknown, savedAt = 5) {
    const old = new Dexie(name);
    old.version(1).stores({ documents: "id" });
    await old.table("documents").put({ id: "current", doc, savedAt });
    old.close();
  }

  it("opens, and its board loads as before, then moves into updates once", async () => {
    const name = `test-${Math.random()}`;
    const doc = sampleDocument();
    await makeVersion1(name, doc);
    const db = openDb(name);
    const store = createWorkspaceStore();
    const loaded = await loadSavedBoard(store, db);
    expect(loaded.moved).toBe(true);
    expect(json(store.getState().doc)).toEqual(json(doc));
    expect(store.getState().past).toEqual([]);
    // Kept, not deleted, under another id, so it isn't read again.
    expect(await db.documents.get("current")).toBeUndefined();
    expect(await db.documents.get("moved-5")).toBeTruthy();
    const again = createWorkspaceStore();
    expect((await loadSavedBoard(again, db)).moved).toBe(false);
    expect(json(again.getState().doc)).toEqual(json(doc));
  });

  it("uses version 1's page-close backup when it's newer", async () => {
    const name = `test-${Math.random()}`;
    await makeVersion1(name, { schemaVersion: 1, objects: {}, order: [] }, 1);
    const newer = sampleDocument();
    localStorage.setItem("mathcanvas-unsaved", JSON.stringify({ savedAt: 2, doc: newer }));
    const { doc } = await reload(openDb(name));
    expect(doc).toEqual(json(newer));
    expect(localStorage.getItem("mathcanvas-unsaved")).toBeNull();
  });

  it("sets aside a version 1 board it can't read, as before", async () => {
    const name = `test-${Math.random()}`;
    await makeVersion1(name, { schemaVersion: 1, objects: 5 }, 1);
    const db = openDb(name);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const store = createWorkspaceStore();
    expect((await loadSavedBoard(store, db)).moved).toBe(false);
    expect(store.getState().doc.order).toEqual([]);
    expect(await db.documents.get("unreadable-1")).toBeTruthy();
  });

  it("a board moved over compacts and still loads the same, and its version 1 row is kept", async () => {
    const name = `test-${Math.random()}`;
    const doc = sampleDocument();
    await makeVersion1(name, doc);
    const db = openDb(name);
    const first = await openTab(db, undefined, 0);
    expect(first.loaded.moved).toBe(true);
    addText(first.store, "after moving");
    await first.stop();
    const expected = json(first.store.getState().doc);
    const again = createWorkspaceStore();
    const loaded = await loadSavedBoard(again, db);
    expect(loaded).toMatchObject({ moved: false, setAside: 0 });
    expect(loaded.compacted).toBeGreaterThanOrEqual(3);
    expect(await db.updates.count()).toBe(1);
    expect(json(again.getState().doc)).toEqual(expected);
    expect((await reload(db)).doc).toEqual(expected);
    expect(await db.documents.get("moved-5")).toBeTruthy();
    expect(await db.documents.get("current")).toBeUndefined();
  });

  it("is read only while the board has no rows", async () => {
    const name = `test-${Math.random()}`;
    const db = openDb(name);
    const board = sampleDocument();
    await db.updates.add({ board: BOARD, bytes: Y.encodeStateAsUpdate(toYDoc(board)), savedAt: 1 });
    await db.documents.put({ id: "current", doc: { schemaVersion: 1, objects: {}, order: [] }, savedAt: 9 });
    const { doc } = await reload(db);
    expect(doc).toEqual(json(board));
  });
});

describe("compaction", () => {
  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  const rowsOf = (db: MathCanvasDB, board = BOARD) => db.updates.where("board").equals(board).count();
  const has = (bytes: Uint8Array, text: string) => new TextDecoder().decode(bytes).includes(text);

  it("leaves one row per board that loads the same document, and other boards' rows as they were", async () => {
    const db = openDb();
    const { store, stop } = await openTab(db, sampleDocument(), 0);
    for (let i = 0; i < 5; i++) {
      addText(store, `t${i}`, i);
      await sleep(2);
    }
    await stop();
    const other = await db.updates.where("board").equals(BOARD).toArray();
    await db.updates.bulkAdd(other.map(({ bytes, savedAt }) => ({ board: "other", bytes, savedAt })));
    const otherBefore = await db.updates.where("board").equals("other").toArray();
    expect(await rowsOf(db)).toBeGreaterThan(2);
    const result = await compactBoard(db);
    expect(result?.replaced).toBeGreaterThan(2);
    expect(await rowsOf(db)).toBe(1);
    expect(await db.updates.where("board").equals("other").toArray()).toEqual(otherBefore);
    expect((await reload(db)).doc).toEqual(json(store.getState().doc));
    // One row: nothing more to do.
    expect(await compactBoard(db)).toBeNull();
  });

  it("random commands, undos and redos, compacted, load back the same", async () => {
    await fc.assert(
      fc.asyncProperty(
        validDocument(6),
        fc.array(fc.nat(5), { minLength: 1, maxLength: 12 }),
        fc.gen(),
        async (start, ops, g) => {
          const db = openDb();
          const { store, stop } = await openTab(db, start, 0);
          for (const op of ops) {
            if (op === 0) store.getState().undo();
            else if (op === 1) store.getState().redo();
            else {
              const doc = store.getState().doc;
              store.getState().execute(
                g(() => anyCommand(doc)),
                "step",
              );
            }
            if (op === 2) await sleep(1);
          }
          await stop();
          await compactBoard(db);
          expect(await rowsOf(db)).toBe(1);
          const { store: again, doc } = await reload(db);
          expect(doc).toEqual(json(store.getState().doc));
          // And the compacted board takes further edits that save and load.
          const stopAgain = startAutosave(again, db, { delayMs: 0 });
          addText(again, "after compacting");
          await stopAgain();
          expect((await reload(db)).doc).toEqual(json(again.getState().doc));
          await db.delete();
        },
      ),
      { numRuns: RUNS },
    );
  });

  it("drops a deleted picture's data", async () => {
    const db = openDb();
    const { store, stop } = await openTab(db, undefined, 0);
    const marker = "UElDVFVSRURBVEE".repeat(200);
    const picture = createActions(store).addPicture({
      position: { x: 0, y: 0 },
      src: `data:image/png;base64,${marker}`,
      size: { width: 10, height: 10 },
    });
    await sleep(2);
    createActions(store).remove([picture.id]);
    await stop();
    const before = await db.updates.toArray();
    expect(before.some((row) => has(row.bytes, marker))).toBe(true);
    const size = before.reduce((sum, row) => sum + row.bytes.length, 0);
    await compactBoard(db);
    const [row] = await db.updates.toArray();
    expect(has(row!.bytes, marker)).toBe(false);
    expect(row!.bytes.length).toBeLessThan(size / 4);
    expect((await reload(db)).doc).toEqual(json(store.getState().doc));
  });

  it("undo still works after compacting, in this tab and in a tab that loaded the compacted row", async () => {
    const name = `test-${Math.random()}`;
    const a = await openTab(openDb(name), undefined, 0);
    const actions = createActions(a.store);
    const gone = addText(a.store, "deleted, then brought back");
    const kept = addText(a.store, "kept", 100);
    await sleep(2);
    actions.moveTo(kept.id, { x: 300, y: 40 });
    actions.setText(kept.id, "changed");
    actions.remove([gone.id]);
    await vi.waitFor(async () => expect(await openDb(name).updates.count()).toBeGreaterThan(2));
    await compactBoard(openDb(name));
    // The deleted object's content is gone from storage...
    const [row] = await openDb(name).updates.toArray();
    expect(has(row!.bytes, "deleted, then brought back")).toBe(false);
    // ...and a tab that opens now has only that.
    const c = await openTab(openDb(name), undefined, 0);
    expect(json(c.store.getState().doc)).toEqual(json(a.store.getState().doc));

    // Tab a undoes everything: its UndoManager still has what it deleted.
    expect(a.store.getState().undo()).toBe(true); // the delete
    expect(a.store.getState().doc.objects[gone.id]).toMatchObject({ text: "deleted, then brought back" });
    expect(a.store.getState().undo()).toBe(true); // the text
    expect(a.store.getState().undo()).toBe(true); // the move
    expect(a.store.getState().doc.objects[kept.id]).toMatchObject({ text: "kept", position: { x: 100, y: 0 } });
    await vi.waitFor(() => expect(json(c.store.getState().doc)).toEqual(json(a.store.getState().doc)));
    // Redo and undo again, and tab c edits the object that came back.
    expect(a.store.getState().redo()).toBe(true);
    createActions(c.store).setText(gone.id, "edited in c");
    await vi.waitFor(() => {
      expect(a.store.getState().doc.objects[gone.id]).toMatchObject({ text: "edited in c" });
      expect(json(c.store.getState().doc)).toEqual(json(a.store.getState().doc));
    });
    await a.stop();
    await c.stop();
    expect((await reload(openDb(name))).doc).toEqual(json(a.store.getState().doc));
  });

  it("two tabs compacting at once lose nothing and converge", async () => {
    const name = `test-${Math.random()}`;
    // Each tab compacts after every save once there are more than 3 rows.
    const tabs = await Promise.all([openTab(openDb(name), undefined, 0, 3), openTab(openDb(name), undefined, 0, 3)]);
    for (let i = 0; i < 15; i++) {
      tabs.forEach((tab, t) => addText(tab.store, `${t}-${i}`, i));
      if (i % 3 === 0) await Promise.all([compactBoard(openDb(name)), compactBoard(openDb(name))]);
      await sleep(i % 2);
    }
    // And each moves the other's objects while it compacts.
    const [a, b] = tabs as [(typeof tabs)[0], (typeof tabs)[0]];
    await vi.waitFor(() => expect(a.store.getState().doc.order).toHaveLength(30));
    for (const id of a.store.getState().doc.order.slice(0, 10)) createActions(b.store).moveTo(id, { x: 5, y: 5 });
    await Promise.all([compactBoard(openDb(name)), compactBoard(openDb(name))]);
    await vi.waitFor(() => {
      for (const tab of tabs) expect(tab.store.getState().doc.order).toHaveLength(30);
      expect(json(a.store.getState().doc)).toEqual(json(b.store.getState().doc));
    });
    await Promise.all(tabs.map((tab) => tab.stop()));
    expect(await rowsOf(openDb(name))).toBeLessThanOrEqual(4);
    const { doc } = await reload(openDb(name));
    expect(doc).toEqual(json(a.store.getState().doc));
    // Each tab undoes only its own, after all that.
    expect(a.store.getState().undo()).toBe(true);
    expect(a.store.getState().doc.order).toHaveLength(29);
  });

  it("a tab asleep while another compacted catches up when it wakes", async () => {
    const name = `test-${Math.random()}`;
    const a = await openTab(openDb(name), undefined, 0);
    // Tab b hears nothing from the others (as if hidden): it reads rows only when it becomes visible.
    vi.stubGlobal("BroadcastChannel", undefined);
    const b = await openTab(openDb(name), undefined, 0);
    vi.unstubAllGlobals();
    const fromA: ReturnType<typeof addText>[] = [];
    for (let i = 0; i < 5; i++) {
      fromA.push(addText(a.store, `a${i}`, i * 10));
      await sleep(2);
    }
    const fromB = addText(b.store, "b, while asleep", 500);
    await vi.waitFor(async () => expect(await rowsOf(openDb(name))).toBeGreaterThanOrEqual(7));
    const before = (await openDb(name).updates.toArray()).map((row) => row.seq);
    await compactBoard(openDb(name));
    const after = (await openDb(name).updates.toArray()).map((row) => row.seq);
    expect(after).toHaveLength(1);
    expect(after[0]).toBeGreaterThan(Math.max(...(before as number[])));
    // The rows b never read are gone; it hasn't seen a's changes.
    for (const obj of fromA) expect(b.store.getState().doc.objects[obj.id]).toBeUndefined();
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.waitFor(() => {
      for (const obj of fromA) expect(b.store.getState().doc.objects[obj.id]).toBeTruthy();
      expect(a.store.getState().doc.objects[fromB.id]).toBeTruthy();
      expect(json(b.store.getState().doc)).toEqual(json(a.store.getState().doc));
    });
    await a.stop();
    await b.stop();
    expect((await reload(openDb(name))).doc).toEqual(json(a.store.getState().doc));
  });

  it("leaves set-aside rows alone, and doesn't compact rows it can't read", async () => {
    const db = openDb();
    const { store, stop } = await openTab(db, undefined, 0);
    addText(store, "good");
    await stop();
    await db.updates.add({ board: BOARD, bytes: new Uint8Array([1, 2, 3, 255]), savedAt: 7 });
    const rows = await db.updates.toArray();
    // A row it can't read: compaction leaves every row for the load to set aside.
    expect(await compactBoard(db)).toBeNull();
    expect(await db.updates.toArray()).toEqual(rows);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const loaded = await loadSavedBoard(createWorkspaceStore(), db);
    expect(loaded.setAside).toBe(1);
    expect(loaded.compacted).toBeGreaterThan(1);
    expect(warn).toHaveBeenCalled();
    const aside = await db.setAside.toArray();
    for (let i = 0; i < 3; i++) {
      const tab = await openTab(db, undefined, 0);
      addText(tab.store, `more ${i}`);
      await tab.stop();
    }
    expect(await db.setAside.toArray()).toEqual(aside);
    expect((await reload(db)).store.getState().doc.order).toHaveLength(4);
  });

  it("keeps the row count bounded over many sessions", async () => {
    const db = openDb();
    const counts: number[] = [];
    let last: WorkspaceStore | undefined;
    for (let session = 0; session < 20; session++) {
      const tab = await openTab(db, undefined, 0);
      expect(await rowsOf(db)).toBe(1);
      for (let i = 0; i < 3; i++) {
        addText(tab.store, `${session}-${i}`, i);
        await sleep(2);
      }
      await tab.stop();
      counts.push(await rowsOf(db));
      last = tab.store;
    }
    expect(Math.max(...counts)).toBeLessThanOrEqual(4);
    const { store, doc } = await reload(db);
    expect(store.getState().doc.order).toHaveLength(60);
    expect(doc).toEqual(json(last!.getState().doc));
  });

  it("autosave compacts once a board passes its row limit", async () => {
    const db = openDb();
    const { store, stop } = await openTab(db, undefined, 0, 5);
    for (let i = 0; i < 30; i++) {
      addText(store, `t${i}`, i);
      await sleep(2);
      expect(await rowsOf(db)).toBeLessThanOrEqual(7);
    }
    await stop();
    expect((await reload(db)).doc).toEqual(json(store.getState().doc));
  });
});
