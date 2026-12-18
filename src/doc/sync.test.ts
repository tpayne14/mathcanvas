/**
 * Two (or three) stores exchanging Yjs updates (docs/yjs-plan.md, section 9,
 * step 4): edits converge, each person undoes only their own changes, and
 * moving one object at once never duplicates it.
 */
import fc from "fast-check";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { createActions } from "./actions";
import { checkLink, linkHolds, linkKey, linksOf } from "./connections";
import {
  createEquation,
  createFrame,
  createGeometry,
  createGraph,
  createNote,
  createGlossaryCard,
  createPicture,
  createShape,
  createSystem,
  createTable,
  createTiles,
} from "./factories";
import {
  createGridMath,
  newCell,
  newRows,
  withCellRemoved,
  withContent,
  withRowInserted,
  withRowRemoved,
} from "./gridMath";
import { addTiles, deleteTiles, flipTiles, moveTiles, pieceList, turnTiles } from "./tilePieces";
import type { WorkspaceStore } from "./store";
import { backdropDoc, liveDoc, pageObjectIds, shownDoc } from "./pages";
import { TEMPLATE_IDS } from "./templates";
import { DEFAULT_PAGE_ID, NOTE_COLORS, pageOf, pagesOf, TILE_KINDS, TILE_PIECES_MAX } from "./types";
import type { DocObject, Figure, GeoPoint, Geometry, GridMath, Shape, Tiles, WorkspaceDocument } from "./types";
import { validateObject } from "./validate";
import { fromYDoc, objectsOf } from "./ydoc";
import { anyCommand } from "../test/commands";
import { documentOf, validDocument } from "../test/documents";
import { Network, type Message } from "../test/network";

const RUNS = Number(import.meta.env.FUZZ_RUNS ?? 100);

const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as unknown;

afterEach(() => {
  vi.restoreAllMocks();
});

const shapes = (n: number) =>
  Array.from({ length: n }, (_, i) => createShape({ kind: "rectangle", position: { x: i * 100, y: 0 }, id: `s${i}` }));

/** Checks that every store shows the same, sound document, and the one a fresh read of its Y.Doc gives. */
function expectConverged(stores: readonly WorkspaceStore[]): WorkspaceDocument {
  const first = stores[0]!.getState().doc;
  for (const store of stores) {
    const { doc, ydoc } = store.getState();
    expect(json(doc)).toEqual(json(first));
    // The store rebuilds only what changed; reading the whole Y.Doc again gives the same.
    expect(json(doc)).toEqual(json(fromYDoc(ydoc)));
    expect(new Set(doc.order).size).toBe(doc.order.length);
    expect([...doc.order].sort()).toEqual(Object.keys(doc.objects).sort());
    for (const id of doc.order) {
      const obj = doc.objects[id]!;
      expect(json(validateObject(obj, id))).toEqual(json(obj));
      if (obj.frameId !== undefined) expect(doc.objects[obj.frameId]?.type).toBe("frame");
      // A link is only ever to a graph that's there, even when the other store deleted it meanwhile.
      const graph =
        obj.type === "table" || obj.type === "equation" || obj.type === "system" ? obj.graphLink : undefined;
      if (graph !== undefined) expect(doc.objects[graph]?.type).toBe("graph");
      // A table is filled from a graph only while linked to one.
      if (obj.type === "table" && obj.fillY) expect(obj.graphLink).toBeDefined();
    }
    // Links: only ever of one of the three kinds, with both ends there, filed under their own key.
    for (const [key, link] of Object.entries(doc.links ?? {})) {
      expect(key).toBe(linkKey(link));
      expect(linkHolds(doc, link)).toBe(true);
      expect(checkLink(doc, link).ok).toBe(true);
    }
    expect(linksOf(doc).length).toBeLessThanOrEqual(500);
    // Pages: distinct, never fewer than one, and every object shown on exactly one of them.
    const pages = pagesOf(doc);
    expect(new Set(pages.map((p) => p.id)).size).toBe(pages.length);
    expect(pages.length).toBeGreaterThanOrEqual(1);
    for (const id of doc.order) expect(pages.map((p) => p.id)).toContain(pageOf(doc, doc.objects[id]!));
    const shown = pages.flatMap((p) => pageObjectIds(doc, p.id));
    expect([...shown].sort()).toEqual([...doc.order].sort());
  }
  return first;
}

const position = (store: WorkspaceStore, id: string) => store.getState().doc.objects[id]?.position;

/** Two stores on one board of three rectangles. */
function pair(objects: readonly DocObject[] = shapes(3)) {
  const net = new Network();
  const a = net.join(documentOf(objects));
  const b = net.join();
  return { net, a, b, actionsA: createActions(a), actionsB: createActions(b) };
}

describe("the test network", () => {
  it("starts every store on the same board, with nothing to undo", () => {
    const { a, b } = pair();
    expectConverged([a, b]);
    expect(b.getState().doc.order).toEqual(["s0", "s1", "s2"]);
    expect(b.getState().past).toHaveLength(0);
  });

  it("delivers at once, held back, merged, and to a store that comes back online", () => {
    const { net, a, b, actionsA, actionsB } = pair();
    actionsA.moveTo("s0", { x: 1, y: 1 });
    expect(position(b, "s0")).toEqual({ x: 1, y: 1 });

    net.hold();
    actionsA.moveTo("s0", { x: 2, y: 2 });
    actionsA.moveTo("s1", { x: 3, y: 3 });
    expect(position(b, "s0")).toEqual({ x: 1, y: 1 });
    net.deliver({ merge: true });
    expect(position(b, "s0")).toEqual({ x: 2, y: 2 });
    expect(position(b, "s1")).toEqual({ x: 3, y: 3 });

    net.release();
    net.offline(b);
    actionsB.moveTo("s2", { x: 4, y: 4 });
    expect(position(a, "s2")).toEqual({ x: 200, y: 0 });
    net.online(b);
    expect(position(a, "s2")).toEqual({ x: 4, y: 4 });
    expect(net.waiting).toHaveLength(0);
  });
});

describe("edits converge", () => {
  it("three stores running random commands, undos and redos offline, then exchanging updates in any order, end the same", () => {
    // Each step: which store, then a command (2..9), an undo (0), a redo (1), or some updates delivered (10).
    const op = fc.tuple(fc.nat(2), fc.nat(10));
    fc.assert(
      fc.property(
        validDocument(8),
        fc.array(op, { minLength: 1, maxLength: 16 }),
        // Client ids from the seed, so a failure replays (they decide which concurrent change wins).
        fc.uniqueArray(fc.integer({ min: 1, max: 2 ** 32 - 1 }), { minLength: 3, maxLength: 3 }),
        fc.gen(),
        (start, ops, ids, g) => {
          const net = new Network();
          const stores = [net.join(start, ids[0]), net.join(undefined, ids[1]), net.join(undefined, ids[2])];
          net.hold();
          const shuffle = (messages: readonly Message[]) =>
            g(() => fc.shuffledSubarray([...messages], { minLength: messages.length, maxLength: messages.length }));
          for (const [who, kind] of ops) {
            const state = stores[who]!.getState();
            if (kind === 0) state.undo();
            else if (kind === 1) state.redo();
            else if (kind === 10) net.deliver({ choose: (messages) => g(() => fc.shuffledSubarray([...messages])) });
            else {
              // A command made for this store's own board, as it is now.
              const command = g(() => anyCommand(state.doc));
              state.execute(command, "step");
            }
          }
          net.deliver({ choose: shuffle });
          expect(net.waiting).toHaveLength(0);
          const doc = expectConverged(stores);
          // Nothing was left out: every object in the Y.Doc read back as valid.
          expect(doc.order).toHaveLength(objectsOf(stores[0]!.getState().ydoc).size);
        },
      ),
      // No shrinking: shrinking a failure here (fc.gen's history) ran CI out of memory. The seed is still reported.
      { numRuns: RUNS, endOnFailure: true },
    );
  });

  it("two stores editing different fields of one object offline both land", () => {
    const { net, a, b, actionsA, actionsB } = pair();
    net.hold();
    actionsA.moveTo("s1", { x: 5, y: 5 });
    actionsB.setStyle("s1", { stroke: "#e03131" });
    net.release();
    const doc = expectConverged([a, b]);
    expect(doc.objects.s1).toMatchObject({ position: { x: 5, y: 5 }, style: { stroke: "#e03131" } });
  });

  it("a shape's text size is a command, synced, undoable, and kept by the load check", () => {
    const { net, a, b, actionsA } = pair([
      createShape({ kind: "rectangle", position: { x: 0, y: 0 }, id: "s0", text: "hello" }),
    ]);
    net.hold();
    expect(actionsA.setFontSize("s0", 36)).toBe(true);
    net.release();
    const doc = expectConverged([a, b]);
    expect(doc.objects.s0).toMatchObject({ fontSize: 36 });
    expect(json(validateObject(doc.objects.s0, "s0"))).toEqual(json(doc.objects.s0));
    // A size that isn't a positive number is refused by the load check.
    expect(() => validateObject({ ...doc.objects.s0, fontSize: -4 }, "s0")).toThrow();
    actionsA.undo();
    expect(expectConverged([a, b]).objects.s0).not.toHaveProperty("fontSize");
  });

  it("two stores changing the same field offline end with one of the two values, the same on both", () => {
    const { net, a, b, actionsA, actionsB } = pair();
    net.hold();
    actionsA.moveTo("s1", { x: 5, y: 5 });
    actionsB.moveTo("s1", { x: 9, y: 9 });
    net.deliver({ choose: (messages) => [...messages].reverse() });
    const doc = expectConverged([a, b]);
    expect([
      { x: 5, y: 5 },
      { x: 9, y: 9 },
    ]).toContainEqual(doc.objects.s1?.position);
  });
});

describe("moving one object at once", () => {
  it("never duplicates it: it ends in one of the two places, the same on both", () => {
    fc.assert(
      fc.property(fc.integer({ min: 2, max: 8 }), fc.nat(), fc.nat(), fc.nat(), fc.boolean(), (n, m, p, q, reverse) => {
        const { net, a, b } = pair(shapes(n));
        const id = `s${m % n}`;
        const place = (store: WorkspaceStore, to: number) => {
          const order = store.getState().doc.order.filter((other) => other !== id);
          order.splice(to % n, 0, id);
          store.getState().execute({ type: "setOrder", order }, "Moved");
          return order;
        };
        net.hold();
        const orderA = place(a, p);
        const orderB = place(b, q);
        net.deliver({ choose: (messages) => (reverse ? [...messages].reverse() : messages) });
        const doc = expectConverged([a, b]);
        expect(doc.order.filter((other) => other === id)).toHaveLength(1);
        expect([orderA, orderB]).toContainEqual(doc.order);
      }),
      { numRuns: RUNS },
    );
  });

  it("a move and a delete of the same object leave it gone, with no id left in the order", () => {
    const { net, a, b, actionsA } = pair();
    net.hold();
    actionsA.applyChanges([{ kind: "reorder", order: ["s1", "s0", "s2"] }]);
    b.getState().execute({ type: "delete", ids: ["s1"] }, "Removed");
    net.release();
    const doc = expectConverged([a, b]);
    expect(doc.order).toEqual(["s0", "s2"]);
  });
});

describe("one deletes an object while the other edits it", () => {
  it("the delete wins on both (an edit inside a deleted Y.Map is dropped), and undoing the delete brings back the object as it was", () => {
    const { net, a, b, actionsA, actionsB } = pair();
    net.hold();
    actionsA.remove(["s1"]);
    actionsB.moveTo("s1", { x: 7, y: 7 });
    actionsB.setStyle("s1", { stroke: "#e03131" });
    net.deliver({ choose: (messages) => [...messages].reverse() });
    let doc = expectConverged([a, b]);
    expect(doc.objects.s1).toBeUndefined();
    // B's edits are still B's steps, but there's nothing of them left to undo.
    expect(b.getState().past).toHaveLength(2);
    expect(actionsB.undo()).toBe(false);
    expect(b.getState().past).toHaveLength(0);

    net.release();
    actionsA.undo();
    doc = expectConverged([a, b]);
    // A's undo restores what A deleted: B's edits, made after, aren't part of it.
    expect(doc.objects.s1?.position).toEqual({ x: 100, y: 0 });
    expect(doc.order).toEqual(["s0", "s1", "s2"]);
  });

  it("redoing an add after the other moved it while it was undone brings it back whole", () => {
    const { net, a, b, actionsA, actionsB } = pair();
    const added = actionsA.addShape({ kind: "ellipse", position: { x: 50, y: 50 } });
    net.hold();
    actionsA.undo();
    actionsB.moveTo(added.id, { x: 60, y: 60 });
    net.release();
    expect(expectConverged([a, b]).objects[added.id]).toBeUndefined();
    expect(actionsA.redo()).toBe(true);
    const doc = expectConverged([a, b]);
    expect(doc.objects[added.id]?.position).toEqual({ x: 50, y: 50 });
    expect(doc.order).toHaveLength(4);
  });

  it("a frame deleted while something is put in it leaves that thing in no frame", () => {
    const frame = createFrame({ position: { x: 0, y: 0 }, size: { width: 500, height: 500 }, id: "fr" });
    const { net, a, b, actionsA } = pair([...shapes(2), frame]);
    net.hold();
    actionsA.remove(["fr"]);
    b.getState().execute({ type: "update", id: "s0", patch: { frameId: "fr" } }, "Put in frame");
    expect(b.getState().doc.objects.s0?.frameId).toBe("fr");
    net.deliver({ choose: (messages) => [...messages].reverse() });
    const doc = expectConverged([a, b]);
    expect(doc.objects.fr).toBeUndefined();
    expect(doc.objects.s0).not.toHaveProperty("frameId");
  });
});

describe("each person undoes only their own changes", () => {
  it("different objects, then one object's different fields, then the same field; undo, then redo", () => {
    const { a, b, actionsA, actionsB } = pair();
    actionsA.moveTo("s0", { x: 1, y: 1 });
    actionsB.moveTo("s1", { x: 2, y: 2 });
    actionsA.moveTo("s2", { x: 3, y: 3 });
    actionsB.setStyle("s2", { stroke: "#e03131" });
    expect(a.getState().past).toHaveLength(2);
    expect(b.getState().past).toHaveLength(2);

    // A undoes its move of s2: B's color on s2 stays, and so does B's move of s1.
    expect(actionsA.undo()).toBe(true);
    expect(a.getState().lastEvent).toMatchObject({ kind: "undo", label: expect.stringContaining("(3, 3)") });
    let doc = expectConverged([a, b]);
    expect(doc.objects.s2).toMatchObject({ position: { x: 200, y: 0 }, style: { stroke: "#e03131" } });
    expect(doc.objects.s1?.position).toEqual({ x: 2, y: 2 });
    expect(doc.objects.s0?.position).toEqual({ x: 1, y: 1 });
    expect(actionsA.undo()).toBe(true);
    doc = expectConverged([a, b]);
    expect(doc.objects.s0?.position).toEqual({ x: 0, y: 0 });
    expect(doc.objects.s1?.position).toEqual({ x: 2, y: 2 });
    expect(actionsA.undo()).toBe(false);
    // B's history is untouched by A's undos.
    expect(b.getState().past).toHaveLength(2);
    expect(b.getState().future).toHaveLength(0);

    expect(actionsA.redo()).toBe(true);
    expect(actionsA.redo()).toBe(true);
    doc = expectConverged([a, b]);
    expect(doc.objects.s0?.position).toEqual({ x: 1, y: 1 });
    expect(doc.objects.s2).toMatchObject({ position: { x: 3, y: 3 }, style: { stroke: "#e03131" } });

    // The same field: A moves s1 (B moved it before), and B's undo leaves A's move.
    actionsA.moveTo("s1", { x: 8, y: 8 });
    expect(actionsB.undo()).toBe(true); // B's color on s2
    expect(actionsB.undo()).toBe(false); // B's move of s1 was overwritten by A's: nothing of it to undo
    doc = expectConverged([a, b]);
    expect(doc.objects.s1?.position).toEqual({ x: 8, y: 8 });
    expect(doc.objects.s2?.style).not.toMatchObject({ stroke: "#e03131" });
    expect(actionsA.undo()).toBe(true);
    // A's undo gives back the value A overwrote: B's (B can't undo it any more, so it stays).
    expect(expectConverged([a, b]).objects.s1?.position).toEqual({ x: 2, y: 2 });
  });

  it("A's undo of a field B changed after it leaves B's value, and an Undo press undoes one step and says which", () => {
    const { a, b, actionsA, actionsB } = pair();
    actionsA.moveTo("s0", { x: 1, y: 1 });
    actionsA.moveTo("s1", { x: 5, y: 5 });
    actionsB.moveTo("s1", { x: 9, y: 9 }); // merged on top of A's move
    expect(a.getState().past.map((entry) => entry.label)).toEqual([
      "Moved Rectangle to (1, 1)",
      "Moved Rectangle to (5, 5)",
    ]);

    // A's move of s1 has nothing left to undo (B's value is there now). Undo
    // drops that step and undoes the one before it, and says so.
    expect(actionsA.undo()).toBe(true);
    expect(a.getState().lastEvent).toMatchObject({ kind: "undo", label: "Moved Rectangle to (1, 1)" });
    const doc = expectConverged([a, b]);
    expect(doc.objects.s1?.position).toEqual({ x: 9, y: 9 });
    expect(doc.objects.s0?.position).toEqual({ x: 0, y: 0 });
    expect(a.getState().past).toHaveLength(0);
    expect(a.getState().future.map((entry) => entry.label)).toEqual(["Moved Rectangle to (1, 1)"]);

    expect(actionsA.redo()).toBe(true);
    expect(a.getState().lastEvent).toMatchObject({ kind: "redo", label: "Moved Rectangle to (1, 1)" });
    expect(expectConverged([a, b]).objects.s0?.position).toEqual({ x: 1, y: 1 });
  });

  it("an offline undo and a concurrent change to the same field: one wins, the same on both", () => {
    const { net, a, b, actionsA, actionsB } = pair();
    actionsA.moveTo("s1", { x: 5, y: 5 });
    net.hold();
    actionsB.moveTo("s1", { x: 9, y: 9 });
    actionsA.undo(); // offline: A sees its own move taken back
    expect(position(a, "s1")).toEqual({ x: 100, y: 0 });
    net.deliver({ choose: (messages) => [...messages].reverse() });
    // A's undo and B's move are concurrent writes of one key: Yjs picks one (by client id), the same on both.
    expect([
      { x: 100, y: 0 },
      { x: 9, y: 9 },
    ]).toContainEqual(expectConverged([a, b]).objects.s1?.position);
  });
});

describe("remote changes and the canvas", () => {
  it("keep the other objects' references, and leave past, future and lastEvent alone", () => {
    const { b, actionsA, actionsB } = pair();
    actionsB.moveTo("s2", { x: 1, y: 1 });
    actionsB.undo();
    actionsB.moveTo("s0", { x: 2, y: 2 });
    actionsB.undo();
    const before = b.getState();
    expect(before.future).toHaveLength(1);
    actionsA.moveTo("s1", { x: 3, y: 3 });
    const after = b.getState();
    expect(after.doc.objects.s1?.position).toEqual({ x: 3, y: 3 });
    expect(after.doc.objects.s0).toBe(before.doc.objects.s0);
    expect(after.doc.objects.s2).toBe(before.doc.objects.s2);
    expect(after.doc.order).toBe(before.doc.order);
    expect(after.past).toBe(before.past);
    expect(after.future).toBe(before.future);
    expect(after.lastEvent).toBe(before.lastEvent);
    expect(after.log).toBe(before.log);
    // Someone else's edit doesn't take away what this store can redo.
    expect(actionsB.redo()).toBe(true);
    expect(position(b, "s0")).toEqual({ x: 2, y: 2 });
  });

  it("drop a removed object from the selection", () => {
    const { a, b, actionsA } = pair();
    b.getState().select(["s0", "s1"]);
    actionsA.remove(["s1"]);
    expect(b.getState().selection).toEqual(["s0"]);
    expect(a.getState().doc.objects.s1).toBeUndefined();
  });
});

describe("geometry under concurrent edits", () => {
  const style = { color: "#1e1e1e", filled: false, dashed: false };
  const pt = (id: string, x: number, y: number): GeoPoint => ({ id, name: id.toUpperCase(), x, y });
  const triangle = (id: string, ids: string[]): Figure => ({ id, type: "polygon", vertexIds: ids, style });
  const geometry = (): Geometry => ({
    ...createGeometry({ position: { x: 0, y: 0 }, id: "geo" }),
    geoPoints: [pt("a", 0, 0), pt("b", 4, 0), pt("c", 0, 3)],
    figures: [triangle("t", ["a", "b", "c"])],
  });

  it("points and figures stay consistent: one side's whole content wins, and other fields both land", () => {
    for (const reverse of [false, true]) {
      const { net, a, b } = pair([validateObject(geometry(), "geo")]);
      net.hold();
      // A deletes point c and with it the triangle; B adds a point d and a second triangle using c.
      a.getState().execute(
        { type: "update", id: "geo", patch: { geoPoints: [pt("a", 0, 0), pt("b", 4, 0)], figures: [] } },
        "Deleted C",
      );
      b.getState().execute(
        {
          type: "update",
          id: "geo",
          patch: {
            geoPoints: [pt("a", 0, 0), pt("b", 4, 0), pt("c", 0, 3), pt("d", 4, 3)],
            figures: [triangle("t", ["a", "b", "c"]), triangle("u", ["b", "c", "d"])],
            showCoordinates: true,
          },
        },
        "Added D",
      );
      a.getState().execute({ type: "update", id: "geo", patch: { lengthUnit: "cm" } }, "Unit");
      net.deliver({ choose: (messages) => (reverse ? [...messages].reverse() : messages) });
      const geo = expectConverged([a, b]).objects.geo as Geometry;
      const ids = new Set(geo.geoPoints.map((p) => p.id));
      for (const figure of geo.figures)
        if (figure.type === "polygon") for (const v of figure.vertexIds) expect(ids).toContain(v);
      expect([2, 4]).toContain(geo.geoPoints.length);
      expect(geo).toMatchObject({ showCoordinates: true, lengthUnit: "cm" });
    }
  });
});

describe("a shape's kind and points", () => {
  it("stay together: a box turned into an arrow on one side and changed on the other never loses the arrow's points", () => {
    for (const reverse of [false, true]) {
      const { net, a, b } = pair(shapes(1));
      net.hold();
      a.getState().execute(
        {
          type: "update",
          id: "s0",
          patch: {
            kind: "arrow",
            points: [
              { x: 0, y: 0 },
              { x: 80, y: 40 },
            ],
          },
        },
        "Arrow",
      );
      b.getState().execute({ type: "update", id: "s0", patch: { kind: "ellipse", label: "B" } }, "Oval");
      net.deliver({ choose: (messages) => (reverse ? [...messages].reverse() : messages) });
      const doc = expectConverged([a, b]);
      // One side's kind and points win together, and the object is never left out.
      expect(doc.order).toEqual(["s0"]);
      const s0 = doc.objects.s0 as Shape;
      expect(s0.kind === "arrow" ? s0.points.length : 0).toBe(s0.kind === "arrow" ? 2 : 0);
      expect(s0.label).toBe("B");
    }
  });
});

describe("invalid data from someone else", () => {
  it("doesn't crash the receiver: the object is left out (with a warning) until a valid value arrives", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const picture = createPicture({
      position: { x: 0, y: 0 },
      src: "data:image/png;base64,AAAA",
      size: { width: 5, height: 5 },
      id: "pic",
    });
    const { a, b, actionsB } = pair([...shapes(2), picture]);
    b.getState().select(["pic", "s0"]);
    // Someone writes straight into their Y.Doc, past every command and check.
    const bad = a.getState().ydoc.getMap("objects").get("pic") as Y.Map<unknown>;
    bad.set("src", "javascript:alert(1)");

    for (const store of [a, b]) {
      const { doc } = store.getState();
      expect(doc.objects.pic).toBeUndefined();
      expect(doc.order).toEqual(["s0", "s1"]);
    }
    expect(warn).toHaveBeenCalled();
    expect(b.getState().selection).toEqual(["s0"]);
    expectConverged([a, b]);
    // The bad value is still in both Y.Docs: an update can't be half-accepted.
    expect((b.getState().ydoc.getMap("objects").get("pic") as Y.Map<unknown>).get("src")).toBe("javascript:alert(1)");

    // The receiver keeps working, and the object comes back once it's valid again.
    actionsB.moveTo("s0", { x: 1, y: 1 });
    bad.set("src", "data:image/png;base64,BBBB");
    const doc = expectConverged([a, b]);
    expect(doc.objects.pic).toMatchObject({ src: "data:image/png;base64,BBBB" });
    expect(doc.order).toEqual(["s0", "s1", "pic"]);
  });

  it("a junk value where an object should be is left out too", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { a, b } = pair();
    a.getState().ydoc.getMap("objects").set("junk", { type: "shape", position: "nowhere" });
    a.getState().ydoc.getMap("objects").set("s1", 42);
    for (const store of [a, b]) expect(store.getState().doc.order).toEqual(["s0", "s2"]);
    expectConverged([a, b]);
  });
});

describe("pages under concurrent edits", () => {
  const lessonPair = () => {
    const net = new Network();
    const a = net.join({
      ...documentOf([...shapes(2), { ...shapes(3)[2]!, page: "pb" }]),
      pages: [
        { id: DEFAULT_PAGE_ID, name: "" },
        { id: "pb", name: "" },
      ],
    });
    const b = net.join();
    return { net, a, b, actionsA: createActions(a), actionsB: createActions(b) };
  };

  it("start on the same pages, and each store looks at its own", () => {
    const { a, b, actionsA, actionsB } = lessonPair();
    expect(pagesOf(b.getState().doc).map((p) => p.id)).toEqual([DEFAULT_PAGE_ID, "pb"]);
    actionsA.goToPage(2);
    expect(shownDoc(a.getState()).order).toEqual(["s2"]);
    expect(shownDoc(b.getState()).order).toEqual(["s0", "s1"]);
    // B draws on its own page while A is on the other: each sees its own page, and both boards agree.
    actionsB.addShape({ kind: "rectangle", position: { x: 1, y: 1 } });
    expect(shownDoc(a.getState()).order).toEqual(["s2"]);
    expect(shownDoc(b.getState()).order).toHaveLength(3);
    expectConverged([a, b]);
  });

  it("two pages added at once both land, in the same order on both", () => {
    const { net, a, b, actionsA, actionsB } = lessonPair();
    net.hold();
    const pa = actionsA.addPage("From A")!;
    const pb = actionsB.addPage("From B")!;
    net.deliver({ merge: true });
    const doc = expectConverged([a, b]);
    const ids = pagesOf(doc).map((p) => p.id);
    expect(ids).toHaveLength(4);
    expect(ids).toContain(pa.id);
    expect(ids).toContain(pb.id);
    // Each undoes only its own page.
    a.getState().undo();
    net.deliver({ merge: true });
    const after = expectConverged([a, b]);
    expect(pagesOf(after).map((p) => p.id)).toContain(pb.id);
    expect(pagesOf(after).map((p) => p.id)).not.toContain(pa.id);
  });

  it("a page deleted while the other draws on it: the drawing goes with it or lands on the first page, the same on both", () => {
    const { net, a, b, actionsA, actionsB } = lessonPair();
    actionsB.goToPage(2);
    net.hold();
    actionsA.goToPage(2);
    actionsA.deletePage("pb");
    actionsB.addObjects([createShape({ kind: "rectangle", position: { x: 5, y: 5 }, id: "late" })]);
    net.deliver({ merge: true });
    const doc = expectConverged([a, b]);
    expect(pagesOf(doc).map((p) => p.id)).toEqual([DEFAULT_PAGE_ID]);
    // What was drawn on the deleted page is still on the board, shown on the page that is left.
    expect(doc.objects.late).toBeDefined();
    expect(pageOf(doc, doc.objects.late!)).toBe(DEFAULT_PAGE_ID);
    expect(doc.objects.s2).toBeUndefined();
    // Both stores look at the page that is left.
    expect(shownDoc(a.getState()).order).toContain("late");
    expect(shownDoc(b.getState()).order).toContain("late");
  });

  it("two names for one page: one wins, the same on both; a move and a rename both land", () => {
    const { net, a, b, actionsA, actionsB } = lessonPair();
    net.hold();
    actionsA.renamePage("Alpha", "pb");
    actionsB.renamePage("Beta", "pb");
    actionsA.movePage(1, "pb");
    net.deliver({ merge: true });
    const doc = expectConverged([a, b]);
    expect(["Alpha", "Beta"]).toContain(pagesOf(doc).find((p) => p.id === "pb")!.name);
    expect(pagesOf(doc)[0]!.id).toBe("pb");
  });

  it("a page deleted on one side and undone there comes back with its drawing on both", () => {
    const { a, b, actionsA } = lessonPair();
    actionsA.goToPage(2);
    actionsA.deletePage();
    expect(b.getState().doc.objects.s2).toBeUndefined();
    actionsA.undo();
    const doc = expectConverged([a, b]);
    expect(pagesOf(doc).map((p) => p.id)).toEqual([DEFAULT_PAGE_ID, "pb"]);
    expect(pageOf(doc, doc.objects.s2!)).toBe("pb");
  });

  it("random page changes, drawing on whichever page each store is looking at, undos and redos, end the same on three stores", () => {
    // Each step: which store, then: 0 undo, 1 redo, 2 add a page, 3 delete a page, 4 name one, 5 move one,
    // 6 draw, 7 go to another page, 8 deliver some updates.
    const op = fc.tuple(fc.nat(2), fc.nat(8), fc.nat(9));
    fc.assert(
      fc.property(
        fc.array(op, { minLength: 1, maxLength: 24 }),
        fc.uniqueArray(fc.integer({ min: 1, max: 2 ** 32 - 1 }), { minLength: 3, maxLength: 3 }),
        fc.gen(),
        (ops, ids, g) => {
          const net = new Network();
          const start: WorkspaceDocument = {
            ...documentOf(shapes(2)),
            pages: [
              { id: DEFAULT_PAGE_ID, name: "" },
              { id: "pb", name: "" },
            ],
          };
          const stores = [net.join(start, ids[0]), net.join(undefined, ids[1]), net.join(undefined, ids[2])];
          const actions = stores.map((s) => createActions(s));
          net.hold();
          let n = 0;
          for (const [who, kind, pick] of ops) {
            const state = stores[who]!.getState();
            const act = actions[who]!;
            const pages = pagesOf(state.doc);
            const page = pages[pick % pages.length]!;
            if (kind === 0) state.undo();
            else if (kind === 1) state.redo();
            else if (kind === 2) act.addPage(`p${n++}`);
            else if (kind === 3) act.deletePage(page.id);
            else if (kind === 4) act.renamePage(`n${n++}`, page.id);
            else if (kind === 5) act.movePage((pick % 4) + 1, page.id);
            else if (kind === 6)
              act.addObjects([createShape({ kind: "rectangle", position: { x: n, y: 0 }, id: `d${who}-${n++}` })]);
            else if (kind === 7) act.goToPage(page.id);
            else net.deliver({ choose: (messages) => g(() => fc.shuffledSubarray([...messages])) });
          }
          net.deliver({
            choose: (messages) =>
              g(() => fc.shuffledSubarray([...messages], { minLength: messages.length, maxLength: messages.length })),
          });
          expect(net.waiting).toHaveLength(0);
          const doc = expectConverged(stores);
          expect(doc.order).toHaveLength(objectsOf(stores[0]!.getState().ydoc).size);
          // Whatever page each store was on, it shows a page the board has, with only that page's objects.
          for (const store of stores) {
            const state = store.getState();
            const shown = shownDoc(state);
            const ids = pagesOf(state.doc).map((p) => p.id);
            for (const id of shown.order) expect(ids).toContain(pageOf(state.doc, state.doc.objects[id]!));
          }
        },
      ),
      { numRuns: RUNS, endOnFailure: true },
    );
  });
});

describe("the locked background under concurrent edits", () => {
  it("random moves to and from the background, clears, page changes, undos and redos end the same on three stores, and each store's views split its page cleanly", () => {
    // Each step: which store, then: 0 undo, 1 redo, 2 put on the background, 3 take off, 4 draw, 5 clear,
    // 6 unlock or lock, 7 add or delete a page, 8 deliver some updates.
    const op = fc.tuple(fc.nat(2), fc.nat(8), fc.nat(9));
    fc.assert(
      fc.property(
        fc.array(op, { minLength: 1, maxLength: 24 }),
        fc.uniqueArray(fc.integer({ min: 1, max: 2 ** 32 - 1 }), { minLength: 3, maxLength: 3 }),
        fc.gen(),
        (ops, ids, g) => {
          const net = new Network();
          const stores = [
            net.join(documentOf(shapes(3)), ids[0]),
            net.join(undefined, ids[1]),
            net.join(undefined, ids[2]),
          ];
          // The second store is a student's: what it adds carries `byStudent`, and merges like any other key.
          const actions = stores.map((s, i) => createActions(s, () => i === 1));
          net.hold();
          let n = 0;
          for (const [who, kind, pick] of ops) {
            const state = stores[who]!.getState();
            const act = actions[who]!;
            const ordered = state.doc.order;
            const some = ordered.length ? [ordered[pick % ordered.length]!] : [];
            if (kind === 0) state.undo();
            else if (kind === 1) state.redo();
            else if (kind === 2) act.setBackground(some, true);
            else if (kind === 3) act.setBackground(some, false);
            else if (kind === 4 && pick % 3 === 0)
              act.addTemplate(TEMPLATE_IDS[pick % TEMPLATE_IDS.length]!, { newPage: pick % 2 === 0 });
            else if (kind === 4 && pick % 3 === 1)
              act.addWorksheet(
                Array.from({ length: (pick % 3) + 1 }, () => ({
                  src: "data:image/png;base64,AA==",
                  width: 600,
                  height: 800,
                  text: "x",
                })),
              );
            else if (kind === 4)
              act.addObjects([createShape({ kind: "rectangle", position: { x: n, y: 0 }, id: `d${who}-${n++}` })]);
            else if (kind === 5) act.clear();
            else if (kind === 6) act.editBackground(pick % 2 === 0);
            else if (kind === 7) {
              if (pick % 2 === 0) act.addPage();
              else act.deletePage(pagesOf(state.doc)[pick % pagesOf(state.doc).length]!.id);
            } else net.deliver({ choose: (messages) => g(() => fc.shuffledSubarray([...messages])) });
          }
          net.deliver({
            choose: (messages) =>
              g(() => fc.shuffledSubarray([...messages], { minLength: messages.length, maxLength: messages.length })),
          });
          expect(net.waiting).toHaveLength(0);
          expectConverged(stores);
          for (const store of stores) {
            const state = store.getState();
            const page = shownDoc(state);
            const live = liveDoc(state);
            const back = backdropDoc(state);
            if (state.editBackground) {
              // Unlocked: everything is reachable, and nothing is drawn behind it twice.
              expect([...live.order].sort()).toEqual([...page.order].sort());
              expect(back).toBeNull();
            } else {
              // Locked: what is reached and what is behind it are the page, with nothing in both.
              const behind = back?.order ?? [];
              expect([...live.order, ...behind].sort()).toEqual([...page.order].sort());
              for (const id of live.order) expect(live.objects[id]!.onBackground).toBeUndefined();
              for (const id of behind) expect(back!.objects[id]!.onBackground).toBe(true);
            }
          }
        },
      ),
      { numRuns: RUNS, endOnFailure: true },
    );
  });
});

describe("tables swapped under concurrent edits (item 57)", () => {
  it("two stores swapping, and one typing, end with the same table; undo brings the other layout back", () => {
    const net = new Network();
    const a = net.join(documentOf([createTable({ id: "t", position: { x: 0, y: 0 } })]));
    const b = net.join();
    const [actionsA, actionsB] = [createActions(a), createActions(b)];
    net.hold();
    expect(actionsA.swapTable("t")).toBe(true);
    expect(
      actionsB.update("t", {
        cells: [
          ["x", "y"],
          ["1", "2"],
        ],
      }),
    ).toBe(true);
    net.deliver();
    const table = expectConverged([a, b]).objects.t as import("./types").Table;
    expect(table.layout).toBe("across");
    expect(table.cells).toEqual([
      ["x", "y"],
      ["1", "2"],
    ]);
    a.getState().undo();
    net.deliver();
    expect((expectConverged([a, b]).objects.t as import("./types").Table).layout).toBeUndefined();
  });
});

describe("links under concurrent edits", () => {
  const linkBoard = () => {
    const at = { x: 0, y: 0 };
    return documentOf([
      createGraph({ id: "g", position: at, functions: ["y=2x+1", "y=x^2"] }),
      createGraph({ id: "g2", position: at, functions: ["y=x"] }),
      createTable({ id: "t", position: at, columns: 3 }),
      createEquation({ id: "e", position: at, latex: "y=2x+1" }),
    ]);
  };
  const fnOf = (doc: WorkspaceDocument, n: number) => (doc.objects.g as import("./types").Graph).functions[n % 2]!.id;
  const make = (doc: WorkspaceDocument, kind: number, pick: number) => {
    const graph = pick % 2 ? "g2" : "g";
    const column = (pick % 2) + 1;
    return kind === 0
      ? { from: { object: "e" }, to: { object: graph } }
      : kind === 1
        ? { from: { object: "g", function: fnOf(doc, pick) }, to: { object: "t", column } }
        : { from: { object: "t", column }, to: { object: graph } };
  };

  it("two stores making the same link make one; a link and the deletion of its graph leave no link, the same on both", () => {
    const net = new Network();
    const a = net.join(linkBoard());
    const b = net.join();
    const [actionsA, actionsB] = [createActions(a), createActions(b)];
    net.hold();
    const link = make(a.getState().doc, 0, 0);
    expect(actionsA.connect(link).ok).toBe(true);
    expect(actionsB.connect(link).ok).toBe(true);
    net.deliver();
    expect(linksOf(expectConverged([a, b]))).toHaveLength(1);
    // One deletes the graph while the other disconnects: nothing dangles, and undoing the delete restores the link.
    actionsA.remove(["g"]);
    actionsB.disconnect(link);
    net.deliver();
    expect(expectConverged([a, b]).links).toBeUndefined();
  });

  it("random connects, disconnects, deletes, undos and redos end the same on three stores, with no link whose end is gone", () => {
    // Each step: which store, then: 0 undo, 1 redo, 2 to 4 connect one of the three kinds, 5 disconnect,
    // 6 delete an object, 7 deliver some updates.
    const op = fc.tuple(fc.nat(2), fc.nat(7), fc.nat(9));
    fc.assert(
      fc.property(
        fc.array(op, { minLength: 1, maxLength: 24 }),
        fc.uniqueArray(fc.integer({ min: 1, max: 2 ** 32 - 1 }), { minLength: 3, maxLength: 3 }),
        fc.gen(),
        (ops, ids, g) => {
          const net = new Network();
          const stores = [net.join(linkBoard(), ids[0]), net.join(undefined, ids[1]), net.join(undefined, ids[2])];
          const actions = stores.map((s) => createActions(s));
          net.hold();
          for (const [who, kind, pick] of ops) {
            const state = stores[who]!.getState();
            const act = actions[who]!;
            const doc = state.doc;
            if (kind === 0) state.undo();
            else if (kind === 1) state.redo();
            else if (kind <= 4) {
              if (doc.objects.g && doc.objects.t && doc.objects.e) act.connect(make(doc, kind - 2, pick));
            } else if (kind === 5) {
              const links = linksOf(doc);
              if (links.length) act.disconnect(links[pick % links.length]!);
            } else if (kind === 6) act.remove([["g", "g2", "t", "e"][pick % 4]!].filter((id) => doc.objects[id]));
            else net.deliver({ choose: (messages) => g(() => fc.shuffledSubarray([...messages])) });
          }
          net.deliver({
            choose: (messages) =>
              g(() => fc.shuffledSubarray([...messages], { minLength: messages.length, maxLength: messages.length })),
          });
          expect(net.waiting).toHaveLength(0);
          expectConverged(stores);
        },
      ),
      { numRuns: RUNS, endOnFailure: true },
    );
  });
});

describe("systems under concurrent edits (P6)", () => {
  const board = () => {
    const at = { x: 0, y: 0 };
    return documentOf([
      createGraph({ id: "g", position: at, functions: ["y=x"] }),
      createSystem({ id: "s", position: at, functions: ["y=2x+1", "y=x"] }),
    ]);
  };

  it("random function edits, links, deletes, undos and redos end the same on three stores, with a system's rows always sound", () => {
    // Each step: which store, then: 0 undo, 1 redo, 2 add a function, 3 remove one, 4 type in one, 5 connect or
    // disconnect the system and the graph, 6 delete the system or the graph, 7 deliver some updates.
    const op = fc.tuple(fc.nat(2), fc.nat(7), fc.nat(9));
    fc.assert(
      fc.property(
        fc.array(op, { minLength: 1, maxLength: 24 }),
        fc.uniqueArray(fc.integer({ min: 1, max: 2 ** 32 - 1 }), { minLength: 3, maxLength: 3 }),
        fc.gen(),
        (ops, ids, g) => {
          const net = new Network();
          const stores = [net.join(board(), ids[0]), net.join(undefined, ids[1]), net.join(undefined, ids[2])];
          const actions = stores.map((s) => createActions(s));
          net.hold();
          for (const [who, kind, pick] of ops) {
            const state = stores[who]!.getState();
            const act = actions[who]!;
            const system = state.doc.objects.s;
            const rows = system?.type === "system" ? system.rows : [];
            if (kind === 0) state.undo();
            else if (kind === 1) state.redo();
            else if (kind === 2) act.addSystemFunction("s", pick % 4);
            else if (kind === 3 && rows.length) act.removeSystemFunction("s", rows[pick % rows.length]!.id);
            else if (kind === 4 && rows.length) act.setSystemFunction("s", rows[pick % rows.length]!.id, `y=${pick}x`);
            else if (kind === 5) {
              const link = { from: { object: "s" }, to: { object: "g" } };
              if (pick % 2) act.connect(link);
              else act.disconnect(link);
            } else if (kind === 6) act.remove([pick % 2 ? "s" : "g"].filter((id) => state.doc.objects[id]));
            else net.deliver({ choose: (messages) => g(() => fc.shuffledSubarray([...messages])) });
          }
          net.deliver({
            choose: (messages) =>
              g(() => fc.shuffledSubarray([...messages], { minLength: messages.length, maxLength: messages.length })),
          });
          expect(net.waiting).toHaveLength(0);
          const doc = expectConverged(stores);
          const system = doc.objects.s;
          if (system?.type === "system") {
            expect(system.rows.length).toBeGreaterThanOrEqual(1);
            expect(new Set(system.rows.map((r) => r.id)).size).toBe(system.rows.length);
          }
          for (const link of linksOf(doc)) expect(linkHolds(doc, link)).toBe(true);
        },
      ),
      { numRuns: RUNS, endOnFailure: true },
    );
  });
});

describe("function labels on a graph (P2)", () => {
  const graph = () => createGraph({ id: "g", position: { x: 0, y: 0 }, functions: ["y=2x+1", "y=x^2"] });

  it("a moved label reaches the other person, undoes, and is put back in its place", () => {
    const { a, b, actionsA } = pair([graph()]);
    const fn = (a.getState().doc.objects.g as unknown as { functions: { id: string }[] }).functions[0]!.id;
    expect(actionsA.setGraphLabel("g", fn, { side: "top", t: 0.4 })).toBe(true);
    const moved = expectConverged([a, b]).objects.g as { labelPlaces?: Record<string, unknown> };
    expect(moved.labelPlaces?.[fn]).toEqual({ side: "top", t: 0.4 });
    // The same place again changes nothing.
    expect(actionsA.setGraphLabel("g", fn, { side: "top", t: 0.4 })).toBe(false);
    expect(actionsA.undo()).toBe(true);
    expect(expectConverged([a, b]).objects.g).not.toHaveProperty("labelPlaces");
    expect(actionsA.redo()).toBe(true);
    expect(actionsA.setGraphLabel("g", fn, null)).toBe(true);
    expect(expectConverged([a, b]).objects.g).not.toHaveProperty("labelPlaces");
  });

  it("a stored place that is wrong is refused on load, and a missing one means today's default place", () => {
    const g = JSON.parse(JSON.stringify(graph())) as Record<string, unknown>;
    expect(() => validateObject({ ...g, labelPlaces: { f: { side: "middle", t: 0.5 } } }, "g")).toThrow();
    expect(() => validateObject({ ...g, labelPlaces: { f: { side: "top", t: 2 } } }, "g")).toThrow();
    expect(validateObject(g, "g")).not.toHaveProperty("labelPlaces");
    expect(validateObject({ ...g, labelPlaces: { f: { side: "left", t: 1 } } }, "g")).toMatchObject({
      labelPlaces: { f: { side: "left", t: 1 } },
    });
  });
});

describe("sticky notes under concurrent edits (P9)", () => {
  const board = () => documentOf([createNote({ id: "n", position: { x: 0, y: 0 }, text: "start" })]);

  it("random writing, recoloring, resizing, deleting, undos and redos end the same on three stores, with a note always sound", () => {
    // Each step: which store, then: 0 undo, 1 redo, 2 write, 3 recolor, 4 resize, 5 delete, 6 add another, 7 deliver some updates.
    const op = fc.tuple(fc.nat(2), fc.nat(7), fc.nat(9));
    fc.assert(
      fc.property(
        fc.array(op, { minLength: 1, maxLength: 24 }),
        fc.uniqueArray(fc.integer({ min: 1, max: 2 ** 32 - 1 }), { minLength: 3, maxLength: 3 }),
        fc.gen(),
        (ops, ids, g) => {
          const net = new Network();
          const stores = [net.join(board(), ids[0]), net.join(undefined, ids[1]), net.join(undefined, ids[2])];
          const actions = stores.map((s) => createActions(s));
          net.hold();
          for (const [who, kind, pick] of ops) {
            const state = stores[who]!.getState();
            const act = actions[who]!;
            if (kind === 0) state.undo();
            else if (kind === 1) state.redo();
            else if (kind === 2) act.setText("n", `note ${pick}`);
            else if (kind === 3) act.update("n", { color: NOTE_COLORS[pick % NOTE_COLORS.length]! });
            else if (kind === 4) act.update("n", { size: { width: 100 + pick * 20, height: 100 + pick * 10 } });
            else if (kind === 5) act.remove(state.doc.objects.n ? ["n"] : []);
            else if (kind === 6) act.addNote({ position: { x: pick, y: pick } });
            else net.deliver({ choose: (messages) => g(() => fc.shuffledSubarray([...messages])) });
          }
          net.deliver({
            choose: (messages) =>
              g(() => fc.shuffledSubarray([...messages], { minLength: messages.length, maxLength: messages.length })),
          });
          expect(net.waiting).toHaveLength(0);
          const doc = expectConverged(stores);
          for (const o of Object.values(doc.objects)) {
            if (o.type !== "note") continue;
            expect(NOTE_COLORS).toContain(o.color);
            expect(o.size.width).toBeGreaterThan(0);
            expect(validateObject(json(o), o.id)).toEqual(o);
          }
        },
      ),
      { numRuns: RUNS, endOnFailure: true },
    );
  });
});

describe("glossary cards under concurrent edits (P14)", () => {
  const board = () => documentOf([createGlossaryCard({ id: "c", position: { x: 0, y: 0 }, term: "slope" })]);
  const words = ["slope", "vertex", "like terms", "root", "not a word"];

  it("random word changes, formatting, resizing, deleting, undos and redos end the same on three stores, with a card always sound", () => {
    // Each step: which store, then: 0 undo, 1 redo, 2 change word, 3 format, 4 resize, 5 delete, 6 add another, 7 deliver some updates.
    const op = fc.tuple(fc.nat(2), fc.nat(7), fc.nat(9));
    fc.assert(
      fc.property(
        fc.array(op, { minLength: 1, maxLength: 24 }),
        fc.uniqueArray(fc.integer({ min: 1, max: 2 ** 32 - 1 }), { minLength: 3, maxLength: 3 }),
        fc.gen(),
        (ops, ids, g) => {
          const net = new Network();
          const stores = [net.join(board(), ids[0]), net.join(undefined, ids[1]), net.join(undefined, ids[2])];
          const actions = stores.map((s) => createActions(s));
          net.hold();
          for (const [who, kind, pick] of ops) {
            const state = stores[who]!.getState();
            const act = actions[who]!;
            if (kind === 0) state.undo();
            else if (kind === 1) state.redo();
            else if (kind === 2) act.setGlossaryTerm("c", words[pick % words.length]!);
            else if (kind === 3) act.update("c", { [["bold", "italic", "underline"][pick % 3]!]: pick % 2 === 0 });
            else if (kind === 4) act.update("c", { width: 240 + pick * 30, fontSize: 14 + pick });
            else if (kind === 5) act.remove(state.doc.objects.c ? ["c"] : []);
            else if (kind === 6)
              act.addGlossaryCard({ term: words[pick % words.length]!, position: { x: pick, y: pick } });
            else net.deliver({ choose: (messages) => g(() => fc.shuffledSubarray([...messages])) });
          }
          net.deliver({
            choose: (messages) =>
              g(() => fc.shuffledSubarray([...messages], { minLength: messages.length, maxLength: messages.length })),
          });
          expect(net.waiting).toHaveLength(0);
          const doc = expectConverged(stores);
          for (const o of Object.values(doc.objects)) {
            if (o.type !== "glossaryCard") continue;
            expect(typeof o.term).toBe("string");
            expect(o.width).toBeGreaterThan(0);
            expect(validateObject(json(o), o.id)).toEqual(o);
          }
        },
      ),
      { numRuns: RUNS, endOnFailure: true },
    );
  });
});

describe("tile mats under concurrent edits (O1)", () => {
  const board = () => documentOf([createTiles({ id: "m", position: { x: 0, y: 0 }, counts: { x: 2, one: 3 } })]);

  it("two stores moving different tiles offline both keep their move", () => {
    const net = new Network();
    const a = net.join(board());
    const b = net.join();
    const actionsA = createActions(a);
    const actionsB = createActions(b);
    const mat = a.getState().doc.objects.m as Tiles;
    const [one, other] = pieceList(mat.pieces);
    net.hold();
    actionsA.update("m", { pieces: moveTiles(mat, [one!.id], 5, 0).pieces });
    actionsB.update("m", { pieces: moveTiles(mat, [other!.id], 0, 7).pieces });
    net.deliver();
    const doc = expectConverged([a, b]);
    const pieces = (doc.objects.m as Tiles).pieces;
    expect(pieces[one!.id]!.x).toBeCloseTo(one!.x + 5);
    expect(pieces[other!.id]!.y).toBeCloseTo(other!.y + 7);
  });

  it("random tile adds, moves, turns, flips, deletes, undos and redos end the same on three stores, every mat sound", () => {
    // Each step: which store, then: 0 undo, 1 redo, 2 add, 3 move, 4 turn, 5 flip, 6 delete, 7 deliver some updates.
    const op = fc.tuple(fc.nat(2), fc.nat(7), fc.nat(9));
    fc.assert(
      fc.property(
        fc.array(op, { minLength: 1, maxLength: 24 }),
        fc.uniqueArray(fc.integer({ min: 1, max: 2 ** 32 - 1 }), { minLength: 3, maxLength: 3 }),
        fc.gen(),
        (ops, ids, g) => {
          const net = new Network();
          const stores = [net.join(board(), ids[0]), net.join(undefined, ids[1]), net.join(undefined, ids[2])];
          const actions = stores.map((s) => createActions(s));
          net.hold();
          for (const [who, kind, pick] of ops) {
            const state = stores[who]!.getState();
            const act = actions[who]!;
            const mat = state.doc.objects.m as Tiles | undefined;
            const ids = mat ? Object.keys(mat.pieces).sort() : [];
            const target = ids.length ? [ids[pick % ids.length]!] : [];
            if (kind === 0) state.undo();
            else if (kind === 1) state.redo();
            else if (!mat && kind !== 7) continue;
            else if (kind === 2) {
              const added = addTiles(mat!, TILE_KINDS[pick % 3]!, pick % 2 ? "positive" : "negative", 1);
              if (!("error" in added))
                act.update("m", { pieces: added.pieces, ...(added.size ? { size: added.size } : {}) });
            } else if (kind === 3) act.update("m", { pieces: moveTiles(mat!, target, pick, 1).pieces });
            else if (kind === 4) {
              const r = turnTiles(mat!, target);
              if (!("error" in r)) act.update("m", { pieces: r.pieces });
            } else if (kind === 5) {
              const r = flipTiles(mat!, target);
              if (!("error" in r)) act.update("m", { pieces: r.pieces });
            } else if (kind === 6) {
              const r = deleteTiles(mat!, target);
              if (!("error" in r)) act.update("m", { pieces: r.pieces });
            } else net.deliver({ choose: (messages) => g(() => fc.shuffledSubarray([...messages])) });
          }
          net.deliver({
            choose: (messages) =>
              g(() => fc.shuffledSubarray([...messages], { minLength: messages.length, maxLength: messages.length })),
          });
          expect(net.waiting).toHaveLength(0);
          const doc = expectConverged(stores);
          const mat = doc.objects.m as Tiles;
          expect(Object.keys(mat.pieces).length).toBeLessThanOrEqual(TILE_PIECES_MAX);
          expect(validateObject(json(mat), "m")).toEqual(mat);
        },
      ),
      { numRuns: RUNS, endOnFailure: true },
    );
  });
});

describe("grid math under concurrent edits (P1)", () => {
  const board = () =>
    documentOf([
      createGridMath({
        id: "g",
        position: { x: 0, y: 0 },
        fontSize: 28,
        rows: newRows([
          [newCell("math", "2x"), newCell("sign", "+"), newCell("math", "3")],
          [newCell("math", "7")],
          [newCell("math", "1")],
        ]),
      }),
    ]);

  it("two stores writing in different rows offline both keep their writing", () => {
    const net = new Network();
    const a = net.join(board());
    const b = net.join();
    const actionsA = createActions(a);
    const actionsB = createActions(b);
    const block = a.getState().doc.objects.g as GridMath;
    net.hold();
    actionsA.update("g", { gridRows: withContent(block, 0, 0, "math", "5x").gridRows });
    actionsB.update("g", { gridRows: withContent(block, 1, 0, "math", "9").gridRows });
    net.deliver();
    const doc = expectConverged([a, b]);
    const rows = (doc.objects.g as GridMath).gridRows.map((r) => r.cells.map((c) => c.content));
    expect(rows).toEqual([["5x", "+", "3"], ["9"], ["1"]]);
  });

  it("two stores adding a row at once both keep theirs, in a steady order", () => {
    const net = new Network();
    const a = net.join(board());
    const b = net.join();
    const actionsA = createActions(a);
    const actionsB = createActions(b);
    const block = a.getState().doc.objects.g as GridMath;
    net.hold();
    actionsA.update("g", { gridRows: withRowInserted(block, 0, [newCell("math", "A")]).gridRows });
    actionsB.update("g", { gridRows: withRowInserted(block, 0, [newCell("math", "B")]).gridRows });
    net.deliver();
    const doc = expectConverged([a, b]);
    const rows = (doc.objects.g as GridMath).gridRows.map((r) => r.cells[0]!.content);
    expect(rows).toHaveLength(5);
    expect(rows[0]).toBe("2x");
    expect(rows.slice(1, 3).sort()).toEqual(["A", "B"]);
  });

  it("random writing, new rows, rows and boxes taken away, undos and redos end the same on three stores, every block sound", () => {
    // Each step: which store, then: 0 undo, 1 redo, 2 write, 3 add a row, 4 take a row away, 5 take a box away, 6 move, 7 deliver some updates.
    const op = fc.tuple(fc.nat(2), fc.nat(7), fc.nat(9));
    fc.assert(
      fc.property(
        fc.array(op, { minLength: 1, maxLength: 24 }),
        fc.uniqueArray(fc.integer({ min: 1, max: 2 ** 32 - 1 }), { minLength: 3, maxLength: 3 }),
        fc.gen(),
        (ops, ids, g) => {
          const net = new Network();
          const stores = [net.join(board(), ids[0]), net.join(undefined, ids[1]), net.join(undefined, ids[2])];
          const actions = stores.map((s) => createActions(s));
          net.hold();
          for (const [who, kind, pick] of ops) {
            const state = stores[who]!.getState();
            const act = actions[who]!;
            const block = state.doc.objects.g as GridMath | undefined;
            const row = block ? pick % block.gridRows.length : 0;
            if (kind === 0) state.undo();
            else if (kind === 1) state.redo();
            else if (!block && kind !== 7) continue;
            else if (kind === 2) {
              const at = pick % (block!.gridRows[row]!.cells.length + 1);
              act.update("g", { gridRows: withContent(block!, row, at, "math", `${pick}x^2`).gridRows });
            } else if (kind === 3)
              act.update("g", { gridRows: withRowInserted(block!, row, [newCell("math", String(pick))]).gridRows });
            else if (kind === 4) {
              const r = withRowRemoved(block!, row);
              if (r) act.update("g", { gridRows: r.gridRows });
            } else if (kind === 5)
              act.update("g", {
                gridRows: withCellRemoved(block!, row, pick % block!.gridRows[row]!.cells.length).gridRows,
              });
            else if (kind === 6) act.moveTo("g", { x: pick * 50, y: pick * 20 });
            else net.deliver({ choose: (messages) => g(() => fc.shuffledSubarray([...messages])) });
          }
          net.deliver({
            choose: (messages) =>
              g(() => fc.shuffledSubarray([...messages], { minLength: messages.length, maxLength: messages.length })),
          });
          expect(net.waiting).toHaveLength(0);
          const doc = expectConverged(stores);
          const block = doc.objects.g as GridMath;
          expect(block.gridRows.length).toBeGreaterThanOrEqual(1);
          expect(validateObject(json(block), "g")).toEqual(block);
          // Rows keep to their keys' order.
          const keys = block.gridRows.map((r) => r.key);
          expect(keys).toEqual([...keys].sort());
          // It sits on its box grid, wherever it was moved to.
          expect(Math.abs(block.position.x % block.box.width)).toBe(0);
          expect(Math.abs(block.position.y % block.box.height)).toBe(0);
        },
      ),
      { numRuns: RUNS, endOnFailure: true },
    );
  });
});
