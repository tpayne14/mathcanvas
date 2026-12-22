// A board's list of updates (server/src/boardLog.ts): whatever order they arrive in, however often, through merging
// and restarts, nothing is lost. Over a plain SQLite; boards.test.ts runs it inside a real Durable Object.
import { createRequire } from "node:module";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { BoardLog, type LogStorage } from "../src/boardLog";

const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as typeof import("node:sqlite");

function storage(): LogStorage & { bytes(): number; rows(): number } {
  const db = new DatabaseSync(":memory:");
  const all = (sql: string, ...bindings: (string | number | Uint8Array)[]) => db.prepare(sql).all(...bindings);
  return {
    sql: { exec: (sql, ...bindings) => ({ toArray: () => all(sql, ...bindings) }) },
    transactionSync(run) {
      db.exec("BEGIN");
      try {
        const result = run();
        db.exec("COMMIT");
        return result;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
    bytes: () => Number(all("SELECT COALESCE(SUM(length(data)), 0) AS n FROM updates")[0]!.n),
    rows: () => Number(all("SELECT COUNT(DISTINCT seq) AS n FROM updates")[0]!.n),
  };
}

type Edit =
  | { kind: "set"; key: string; value: string }
  | { kind: "delete"; key: string }
  | { kind: "push"; value: number }
  | { kind: "cut"; at: number }
  | { kind: "type"; at: number; text: string }
  | { kind: "erase"; at: number };

const key = fc.constantFrom("a", "b", "c");
const edit: fc.Arbitrary<Edit> = fc.oneof(
  fc.record({ kind: fc.constant("set" as const), key, value: fc.string({ maxLength: 40 }) }),
  fc.record({ kind: fc.constant("delete" as const), key }),
  fc.record({ kind: fc.constant("push" as const), value: fc.integer() }),
  fc.record({ kind: fc.constant("cut" as const), at: fc.nat(20) }),
  fc.record({ kind: fc.constant("type" as const), at: fc.nat(20), text: fc.string({ minLength: 1, maxLength: 8 }) }),
  fc.record({ kind: fc.constant("erase" as const), at: fc.nat(20) }),
);

/** The app's side: a document, edited, and the update each edit sends. */
function written(edits: Edit[]) {
  const doc = new Y.Doc();
  doc.clientID = 1;
  const updates: Uint8Array[] = [];
  doc.on("update", (update: Uint8Array) => updates.push(update));
  const map = doc.getMap<Y.Map<string> | string>("map");
  const list = doc.getArray<number>("list");
  const text = doc.getText("text");
  for (const e of edits) {
    if (e.kind === "set") {
      const inner = map.get(e.key);
      if (inner instanceof Y.Map) inner.set("value", e.value);
      else if (e.key === "a") map.set(e.key, new Y.Map<string>([["value", e.value]]));
      else map.set(e.key, e.value);
    } else if (e.kind === "delete") map.delete(e.key);
    else if (e.kind === "push") list.push([e.value]);
    else if (e.kind === "cut") {
      if (e.at < list.length) list.delete(e.at);
    } else if (e.kind === "type") text.insert(Math.min(e.at, text.length), e.text);
    else if (e.at < text.length) text.delete(e.at, 1);
  }
  return { doc, updates };
}

const contents = (doc: Y.Doc) => ({
  map: doc.getMap("map").toJSON(),
  list: doc.getArray("list").toJSON(),
  text: doc.getText("text").toString(),
  have: [...Y.decodeStateVector(Y.encodeStateVector(doc))].sort(),
});

/** Reads on from `after`, a page at a time, as the app does. */
function readInto(log: BoardLog, doc: Y.Doc, after: number, page: number): number {
  for (;;) {
    const read = log.read(after, page);
    for (const { seq, data } of read.updates) {
      expect(seq).toBeGreaterThan(after);
      Y.applyUpdate(doc, data);
      after = seq;
    }
    if (!read.more) return after;
  }
}

describe("a board's updates", () => {
  it("end as the document they came from: reordered, retried, merged, split and restarted", () => {
    fc.assert(
      fc.property(
        fc
          .array(edit, { minLength: 1, maxLength: 30 })
          .map(written)
          .chain(({ doc, updates }) => {
            const which = fc.nat(Math.max(0, updates.length - 1));
            return fc.record({
              doc: fc.constant(doc),
              updates: fc.constant(updates),
              // Every update at least once, in any order, with some sent again.
              sends: fc
                .tuple(
                  fc.shuffledSubarray([...updates.keys()], { minLength: updates.length }),
                  fc.array(which, { maxLength: 10 }),
                )
                .chain(([once, again]) =>
                  updates.length
                    ? fc.shuffledSubarray([...once, ...again], { minLength: once.length + again.length })
                    : fc.constant<number[]>([]),
                ),
              chunk: fc.integer({ min: 7, max: 64 }),
              mergeAt: fc.integer({ min: 1, max: 6 }),
              page: fc.integer({ min: 1, max: 300 }),
              restartEvery: fc.integer({ min: 1, max: 5 }),
            });
          }),
        ({ doc, updates, sends, chunk, mergeAt, page, restartEvery }) => {
          const kept = storage();
          const open = () => new BoardLog(kept, { chunk, mergeAt });
          let log = open();
          // Someone reading along as the updates arrive.
          const follower = new Y.Doc();
          let read = 0;
          let size = 0;
          const seqs = new Map<number, number>();
          for (const [step, i] of sends.entries()) {
            if (step % restartEvery === 0) log = open();
            const result = log.append(`update-${i}`, updates[i]!);
            if (result.status !== "ok") throw new Error("refused a real update");
            if (seqs.has(i)) {
              expect(result).toEqual({ status: "ok", seq: seqs.get(i), delta: 0 });
            }
            seqs.set(i, result.seq);
            size += result.delta;
            // The count of bytes kept is exact, merges included.
            expect(size).toBe(kept.bytes());
            expect(kept.rows()).toBeLessThanOrEqual(mergeAt);
            if (step % 3 === 0) read = readInto(log, follower, read, page);
          }
          log = open();
          readInto(log, follower, read, page);
          const fresh = new Y.Doc();
          readInto(log, fresh, 0, page);
          expect(contents(fresh)).toEqual(contents(doc));
          expect(contents(follower)).toEqual(contents(doc));
        },
      ),
      { numRuns: 300 },
    );
  });

  it("keeps only what decodes, and is as it was after anything else", () => {
    const { doc, updates } = written([{ kind: "type", at: 0, text: "hello" }]);
    fc.assert(
      fc.property(fc.uint8Array({ minLength: 1, maxLength: 200 }), (junk) => {
        const kept = storage();
        const log = new BoardLog(kept, { mergeAt: 1 });
        log.append("update-real", updates[0]!);
        const before = kept.bytes();
        const result = log.append("update-junk", junk);
        if (result.status === "bad") {
          expect(kept.bytes()).toBe(before);
          expect(log.has("update-junk")).toBeNull();
        }
        // Whatever was let in, the board still reads.
        const fresh = new Y.Doc();
        readInto(log, fresh, 0, 100);
        if (result.status === "bad") expect(contents(fresh)).toEqual(contents(doc));
      }),
      { numRuns: 300 },
    );
    const log = new BoardLog(storage());
    expect(log.append("update-bad1", new Uint8Array([255, 255, 255, 255]))).toEqual({ status: "bad" });
    expect(log.append("update-bad2", updates[0]!.slice(0, -4))).toEqual({ status: "bad" });
    expect(log.read(0, 100)).toEqual({ latest: 0, more: false, updates: [] });
  });
});
