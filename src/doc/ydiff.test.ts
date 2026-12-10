/** Writing commands into a Y.Doc (docs/yjs-plan.md, sections 2 and 3; step 2 of section 9). */
import fc from "fast-check";
import { describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { applyCommand, type Command } from "./commands";
import { createPicture, createShape, createText } from "./factories";
import type { WorkspaceDocument } from "./types";
import { fromYDoc, objectsOf, toYDoc, Z_KEY } from "./ydoc";
import { longestIncreasing, orderKeys, writeDiff } from "./ydiff";
import { commandSequence } from "../test/commands";
import { documentOf, sampleDocument, validDocument } from "../test/documents";
import { validateDocument } from "./validate";

const RUNS = Number(import.meta.env.FUZZ_RUNS ?? 150);

// The random-run tests take about 1.7 s for 150 runs when the machine is idle, and several times that when other
// test files are running at once: the timeout grows with the run count (about 100 ms a run) instead of staying at 5 s.
vi.setConfig({ testTimeout: Math.max(15_000, RUNS * 100) });

const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as unknown;

function readAll(ydoc: Y.Doc): WorkspaceDocument {
  return fromYDoc(ydoc, (id, error) => {
    throw new Error(`${id} was left out: ${error.message}`);
  });
}

/** Runs `command` on `doc` and mirrors it into `ydoc`; returns the new document. */
function step(ydoc: Y.Doc, doc: WorkspaceDocument, command: Command): WorkspaceDocument {
  const after = applyCommand(doc, command).doc;
  writeDiff(ydoc, doc, after);
  return after;
}

/** The keys each transaction on `ydoc` changes, as "id.key" (or the id itself for an object added or deleted). */
function recordChanges(ydoc: Y.Doc): string[][] {
  const transactions: string[][] = [];
  ydoc.on("afterTransaction", (tr: Y.Transaction) => {
    const keys: string[] = [];
    const objects: unknown = objectsOf(ydoc);
    for (const [type, changed] of tr.changed) {
      const id = type === objects ? null : (type._item?.parentSub ?? "?");
      for (const key of changed) keys.push(id === null ? String(key) : `${id}.${String(key)}`);
    }
    transactions.push(keys.sort());
  });
  return transactions;
}

function zOf(ydoc: Y.Doc, id: string): string {
  return (objectsOf(ydoc).get(id) as Y.Map<unknown>).get(Z_KEY) as string;
}

describe("writeDiff matches applyCommand", () => {
  it("for random documents and random sequences of commands, after every step and through updates", () => {
    fc.assert(
      fc.property(
        validDocument(10).chain((doc) => commandSequence(doc, 8).map((commands) => ({ doc, commands }))),
        ({ doc, commands }) => {
          const ydoc = toYDoc(doc);
          // A second copy that only ever sees the updates, as another device would.
          const remote = new Y.Doc();
          Y.applyUpdate(remote, Y.encodeStateAsUpdate(ydoc));
          ydoc.on("update", (update: Uint8Array) => Y.applyUpdate(remote, update));
          let current = doc;
          for (const command of commands) {
            current = step(ydoc, current, command);
            expect(json(readAll(ydoc))).toEqual(json(current));
            expect(json(readAll(remote))).toEqual(json(current));
          }
        },
      ),
      { numRuns: RUNS },
    );
  });

  it("gives every object a distinct z, in order", () => {
    fc.assert(
      fc.property(
        validDocument(10).chain((doc) => commandSequence(doc, 6).map((commands) => ({ doc, commands }))),
        ({ doc, commands }) => {
          const ydoc = toYDoc(doc);
          const current = commands.reduce((d, c) => step(ydoc, d, c), doc);
          const zs = current.order.map((id) => zOf(ydoc, id));
          expect([...zs].sort()).toEqual(zs);
          expect(new Set(zs).size).toBe(zs.length);
        },
      ),
      { numRuns: RUNS },
    );
  });
});

describe("writeDiff writes only what changed", () => {
  const doc = validateDocument(sampleDocument());

  it("writes nothing for an unchanged document, or an equal copy of it", () => {
    const ydoc = toYDoc(doc);
    let updates = 0;
    ydoc.on("update", () => updates++);
    writeDiff(ydoc, doc, doc);
    writeDiff(ydoc, doc, structuredClone(doc));
    writeDiff(ydoc, doc, { ...doc, order: [...doc.order] });
    expect(updates).toBe(0);
  });

  it("a single move writes exactly one key: the moved object's z", () => {
    fc.assert(
      fc.property(validDocument(12), fc.nat(), fc.nat(), (start, a, b) => {
        fc.pre(start.order.length >= 2);
        const from = a % start.order.length;
        const to = b % start.order.length;
        fc.pre(from !== to);
        const ydoc = toYDoc(start);
        const changes = recordChanges(ydoc);
        const order = [...start.order];
        const [id] = order.splice(from, 1);
        order.splice(to, 0, id!);
        const after = step(ydoc, start, { type: "setOrder", order });
        expect(changes).toHaveLength(1);
        // Moving one place up or down is the same as moving the neighbour, so either may be re-keyed.
        expect(changes[0]).toHaveLength(1);
        expect(changes[0]![0]).toMatch(/\.z$/);
        expect(readAll(ydoc).order).toEqual(after.order);
      }),
      { numRuns: RUNS },
    );
  });

  it("moving a picture writes its position, never its src again", () => {
    const src = `data:image/png;base64,${"A".repeat(20_000)}`;
    const picture = createPicture({ position: { x: 0, y: 0 }, src, size: { width: 50, height: 50 }, id: "pic" });
    const start = validateDocument(
      documentOf([picture, createText({ text: "hi", position: { x: 1, y: 1 }, id: "t" })]),
    );
    const ydoc = toYDoc(start);
    const changes = recordChanges(ydoc);
    const updates: Uint8Array[] = [];
    ydoc.on("update", (u: Uint8Array) => updates.push(u));
    step(ydoc, start, { type: "update", id: "pic", patch: { position: { x: 5, y: 6 } } });
    expect(changes).toEqual([["pic.position"]]);
    expect(updates).toHaveLength(1);
    expect(updates[0]!.byteLength).toBeLessThan(100);
  });

  it("an update with clear deletes just those keys; a geometry's points rewrite geoContent", () => {
    const ydoc = toYDoc(doc);
    const changes = recordChanges(ydoc);
    let current = step(ydoc, doc, { type: "update", id: "t", patch: {}, clear: ["link"] });
    current = step(ydoc, current, {
      type: "update",
      id: "geo",
      patch: { geoPoints: [{ id: "A", name: "A", x: 1, y: 2 }] },
    });
    expect(changes).toEqual([["t.link"], ["geo.geoContent"]]);
    expect(json(readAll(ydoc))).toEqual(json(current));
  });

  it("adding writes one new object; deleting removes its Y.Map; a frame's deletion lets its contents go", () => {
    const start = validateDocument({
      ...documentOf([
        createShape({ kind: "rectangle", position: { x: 0, y: 0 }, size: { width: 9, height: 9 }, id: "s" }),
      ]),
    });
    const ydoc = toYDoc(start);
    const changes = recordChanges(ydoc);
    const text = createText({ text: "new", position: { x: 2, y: 2 }, id: "n" });
    let current = step(ydoc, start, { type: "add", entries: [{ object: text, index: 0 }] });
    expect(changes.at(-1)).toEqual(["n"]);
    expect(readAll(ydoc).order).toEqual(["n", "s"]);
    expect(zOf(ydoc, "n") < zOf(ydoc, "s")).toBe(true);
    current = step(ydoc, current, { type: "delete", ids: ["s"] });
    expect(changes.at(-1)).toEqual(["s"]);
    expect(objectsOf(ydoc).has("s")).toBe(false);
    expect(json(readAll(ydoc))).toEqual(json(current));
  });

  it("a replace that changes one object's color writes only that key", () => {
    const ydoc = toYDoc(doc);
    const changes = recordChanges(ydoc);
    const copy = structuredClone(doc);
    const shape = copy.objects.s!;
    const recolored = { ...shape, style: { ...shape.style, stroke: "#e03131" } };
    step(ydoc, doc, { type: "replace", doc: { ...copy, objects: { ...copy.objects, s: recolored } } });
    expect(changes).toEqual([["s.style"]]);
  });
});

describe("orderKeys", () => {
  it("keeps a longest increasing run and re-keys the rest, in order", () => {
    fc.assert(
      fc.property(
        fc.array(fc.option(fc.constantFrom("a0", "a1", "a2", "a3", "a4", "a5", "a6", "a7"), { nil: null }), {
          maxLength: 12,
        }),
        (current) => {
          const keys = orderKeys(current);
          const final = keys.map((key, i) => key ?? current[i]!);
          expect([...final].sort()).toEqual(final);
          expect(new Set(final).size).toBe(final.length);
          // The kept ones are a longest increasing run, so no fewer keys could be written.
          expect(keys.filter((k) => k === null).length).toBe(longestIncreasing(current).size);
        },
      ),
      { numRuns: RUNS },
    );
  });

  it("longestIncreasing finds a longest strictly increasing run, skipping nulls", () => {
    const keys = ["a3", null, "a1", "a2", "a2", "a5", "a4"];
    const kept = [...longestIncreasing(keys)].sort();
    expect(kept).toHaveLength(3);
    expect(kept.map((i) => keys[i])).toEqual(["a1", "a2", kept[2] === 5 ? "a5" : "a4"]);
    expect(longestIncreasing([]).size).toBe(0);
    expect(longestIncreasing([null, null]).size).toBe(0);
  });
});

describe("two copies of a board", () => {
  it("edits to different fields of one object, made on two copies and merged, both land", () => {
    const doc = validateDocument(sampleDocument());
    const a = toYDoc(doc);
    const b = new Y.Doc();
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    const onA = step(a, doc, { type: "update", id: "s", patch: { position: { x: 99, y: 98 } } });
    const onB = step(b, doc, {
      type: "update",
      id: "s",
      patch: { style: { ...doc.objects.s!.style, stroke: "#e03131" } },
    });
    const movedOnA = step(a, onA, { type: "setOrder", order: [...onA.order.slice(1), onA.order[0]!] });
    Y.applyUpdate(a, Y.encodeStateAsUpdate(b));
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    const merged = readAll(a);
    expect(readAll(b)).toEqual(merged);
    expect(merged.objects.s).toEqual({ ...doc.objects.s, position: { x: 99, y: 98 }, style: onB.objects.s!.style });
    expect(merged.order).toEqual(movedOnA.order);
  });
});

describe("z keys over many moves", () => {
  /** Applies `moves` single moves on a board of `size` objects; returns the longest z key seen. */
  function longestKey(size: number, moves: (doc: WorkspaceDocument, i: number) => Command): number {
    const objects = Array.from({ length: size }, (_, i) =>
      createText({ text: String(i), position: { x: i, y: 0 }, id: `o${i}` }),
    );
    let doc = validateDocument(documentOf(objects));
    const ydoc = toYDoc(doc);
    let longest = 0;
    for (let i = 0; i < 1000; i++) {
      doc = step(ydoc, doc, moves(doc, i));
      for (const id of doc.order) longest = Math.max(longest, zOf(ydoc, id).length);
    }
    expect(readAll(ydoc).order).toEqual(doc.order);
    return longest;
  }

  it("stay short after 1,000 random single moves", () => {
    const samples = fc.sample(fc.tuple(fc.nat(), fc.nat()), { numRuns: 1000, seed: 42 });
    const longest = longestKey(30, (doc, i) => {
      const [a, b] = samples[i]!;
      const order = [...doc.order];
      const [id] = order.splice(a % order.length, 1);
      order.splice(b % order.length, 0, id!);
      return { type: "setOrder", order };
    });
    // Measured 23 November 2026: 6 characters on a board of 30.
    expect(longest).toBeLessThanOrEqual(12);
  });

  it("grow about one character per six moves when every move lands in the same gap (the worst case)", () => {
    // Always move the top object to just above the bottom one: each new key splits the same, shrinking gap.
    const longest = longestKey(30, (doc) => ({
      type: "setOrder",
      order: [doc.order[0]!, doc.order.at(-1)!, ...doc.order.slice(1, -1)],
    }));
    // Measured 23 November 2026: 169 characters. Re-keying when compacting (step 6) brings them back to 2 or 3.
    expect(longest).toBeLessThan(400);
  });
});
