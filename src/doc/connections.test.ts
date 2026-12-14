import { describe, expect, it } from "vitest";
import { applyCommand, CommandError, type Command } from "./commands";
import { checkLink, dropBrokenLinks, linkKey, linksOf } from "./connections";
import { createEquation, createGraph, createTable } from "./factories";
import type { Graph, Link, Table, WorkspaceDocument } from "./types";
import { documentOf } from "../test/documents";

/** Links of the three kinds, and the rules that refuse any other (Track N, step N1). */

const at = { x: 0, y: 0 };
const board = () =>
  documentOf([
    createGraph({ id: "g", position: at, functions: ["y=2x+1", "y=x^2", "y>x"] }),
    createGraph({ id: "g2", position: at, functions: ["y=x"] }),
    createGraph({ id: "n", position: at, functions: ["x>3"], display: "numberLine" }),
    createTable({ id: "t", position: at, columns: 3 }),
    createTable({ id: "t2", position: at }),
    createEquation({ id: "e", position: at, latex: "y=2x+1" }),
    createEquation({ id: "e2", position: at, latex: "y=x" }),
  ]);
const fnId = (doc: WorkspaceDocument, graph: string, n: number) => (doc.objects[graph] as Graph).functions[n]!.id;
const connect = (doc: WorkspaceDocument, link: Link) => applyCommand(doc, { type: "connect", link });
const equationToGraph = (e = "e", g = "g"): Link => ({ from: { object: e }, to: { object: g } });
const fill = (doc: WorkspaceDocument, n = 0, column = 1, graph = "g", table = "t"): Link => ({
  from: { object: graph, function: fnId(doc, graph, n) },
  to: { object: table, column },
});
const plot = (column = 1, table = "t", graph = "g"): Link => ({
  from: { object: table, column },
  to: { object: graph },
});

describe("the three links", () => {
  it("joins an equation to a graph", () => {
    const result = connect(board(), equationToGraph());
    expect(linksOf(result.doc)).toEqual([equationToGraph()]);
    expect(checkLink(board(), equationToGraph())).toMatchObject({ ok: true, kind: "equation" });
  });

  it("joins one function of a graph to a table column, and a table column to a graph", () => {
    const doc = board();
    expect(checkLink(doc, fill(doc, 1, 2))).toMatchObject({ ok: true, kind: "fill" });
    expect(checkLink(doc, plot(2))).toMatchObject({ ok: true, kind: "plot" });
    const both = connect(connect(doc, fill(doc, 1, 2)).doc, plot(2)).doc;
    expect(linksOf(both)).toHaveLength(2);
  });

  it("makes the same link once, and changes nothing the second time", () => {
    const once = connect(board(), equationToGraph());
    expect(connect(once.doc, equationToGraph()).changed).toBe(false);
    expect(Object.keys(once.doc.links!)).toEqual([linkKey(equationToGraph())]);
  });

  it("undoes, and redoes through the inverse's inverse", () => {
    const start = board();
    const first = connect(start, equationToGraph());
    const undone = applyCommand(first.doc, first.inverse);
    expect(undone.doc.links).toBeUndefined();
    expect(undone.doc).toEqual(start);
  });
});

describe("the refusals say why", () => {
  const refused = (doc: WorkspaceDocument, link: Link) => {
    const check = checkLink(doc, link);
    if (check.ok) throw new Error("it was allowed");
    return check.reason;
  };

  it("an equation can't fill a table column", () => {
    expect(refused(board(), { from: { object: "e" }, to: { object: "t", column: 1 } })).toBe(
      "A table column can be filled from a graph's function, not from an equation.",
    );
  });

  it("the first column holds the x values, and a column must exist", () => {
    const doc = board();
    expect(refused(doc, fill(doc, 0, 0))).toMatch(/after the first/);
    expect(refused(doc, fill(doc, 0, 3))).toMatch(/after the first/);
    expect(refused(doc, plot(0))).toMatch(/after the first/);
  });

  it("an inequality or a function that isn't there can't fill a column", () => {
    const doc = board();
    expect(refused(doc, fill(doc, 2))).toMatch(/plain y = f\(x\)/);
    expect(refused(doc, { from: { object: "g", function: "nope" }, to: { object: "t", column: 1 } })).toMatch(
      /Choose one of the graph's functions/,
    );
    expect(refused(doc, { from: { object: "g" }, to: { object: "t", column: 1 } })).toMatch(
      /Choose one of the graph's functions/,
    );
  });

  it("a number line takes no equation, no table points and gives no function", () => {
    const doc = board();
    expect(refused(doc, equationToGraph("e", "n"))).toMatch(/number line/);
    expect(refused(doc, plot(1, "t", "n"))).toMatch(/number line/);
    expect(refused(doc, fill(doc, 0, 1, "n"))).toMatch(/number line/);
  });

  it("nothing else joins, and a missing end is named", () => {
    expect(refused(board(), { from: { object: "t" }, to: { object: "t2" } })).toMatch(
      /table can't link to another table/,
    );
    expect(refused(board(), { from: { object: "g" }, to: { object: "e" } })).toMatch(
      /Nothing links a graph to an equation/,
    );
    expect(refused(board(), { from: { object: "zzz" }, to: { object: "g" } })).toMatch(/no object “zzz”/);
  });

  it("the command throws the reason", () => {
    expect(() => connect(board(), { from: { object: "t" }, to: { object: "t2" } })).toThrow(CommandError);
  });
});

describe("a link takes the place of the one it can't sit beside", () => {
  it("an equation is linked to one graph; undo links it to the first again", () => {
    const first = connect(board(), equationToGraph("e", "g")).doc;
    const moved = connect(first, equationToGraph("e", "g2"));
    expect(linksOf(moved.doc)).toEqual([equationToGraph("e", "g2")]);
    expect(linksOf(applyCommand(moved.doc, moved.inverse).doc)).toEqual([equationToGraph("e", "g")]);
  });

  it("a column is filled from one function; two equations may share a graph", () => {
    const doc = board();
    const first = connect(doc, fill(doc, 0, 1)).doc;
    const second = connect(first, fill(doc, 1, 1));
    expect(linksOf(second.doc)).toEqual([fill(doc, 1, 1)]);
    expect(linksOf(applyCommand(second.doc, second.inverse).doc)).toEqual([fill(doc, 0, 1)]);
    const two = connect(connect(doc, equationToGraph("e")).doc, equationToGraph("e2"));
    expect(linksOf(two.doc)).toHaveLength(2);
  });

  it("a column plots on one graph, and one function may fill several columns", () => {
    const doc = board();
    const moved = connect(connect(doc, plot(1, "t", "g")).doc, plot(1, "t", "g2"));
    expect(linksOf(moved.doc)).toEqual([plot(1, "t", "g2")]);
    const many = connect(connect(doc, fill(doc, 0, 1)).doc, fill(doc, 0, 2));
    expect(linksOf(many.doc)).toHaveLength(2);
  });
});

describe("disconnect", () => {
  it("takes a link away, and undo brings it back", () => {
    const linked = connect(board(), equationToGraph()).doc;
    const gone = applyCommand(linked, { type: "disconnect", link: equationToGraph() });
    expect(gone.doc.links).toBeUndefined();
    expect(applyCommand(gone.doc, gone.inverse).doc).toEqual(linked);
  });

  it("changes nothing when there is no such link", () => {
    expect(applyCommand(board(), { type: "disconnect", link: equationToGraph() }).changed).toBe(false);
  });
});

describe("a link whose end disappears goes, and comes back with it", () => {
  const withAll = (): WorkspaceDocument => {
    const doc = board();
    return [equationToGraph(), fill(doc, 1, 1), plot(2)].reduce((d, link) => connect(d, link).doc, doc);
  };

  it("deleting the graph drops all three; undoing the delete restores them", () => {
    const doc = withAll();
    const deleted = applyCommand(doc, { type: "delete", ids: ["g"] });
    expect(deleted.doc.links).toBeUndefined();
    const undone = applyCommand(deleted.doc, deleted.inverse).doc;
    expect(linksOf(undone).map(linkKey).sort()).toEqual(linksOf(doc).map(linkKey).sort());
  });

  it("deleting the table or the equation drops only its links", () => {
    const doc = withAll();
    expect(linksOf(applyCommand(doc, { type: "delete", ids: ["t"] }).doc)).toEqual([equationToGraph()]);
    expect(linksOf(applyCommand(doc, { type: "delete", ids: ["e"] }).doc)).toHaveLength(2);
  });

  it("removing the function drops the fill; shrinking the table drops the column's links", () => {
    const doc = withAll();
    const graph = doc.objects.g as Graph;
    const without: Command = {
      type: "update",
      id: "g",
      patch: { functions: graph.functions.filter((_, i) => i !== 1) },
    };
    const removed = applyCommand(doc, without);
    expect(linksOf(removed.doc).map((l) => linkKey(l))).toEqual([linkKey(equationToGraph()), linkKey(plot(2))].sort());
    expect(linksOf(applyCommand(removed.doc, removed.inverse).doc)).toHaveLength(3);

    const table = doc.objects.t as Table;
    const narrower: Command = {
      type: "update",
      id: "t",
      patch: { cells: table.cells.map((row) => row.slice(0, 2)) },
    };
    const shrunk = applyCommand(doc, narrower);
    expect(linksOf(shrunk.doc).map(linkKey)).toEqual(
      expect.arrayContaining([linkKey(equationToGraph()), linkKey(fill(doc, 1, 1))]),
    );
    expect(linksOf(shrunk.doc)).toHaveLength(2);
  });

  it("dropBrokenLinks leaves a document with nothing broken as it is", () => {
    const doc = withAll();
    expect(dropBrokenLinks(doc).doc).toBe(doc);
    expect(dropBrokenLinks(board()).dropped).toEqual([]);
  });
});
