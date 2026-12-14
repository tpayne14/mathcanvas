import { describe, expect, it } from "vitest";
import { createActions } from "./actions";
import { linksOf } from "./connections";
import { createEquation, createGraph, createTable } from "./factories";
import { createWorkspaceStore } from "./store";
import type { Graph, WorkspaceDocument } from "./types";
import { validateDocument } from "./validate";
import { fromYDoc, toYDoc } from "./ydoc";
import { documentOf } from "../test/documents";

/** Links kept in the document, in a file and in Yjs, and undone as one step (Track N, step N1). */

const at = { x: 0, y: 0 };
const board = () =>
  documentOf([
    createGraph({ id: "g", position: at, functions: ["y=2x+1", "y=x^2"] }),
    createTable({ id: "t", position: at, columns: 3 }),
    createEquation({ id: "e", position: at, latex: "y=3x" }),
  ]);
const linked = (): WorkspaceDocument => {
  const store = createWorkspaceStore(board());
  const actions = createActions(store);
  const graph = store.getState().doc.objects.g as Graph;
  expect(actions.connect({ from: { object: "e" }, to: { object: "g" } }).ok).toBe(true);
  expect(
    actions.connect({ from: { object: "g", function: graph.functions[1]!.id }, to: { object: "t", column: 2 } }).ok,
  ).toBe(true);
  expect(actions.connect({ from: { object: "t", column: 1 }, to: { object: "g" } }).ok).toBe(true);
  return store.getState().doc;
};

describe("links in storage", () => {
  it("go to a Y.Doc and come back the same", () => {
    const doc = linked();
    expect(linksOf(doc)).toHaveLength(3);
    expect(fromYDoc(toYDoc(doc))).toEqual(doc);
  });

  it("are checked when a board is opened: malformed links and ones whose ends are gone are left out, the board opens", () => {
    const doc = linked();
    const file = JSON.parse(JSON.stringify(doc)) as Record<string, unknown>;
    const links = file.links as Record<string, unknown>;
    links.junk = "nope";
    links.alsoJunk = { from: { object: 3 }, to: { object: "g" } };
    links.missing = { from: { object: "e" }, to: { object: "nowhere" } };
    links.wrongKind = { from: { object: "t" }, to: { object: "t" } };
    links.columnGone = { from: { object: "t", column: 9 }, to: { object: "g" } };
    const opened = validateDocument(file);
    expect(linksOf(opened)).toHaveLength(3);
    expect(Object.keys(opened.links!).sort()).toEqual(Object.keys(doc.links!).sort());
  });

  it("a board saved without links opens with none", () => {
    expect(validateDocument(JSON.parse(JSON.stringify(board()))).links).toBeUndefined();
  });
});

describe("links in the store", () => {
  it("each connection is one undo step, and redo brings it back", () => {
    const store = createWorkspaceStore(board());
    const actions = createActions(store);
    actions.connect({ from: { object: "e" }, to: { object: "g" } });
    expect(linksOf(store.getState().doc)).toHaveLength(1);
    store.getState().undo();
    expect(store.getState().doc.links).toBeUndefined();
    store.getState().redo();
    expect(linksOf(store.getState().doc)).toHaveLength(1);
  });

  it("deleting the graph takes its links with it in one step, and undo brings graph and links back", () => {
    const store = createWorkspaceStore(linked());
    const actions = createActions(store);
    actions.remove(["g"]);
    expect(store.getState().doc.links).toBeUndefined();
    store.getState().undo();
    expect(linksOf(store.getState().doc)).toHaveLength(3);
  });

  it("a refused connection changes nothing and says why", () => {
    const store = createWorkspaceStore(board());
    const before = store.getState().doc;
    const result = createActions(store).connect({ from: { object: "e" }, to: { object: "t", column: 1 } });
    expect(result).toEqual({
      ok: false,
      message: "A table column can be filled from a graph's function, not from an equation.",
    });
    expect(store.getState().doc).toBe(before);
  });

  it("says the link in words", () => {
    const store = createWorkspaceStore(board());
    const actions = createActions(store);
    const graph = store.getState().doc.objects.g as Graph;
    const result = actions.connect({
      from: { object: "g", function: graph.functions[1]!.id },
      to: { object: "t", column: 2 },
    });
    expect(result.message).toMatch(/^Connected Table.*, column 3: filled from Graph.*, function 2$/);
  });
});
