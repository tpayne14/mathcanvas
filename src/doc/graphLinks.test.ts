import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { applyCommand, CommandError, graphLinkOf } from "./commands";
import { pasteCopies } from "./clipboard";
import { createEquation, createGraph, createShape, createTable } from "./factories";
import { createWorkspaceStore } from "./store";
import type { DocObject, Equation, Table } from "./types";
import { validateDocument } from "./validate";
import { fromYDoc, toYDoc } from "./ydoc";
import { documentOf } from "../test/documents";

/** Links between a table or an equation and a graph (Phase 2, step G1). */

const at = { x: 0, y: 0 };
const board = () =>
  documentOf([
    createGraph({ id: "g", position: at, functions: [] }),
    createGraph({ id: "g2", position: at, functions: [] }),
    createTable({ id: "t", position: at }),
    createEquation({ id: "e", position: at, latex: "y=2x+1" }),
    createShape({ id: "s", kind: "rectangle", position: at }),
  ]);
const linkOf = (doc: ReturnType<typeof board>, id: string) => graphLinkOf(doc.objects[id]!);

describe("linkGraph", () => {
  it("links a table and an equation to a graph", () => {
    let doc = applyCommand(board(), { type: "linkGraph", source: "t", graph: "g" }).doc;
    doc = applyCommand(doc, { type: "linkGraph", source: "e", graph: "g" }).doc;
    expect(linkOf(doc, "t")).toBe("g");
    expect(linkOf(doc, "e")).toBe("g");
  });

  it("moves a link to another graph, and undoes to the first", () => {
    const linked = applyCommand(board(), { type: "linkGraph", source: "t", graph: "g" });
    const moved = applyCommand(linked.doc, { type: "linkGraph", source: "t", graph: "g2" });
    expect(linkOf(moved.doc, "t")).toBe("g2");
    expect(linkOf(applyCommand(moved.doc, moved.inverse).doc, "t")).toBe("g");
  });

  it("changes nothing when the link is there already", () => {
    const linked = applyCommand(board(), { type: "linkGraph", source: "t", graph: "g" }).doc;
    expect(applyCommand(linked, { type: "linkGraph", source: "t", graph: "g" }).changed).toBe(false);
  });

  it("refuses an end that isn't there or isn't the right kind", () => {
    const doc = board();
    const link = (source: string, graph: string) => () => applyCommand(doc, { type: "linkGraph", source, graph });
    expect(link("nope", "g")).toThrow(CommandError);
    expect(link("t", "nope")).toThrow(CommandError);
    expect(link("s", "g")).toThrow(CommandError);
    expect(link("t", "e")).toThrow(CommandError);
    expect(link("g", "g2")).toThrow(CommandError);
  });

  it("can't be made by update", () => {
    const patch = { graphLink: "g" } as never;
    expect(() => applyCommand(board(), { type: "update", id: "t", patch })).toThrow(CommandError);
    expect(() => applyCommand(board(), { type: "update", id: "e", patch })).toThrow(CommandError);
  });

  it("can't be made by adding an object that names a graph that isn't there", () => {
    const table: Table = { ...createTable({ id: "t2", position: at }), graphLink: "nope" };
    expect(() => applyCommand(board(), { type: "add", entries: [{ object: table }] })).toThrow(CommandError);
    const ok = applyCommand(board(), { type: "add", entries: [{ object: { ...table, graphLink: "g" } }] });
    expect(linkOf(ok.doc, "t2")).toBe("g");
  });
});

describe("unlinkGraph", () => {
  it("removes the link, and its inverse puts it back", () => {
    const linked = applyCommand(board(), { type: "linkGraph", source: "e", graph: "g" }).doc;
    const result = applyCommand(linked, { type: "unlinkGraph", source: "e" });
    expect(linkOf(result.doc, "e")).toBeUndefined();
    expect(Object.hasOwn(result.doc.objects.e!, "graphLink")).toBe(false);
    expect(linkOf(applyCommand(result.doc, result.inverse).doc, "e")).toBe("g");
  });

  it("changes nothing for an object that isn't linked, and refuses one that isn't there", () => {
    expect(applyCommand(board(), { type: "unlinkGraph", source: "t" }).changed).toBe(false);
    expect(() => applyCommand(board(), { type: "unlinkGraph", source: "nope" })).toThrow(CommandError);
  });
});

describe("deleting an end", () => {
  const linked = () => {
    let doc = applyCommand(board(), { type: "linkGraph", source: "t", graph: "g" }).doc;
    doc = applyCommand(doc, { type: "linkGraph", source: "e", graph: "g" }).doc;
    return doc;
  };

  it("deleting the graph removes the links, and the inverse restores graph and links", () => {
    const before = linked();
    const result = applyCommand(before, { type: "delete", ids: ["g"] });
    expect(linkOf(result.doc, "t")).toBeUndefined();
    expect(linkOf(result.doc, "e")).toBeUndefined();
    const restored = applyCommand(result.doc, result.inverse).doc;
    expect(restored.objects.g).toEqual(before.objects.g);
    expect(linkOf(restored, "t")).toBe("g");
    expect(linkOf(restored, "e")).toBe("g");
    expect(restored.order).toEqual(before.order);
  });

  it("deleting the table or equation removes its link, and the inverse restores it", () => {
    const before = linked();
    const result = applyCommand(before, { type: "delete", ids: ["t"] });
    expect(result.doc.objects.t).toBeUndefined();
    expect(linkOf(result.doc, "e")).toBe("g");
    expect(linkOf(applyCommand(result.doc, result.inverse).doc, "t")).toBe("g");
  });

  it("deleting both ends at once, and undoing, restores every link", () => {
    const before = linked();
    const result = applyCommand(before, { type: "delete", ids: ["e", "g"] });
    const restored = applyCommand(result.doc, result.inverse).doc;
    expect(linkOf(restored, "e")).toBe("g");
    expect(linkOf(restored, "t")).toBe("g");
  });

  it("leaves a link to another graph alone", () => {
    const doc = applyCommand(linked(), { type: "linkGraph", source: "e", graph: "g2" }).doc;
    const result = applyCommand(doc, { type: "delete", ids: ["g"] });
    expect(linkOf(result.doc, "e")).toBe("g2");
    expect(linkOf(result.doc, "t")).toBeUndefined();
  });
});

describe("in the store", () => {
  it("each change is one undo step; undo and redo bring both ends and the link back", () => {
    const store = createWorkspaceStore(board());
    const s = () => store.getState();
    s().execute({ type: "linkGraph", source: "t", graph: "g" }, "Linked");
    expect(s().past).toHaveLength(1);
    expect(linkOf(s().doc, "t")).toBe("g");

    s().execute({ type: "delete", ids: ["g"] }, "Deleted");
    expect(s().doc.objects.g).toBeUndefined();
    expect(linkOf(s().doc, "t")).toBeUndefined();
    // The Y.Doc agrees: nothing names the graph any more.
    expect(fromYDoc(s().ydoc).objects.t).toEqual(s().doc.objects.t);

    s().undo();
    expect(s().doc.objects.g?.type).toBe("graph");
    expect(linkOf(s().doc, "t")).toBe("g");
    s().redo();
    expect(linkOf(s().doc, "t")).toBeUndefined();
    s().undo();
    s().undo();
    expect(linkOf(s().doc, "t")).toBeUndefined();
    s().redo();
    expect(linkOf(s().doc, "t")).toBe("g");

    s().execute({ type: "unlinkGraph", source: "t" }, "Unlinked");
    expect(linkOf(s().doc, "t")).toBeUndefined();
    s().undo();
    expect(linkOf(s().doc, "t")).toBe("g");
  });

  it("a link to a graph another store deleted is not shown, and comes back if the graph does", () => {
    const a = createWorkspaceStore(board());
    const b = createWorkspaceStore();
    Y.applyUpdate(b.getState().ydoc, Y.encodeStateAsUpdate(a.getState().ydoc));
    a.getState().execute({ type: "linkGraph", source: "e", graph: "g" }, "Linked");
    b.getState().execute({ type: "delete", ids: ["g"] }, "Deleted");
    Y.applyUpdate(a.getState().ydoc, Y.encodeStateAsUpdate(b.getState().ydoc));
    Y.applyUpdate(b.getState().ydoc, Y.encodeStateAsUpdate(a.getState().ydoc));
    for (const store of [a, b]) {
      expect(store.getState().doc.objects.g).toBeUndefined();
      expect(linkOf(store.getState().doc, "e")).toBeUndefined();
    }
    b.getState().undo();
    expect(linkOf(b.getState().doc, "e")).toBe("g");
  });
});

describe("loading", () => {
  const raw = (extra: Record<string, unknown>) => {
    const doc = board();
    const objects = { ...doc.objects, ...extra };
    return JSON.parse(JSON.stringify({ ...doc, objects })) as unknown;
  };

  it("keeps a link to a graph", () => {
    const loaded = validateDocument(raw({ t: { ...board().objects.t, graphLink: "g" } }));
    expect(linkOf(loaded, "t")).toBe("g");
  });

  it("drops a link to an object that is missing, isn't a graph, or isn't a string value", () => {
    const base = board().objects;
    const loaded = validateDocument(
      raw({
        t: { ...base.t, graphLink: "gone" },
        e: { ...base.e, graphLink: "s" },
      }),
    );
    expect(loaded.objects.t).toEqual(base.t);
    expect(loaded.objects.e).toEqual(base.e);
    expect(() => validateDocument(raw({ t: { ...base.t, graphLink: 4 } }))).toThrow();
  });

  it("drops a broken link read from a Y.Doc, and keeps a good one", () => {
    const base = board();
    const ydoc = toYDoc({
      ...base,
      objects: {
        ...base.objects,
        t: { ...base.objects.t, graphLink: "gone" } as DocObject,
        e: { ...base.objects.e, graphLink: "g" } as Equation,
      },
    });
    const read = fromYDoc(ydoc);
    expect(linkOf(read, "t")).toBeUndefined();
    expect(linkOf(read, "e")).toBe("g");
  });
});

describe("pasting", () => {
  it("keeps a link only to a graph pasted with it", () => {
    const doc = applyCommand(board(), { type: "linkGraph", source: "t", graph: "g" }).doc;
    const ids = ["x1", "x2", "x3"];
    let n = 0;
    const alone = pasteCopies([doc.objects.t!], 10, () => ids[n++]!);
    expect(graphLinkOf(alone[0]!)).toBeUndefined();
    n = 0;
    const together = pasteCopies([doc.objects.g!, doc.objects.t!], 10, () => ids[n++]!);
    expect(graphLinkOf(together[1]!)).toBe(together[0]!.id);
  });
});

describe("filling a table's y column (step G3)", () => {
  const fills = (doc: ReturnType<typeof board>, id: string) => {
    const obj = doc.objects[id]!;
    return obj.type === "table" && obj.fillY === true;
  };
  const linked = () => applyCommand(board(), { type: "linkGraph", source: "t", graph: "g", fill: true });

  it("links with fill, and the inverse takes it back to a plain link, then to none", () => {
    const first = applyCommand(board(), { type: "linkGraph", source: "t", graph: "g" });
    const filled = applyCommand(first.doc, { type: "linkGraph", source: "t", graph: "g", fill: true });
    expect(filled.changed).toBe(true);
    expect(fills(filled.doc, "t")).toBe(true);
    const plain = applyCommand(filled.doc, filled.inverse).doc;
    expect(linkOf(plain, "t")).toBe("g");
    expect(fills(plain, "t")).toBe(false);
    expect(linkOf(applyCommand(plain, first.inverse).doc, "t")).toBeUndefined();
    // The same link again, with the same fill, changes nothing.
    expect(applyCommand(filled.doc, { type: "linkGraph", source: "t", graph: "g", fill: true }).changed).toBe(false);
  });

  it("only a table can fill", () => {
    expect(() => applyCommand(board(), { type: "linkGraph", source: "e", graph: "g", fill: true })).toThrow(
      CommandError,
    );
  });

  it("unlinking and deleting the graph take the fill away, and undo brings it back", () => {
    const before = linked().doc;
    const unlinked = applyCommand(before, { type: "unlinkGraph", source: "t" });
    expect(fills(unlinked.doc, "t")).toBe(false);
    expect(fills(applyCommand(unlinked.doc, unlinked.inverse).doc, "t")).toBe(true);
    const deleted = applyCommand(before, { type: "delete", ids: ["g"] });
    expect(fills(deleted.doc, "t")).toBe(false);
    expect(linkOf(deleted.doc, "t")).toBeUndefined();
    const restored = applyCommand(deleted.doc, deleted.inverse).doc;
    expect(linkOf(restored, "t")).toBe("g");
    expect(fills(restored, "t")).toBe(true);
  });

  it("moving the link to another graph keeps the fill only if asked", () => {
    const moved = applyCommand(linked().doc, { type: "linkGraph", source: "t", graph: "g2" });
    expect(linkOf(moved.doc, "t")).toBe("g2");
    expect(fills(moved.doc, "t")).toBe(false);
    expect(fills(applyCommand(moved.doc, moved.inverse).doc, "t")).toBe(true);
  });

  it("loading keeps a fill that has its link and drops one that has none", () => {
    const base = board().objects;
    const raw = (t: unknown) => JSON.parse(JSON.stringify({ ...board(), objects: { ...base, t } })) as unknown;
    expect(fills(validateDocument(raw({ ...base.t, graphLink: "g", fillY: true })), "t")).toBe(true);
    expect(fills(validateDocument(raw({ ...base.t, fillY: true })), "t")).toBe(false);
    expect(fills(validateDocument(raw({ ...base.t, graphLink: "gone", fillY: true })), "t")).toBe(false);
  });
});
