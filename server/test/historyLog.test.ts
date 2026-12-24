// The history of a student's work (server/src/historyLog.ts): nothing is lost, the order stays, changes close
// together are joined, and the snapshot opens the same board.
import { createRequire } from "node:module";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import type { LogStorage } from "../src/boardLog";
import { HistoryLog, type HistorySettings } from "../src/historyLog";

const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as typeof import("node:sqlite");

function storage(): LogStorage {
  const db = new DatabaseSync(":memory:");
  return {
    sql: { exec: (sql, ...bindings) => ({ toArray: () => db.prepare(sql).all(...bindings) }) },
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
  };
}

/** A device typing: one update per letter. */
function typed(letters: string) {
  const doc = new Y.Doc();
  const updates: Uint8Array[] = [];
  doc.on("update", (update: Uint8Array) => updates.push(update));
  const text = doc.getText("t");
  for (const letter of letters) text.insert(text.length, letter);
  return updates;
}

const textOf = (updates: Uint8Array[]) => {
  const doc = new Y.Doc();
  for (const update of updates) Y.applyUpdate(doc, update);
  return doc.getText("t").toString();
};

const log = (settings: Partial<HistorySettings> = {}) => new HistoryLog(storage(), settings);
const from = (at: number, deviceAt = at, by = "sam", late = false) => ({ at, deviceAt, by, late });

describe("a board's history", () => {
  it("keeps every change in order, joining only what one person did close together", () => {
    const history = log({ gap: 5_000, span: 20_000 });
    const [a, b, c, d, e, f] = typed("abcdef") as [
      Uint8Array,
      Uint8Array,
      Uint8Array,
      Uint8Array,
      Uint8Array,
      Uint8Array,
    ];
    history.append("update-a", a, from(1_000));
    history.append("update-b", b, from(3_000));
    // Later.
    history.append("update-c", c, from(60_000));
    // Someone else, straight after.
    history.append("update-d", d, from(60_100, 60_100, "aide"));
    // A day's offline work arriving at once: the device's times are far apart.
    history.append("update-e", e, from(90_000, 10_000));
    history.append("update-f", f, from(90_010, 70_000));
    const { entries } = history.history(0, 1e9);
    expect(entries.map((x) => [x.by, x.at, x.until, x.deviceAt])).toEqual([
      ["sam", 1_000, 3_000, 1_000],
      ["sam", 60_000, 60_000, 60_000],
      ["aide", 60_100, 60_100, 60_100],
      ["sam", 90_000, 90_000, 10_000],
      ["sam", 90_010, 90_010, 70_000],
    ]);
    // Each step of replay adds what was written then.
    expect(entries.map((_, i) => textOf(entries.slice(0, i + 1).map((x) => x.data)))).toEqual([
      "ab",
      "abc",
      "abcd",
      "abcde",
      "abcdef",
    ]);
  });

  it("does not join for ever", () => {
    const history = log({ gap: 5_000, span: 10_000 });
    typed("x".repeat(50)).forEach((u, i) => history.append(`update-${i}`, u, from(i * 1_000)));
    const { entries } = history.history(0, 1e9);
    expect(entries.length).toBe(5);
    expect(entries.every((x) => x.until - x.at <= 10_000)).toBe(true);
  });

  it("gives a joined change to a reader who had the entry before it", () => {
    const history = log();
    const [a, b] = typed("ab") as [Uint8Array, Uint8Array];
    const first = history.append("update-a", a, from(1_000));
    if (first.status !== "ok") throw new Error("bad");
    history.append("update-b", b, from(2_000));
    const after = history.read(first.seq, 1e9);
    expect(textOf([a, ...after.updates.map((u) => u.data)])).toBe("ab");
  });

  it("opens the same board however it is paged, with or without a snapshot, and knows what it has", () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 60 }),
        fc.array(fc.nat(30_000), { minLength: 60, maxLength: 60 }),
        fc.integer({ min: 2, max: 9 }),
        fc.integer({ min: 1, max: 500 }),
        (letters, gaps, snapshotEvery, page) => {
          const history = log({ snapshotEvery });
          const updates = typed(letters);
          let at = 0;
          updates.forEach((u, i) => {
            at += gaps[i % gaps.length]!;
            history.append(`update-${i}`, u, from(at));
            // Sent again: nothing new.
            expect(history.append(`update-${i}`, u, from(at + 1))).toMatchObject({ status: "ok", delta: 0 });
          });
          const got: Uint8Array[] = [];
          let after = 0;
          let more = true;
          while (more) {
            const read = history.read(after, page);
            got.push(...read.updates.map((u) => u.data));
            after = read.updates.at(-1)?.seq ?? after;
            more = read.more;
          }
          expect(textOf(got)).toBe(textOf(updates));
          expect(textOf(history.history(0, 1e9).entries.map((e) => e.data))).toBe(textOf(updates));
        },
      ),
      { numRuns: 60 },
    );
  });

  it("refuses what isn't a Yjs update", () => {
    const history = log();
    expect(history.append("update-x", new Uint8Array([1, 2, 3, 4, 5]), from(1))).toEqual({ status: "bad" });
    expect(history.history(0, 1e9).entries).toEqual([]);
  });
});
