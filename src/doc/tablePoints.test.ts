import { describe, expect, it } from "vitest";
import { createActions } from "./actions";
import { createEquation, createGraph, createTable } from "./factories";
import { effectiveLinks, withLink } from "./connections";
import { equationsLinkedTo } from "./linkedFunctions";
import type { Graph, Link, Table, WorkspaceDocument } from "./types";
import { documentOf } from "../test/documents";
import { createWorkspaceStore } from "./store";
import { describeInDocument, readAloudTextIn } from "./describe";
import {
  cellNumber,
  effectiveTable,
  fillFunction,
  filledCells,
  isFilled,
  withFilledTables,
  isTablePointId,
  pointsPlottedOn,
  readTableRows,
  skippedNote,
  stablePoints,
  tablePoints,
  viewportAround,
} from "./tablePoints";

const at = { x: 0, y: 0 };
const table = (rows: string[][], id = "t") => createTable({ id, position: at, cells: [["x", "y"], ...rows] });

describe("cellNumber", () => {
  it("reads whole numbers, decimals, negatives, a typographic minus and plain fractions", () => {
    expect(["3", " 4 ", "-2.5", ".5", "+7", "−3", "1/2", "-1/4"].map(cellNumber)).toEqual([
      3, 4, -2.5, 0.5, 7, -3, 0.5, -0.25,
    ]);
  });
  it("is null for anything else", () => {
    for (const bad of ["", " ", "abc", "1,5", "1e3", "1/0/2", "x", "--1", "1/", "∞", "NaN"])
      expect(cellNumber(bad), bad).toBeNull();
    expect(cellNumber("1/0")).toBeNull();
  });
});

describe("readTableRows", () => {
  it("plots the rows under the headings, x from the first column and y from the second", () => {
    const { points, skipped } = readTableRows(
      table([
        ["1", "2"],
        ["-3", "4.5"],
      ]).cells,
    );
    expect(points).toEqual([
      { row: 1, x: 1, y: 2 },
      { row: 2, x: -3, y: 4.5 },
    ]);
    expect(skipped).toEqual([]);
  });

  it("never reads the headings row as a point", () => {
    expect(readTableRows([["1", "2"]]).points).toEqual([]);
  });

  it("leaves blank rows alone, and skips rows with text or only one number, saying which", () => {
    const { points, skipped } = readTableRows(
      table([
        ["", ""],
        ["2", ""],
        ["five", "6"],
        ["7", "8"],
        ["", "9"],
        ["  ", " "],
      ]).cells,
    );
    expect(points).toEqual([{ row: 4, x: 7, y: 8 }]);
    expect(skipped).toEqual([2, 3, 5]);
  });

  it("uses only the first two columns", () => {
    const cells = [
      ["x", "y", "note"],
      ["1", "2", "hello"],
    ];
    expect(readTableRows(cells).points).toEqual([{ row: 1, x: 1, y: 2 }]);
  });

  it("makes no points of a table with one column", () => {
    expect(readTableRows([["x"], ["1"]])).toEqual({ points: [], skipped: [1] });
  });
});

describe("tablePoints", () => {
  it("makes graph points with ids that name the table and row, so they can't be dragged or confused", () => {
    const [point] = tablePoints(table([["1", "2"]], "tab"));
    expect(point).toMatchObject({ id: "table:tab:1", x: 1, y: 2, name: "(1, 2)", hideName: true });
    expect(isTablePointId(point!.id)).toBe(true);
    expect(isTablePointId("p1")).toBe(false);
  });

  it("gives the same array for the same points, so an unchanged graph isn't drawn again", () => {
    const one = stablePoints(tablePoints(table([["1", "2"]])));
    const two = stablePoints(tablePoints(table([["1", "2"]])));
    expect(two).toBe(one);
    expect(stablePoints(tablePoints(table([["1", "3"]])))).not.toBe(one);
    expect(stablePoints([])).toBe(stablePoints([]));
  });
});

describe("pointsPlottedOn", () => {
  const graph = createGraph({ id: "g", position: at, functions: [] });
  const other = createGraph({ id: "g2", position: at, functions: [] });
  const linked = (id: string, to: string, rows: string[][]) => ({ ...table(rows, id), graphLink: to });

  it("is every row of every table linked to that graph, and nothing from other tables or graphs", () => {
    const doc = documentOf([
      graph,
      other,
      linked("a", "g", [["1", "1"]]),
      linked("b", "g", [
        ["2", "2"],
        ["3", "3"],
      ]),
      linked("c", "g2", [["9", "9"]]),
      table([["8", "8"]], "free"),
    ]);
    expect(pointsPlottedOn(doc, "g").map((p) => p.id)).toEqual(["table:a:1", "table:b:1", "table:b:2"]);
    expect(pointsPlottedOn(doc, "g2")).toHaveLength(1);
  });

  it("follows each typed cell, and stops when the link is taken away", () => {
    const store = createWorkspaceStore(documentOf([graph, table([["1", "2"]])]));
    const actions = createActions(store);
    const plotted = () => pointsPlottedOn(store.getState().doc, "g");
    expect(plotted()).toEqual([]);
    expect(actions.linkGraph("t", "g")).toBe(true);
    expect(plotted().map((p) => [p.x, p.y])).toEqual([[1, 2]]);
    actions.update("t", {
      cells: table([
        ["1", "5"],
        ["4", "x"],
      ]).cells,
    });
    expect(plotted().map((p) => [p.x, p.y])).toEqual([[1, 5]]);
    expect(actions.unlinkGraph("t")).toBe(true);
    expect(plotted()).toEqual([]);
    actions.undo();
    expect(plotted()).toHaveLength(1);
  });
});

describe("linking from the actions", () => {
  it("a table can't be linked to what isn't a graph, or a table that isn't there", () => {
    const store = createWorkspaceStore(documentOf([table([], "t"), table([], "u")]));
    const actions = createActions(store);
    expect(actions.linkGraph("t", "u")).toBe(false);
    expect(actions.linkGraph("nope", "u")).toBe(false);
    expect(actions.unlinkGraph("t")).toBe(false);
    expect(actions.linkToNewGraph("nope")).toBeNull();
  });

  it("makes a new graph beside the table, fitted to its points, and links it, as one undo step", () => {
    const store = createWorkspaceStore(
      documentOf([
        table(
          [
            ["20", "100"],
            ["40", "250"],
          ],
          "t",
        ),
      ]),
    );
    const actions = createActions(store);
    const graph = actions.linkToNewGraph("t");
    const { doc, past, selection } = store.getState();
    expect(graph).toMatchObject({ type: "graph", display: "plane" });
    expect(past).toHaveLength(1);
    expect(selection).toEqual(["t"]);
    const t = doc.objects.t!;
    expect(graph!.position.x).toBeGreaterThan(t.position.x + (t.type === "table" ? t.size.width : 0));
    expect(t).toMatchObject({ graphLink: graph!.id });
    // Its view holds both points (they're nowhere near the usual -10 to 10).
    const view = (doc.objects[graph!.id] as { viewport: { xMin: number; xMax: number; yMin: number; yMax: number } })
      .viewport;
    expect(view.xMin).toBeLessThanOrEqual(0);
    expect(view.xMax).toBeGreaterThanOrEqual(40);
    expect(view.yMin).toBeLessThanOrEqual(0);
    expect(view.yMax).toBeGreaterThanOrEqual(250);
    actions.undo();
    expect(store.getState().doc.order).toEqual(["t"]);
    expect(store.getState().doc.objects.t).not.toHaveProperty("graphLink");
    actions.redo();
    expect(store.getState().doc.objects.t).toMatchObject({ graphLink: graph!.id });
  });

  it("linking again moves the link to the other graph", () => {
    const store = createWorkspaceStore(
      documentOf([createGraph({ id: "g", position: at }), createGraph({ id: "h", position: at }), table([], "t")]),
    );
    const actions = createActions(store);
    actions.linkGraph("t", "g");
    actions.linkGraph("t", "h");
    expect(store.getState().doc.objects.t).toMatchObject({ graphLink: "h" });
    expect(actions.linkGraph("t", "h")).toBe(false);
  });
});

describe("viewportAround", () => {
  it("is null with no points, and keeps the axes and at least ten units in view", () => {
    expect(viewportAround([])).toBeNull();
    const view = viewportAround([{ x: 1, y: 1 }])!;
    expect(view.xMax - view.xMin).toBeGreaterThanOrEqual(10);
    expect(view.xMin).toBeLessThanOrEqual(0);
    expect(view.yMax).toBeGreaterThanOrEqual(1);
  });
  it("holds points on the negative side too", () => {
    const view = viewportAround([
      { x: -30, y: -2 },
      { x: 5, y: 8 },
    ])!;
    expect(view.xMin).toBeLessThan(-30);
    expect(view.xMax).toBeGreaterThan(5);
  });
});

describe("skippedNote", () => {
  it("says which rows, or nothing", () => {
    expect(skippedNote([])).toBe("");
    expect(skippedNote([3])).toBe("Row 3 is not plotted: x and y must both be numbers.");
    expect(skippedNote([2, 5])).toBe("Rows 2, 5 are not plotted: x and y must both be numbers.");
  });
});

describe("filling the y column from the graph (step G3)", () => {
  const graphWith = (...functions: string[]) => createGraph({ id: "g", position: at, functions });
  const filledTable = (rows: string[][]) => ({ ...table(rows), graphLink: "g", fillY: true as const });

  it("uses the first plain y = f(x), skipping inequalities, x = curves and empty or unreadable ones", () => {
    expect(fillFunction(graphWith("y=2x+1"))!(3)).toBe(7);
    expect(fillFunction(graphWith("y<x", "x=3", "", "y=x^2"))!(3)).toBe(9);
    expect(fillFunction(graphWith("y<x", "x^2+y^2=25"))).toBeNull();
    expect(fillFunction(graphWith())).toBeNull();
  });

  it("works out y for each row with a number for x, and leaves the rest empty", () => {
    const f = fillFunction(graphWith("y=2x+1"))!;
    expect(
      filledCells(
        table([
          ["1", "99"],
          ["", "5"],
          ["two", "6"],
          ["-3", ""],
          ["0.5", ""],
        ]).cells,
        f,
      ),
    ).toEqual([
      ["x", "y"],
      ["1", "3"],
      ["", ""],
      ["two", ""],
      ["-3", "-5"],
      ["0.5", "2"],
    ]);
  });

  it("leaves a value empty where the function isn't defined, so that row isn't plotted", () => {
    const f = fillFunction(graphWith("y=1/x"))!;
    const cells = filledCells(
      table([
        ["0", ""],
        ["2", ""],
      ]).cells,
      f,
    );
    expect(cells[1]).toEqual(["0", ""]);
    expect(cells[2]).toEqual(["2", "0.5"]);
    expect(readTableRows(cells)).toMatchObject({ skipped: [1], points: [{ row: 2, x: 2, y: 0.5 }] });
  });

  it("shows the table filled and plots it, only while set to fill and the graph has a function", () => {
    const doc = documentOf([
      graphWith("y=2x"),
      filledTable([
        ["1", ""],
        ["4", "x"],
      ]),
    ]);
    const shown = effectiveTable(doc, doc.objects.t as never);
    expect(shown.cells.map((r) => r[1])).toEqual(["y", "2", "8"]);
    expect(isFilled(doc, doc.objects.t as never)).toBe(true);
    expect(pointsPlottedOn(doc, "g").map((p) => [p.x, p.y])).toEqual([
      [1, 2],
      [4, 8],
    ]);
    expect(withFilledTables(doc).objects.t).toEqual(shown);
    // The typed y values stay in the table itself.
    expect((doc.objects.t as unknown as { cells: string[][] }).cells[2]![1]).toBe("x");

    const noFunction = documentOf([graphWith(), filledTable([["1", "7"]])]);
    expect(isFilled(noFunction, noFunction.objects.t as never)).toBe(false);
    expect(withFilledTables(noFunction)).toBe(noFunction);
    expect(pointsPlottedOn(noFunction, "g").map((p) => [p.x, p.y])).toEqual([[1, 7]]);

    const plain = documentOf([graphWith("y=2x"), { ...table([["1", "7"]]), graphLink: "g" }]);
    expect(withFilledTables(plain)).toBe(plain);
  });

  it("follows the function when it changes, and the slider's value", () => {
    const store = createWorkspaceStore(documentOf([graphWith("y=2x"), filledTable([["3", ""]])]));
    const actions = createActions(store);
    const y = () => effectiveTable(store.getState().doc, store.getState().doc.objects.t as never).cells[1]![1];
    expect(y()).toBe("6");
    actions.update("g", { functions: [{ id: "f", latex: "y=x+1", color: "#000" }] });
    expect(y()).toBe("4");
    actions.update("g", { functions: [] });
    expect(isFilled(store.getState().doc, store.getState().doc.objects.t as never)).toBe(false);
  });

  it("typing an x is one undo step that adds its y", () => {
    const store = createWorkspaceStore(documentOf([graphWith("y=3x"), filledTable([["", ""]])]));
    const actions = createActions(store);
    const t = () => store.getState().doc.objects.t as unknown as { cells: string[][] };
    actions.update("t", { cells: [t().cells[0]!, ["5", ""]] });
    expect(store.getState().past).toHaveLength(1);
    expect(effectiveTable(store.getState().doc, t() as never).cells[1]).toEqual(["5", "15"]);
    actions.undo();
    expect(effectiveTable(store.getState().doc, t() as never).cells[1]).toEqual(["", ""]);
  });

  it("is said in the description and read aloud: the table's rows filled, and how many points the graph has", () => {
    const store = createWorkspaceStore(
      documentOf([
        graphWith("y=2x"),
        filledTable([
          ["1", ""],
          ["x", ""],
          ["3", ""],
        ]),
      ]),
    );
    const { doc } = store.getState();
    const graphLine = describeInDocument(doc, doc.objects.g!);
    expect(graphLine).toContain("2 points from Table");
    expect(readAloudTextIn(doc, doc.objects.g!)).toContain("2 points from Table.");
    const tableLine = describeInDocument(doc, doc.objects.t!);
    expect(tableLine).toContain("row 1: 1, 2");
    expect(tableLine).toContain("Plotted on Graph, its y column filled in from the graph's function");
    expect(tableLine).toContain("Row 2 is not plotted");
    expect(readAloudTextIn(doc, doc.objects.t!)).toContain("row 3: 3, 6");
  });

  it("says one point, and no points yet", () => {
    const one = documentOf([graphWith("y=x"), { ...table([["1", "1"]]), graphLink: "g" }]);
    expect(describeInDocument(one, one.objects.g!)).toContain("1 point from Table");
    const none = documentOf([graphWith("y=x"), { ...table([]), graphLink: "g" }]);
    expect(describeInDocument(none, none.objects.g!)).toContain("no points yet from Table");
  });
});

describe("links stored on the board (Track N, step N1)", () => {
  const at = { x: 0, y: 0 };
  const base = () =>
    documentOf([
      createGraph({ id: "g", position: at, functions: ["y=2x+1", "y=x^2"] }),
      createTable({ id: "t", position: at, columns: 3 }),
    ]);
  const withStored = (links: Link[]): WorkspaceDocument => {
    let doc = base();
    for (const l of links) doc = withLink(doc, l, true);
    return doc;
  };
  const fn2 = (doc: WorkspaceDocument) => (doc.objects.g as Graph).functions[1]!.id;

  it("fill a column from the graph's second function", () => {
    const doc0 = base();
    const doc = withLink(doc0, { from: { object: "g", function: fn2(doc0) }, to: { object: "t", column: 1 } }, true);
    const table = doc.objects.t as Table;
    const edited: Table = { ...table, cells: table.cells.map((row, i) => (i === 1 ? ["3", "", ""] : row)) };
    const shown = effectiveTable({ ...doc, objects: { ...doc.objects, t: edited } }, edited);
    expect(shown.cells[1]![1]).toBe("9");
  });

  it("plot another column, with its own point ids", () => {
    const doc = withStored([{ from: { object: "t", column: 2 }, to: { object: "g" } }]);
    const table = doc.objects.t as Table;
    const cells = table.cells.map((row, i) => (i === 1 ? ["1", "5", "7"] : row));
    const points = pointsPlottedOn({ ...doc, objects: { ...doc.objects, t: { ...table, cells } } }, "g");
    expect(points.map((p) => [p.id, p.y])).toEqual([[`table:t:1:c2`, 7]]);
  });

  it("beat the older fields for the same column", () => {
    const doc0 = base();
    const t = doc0.objects.t as Table;
    const old: WorkspaceDocument = {
      ...doc0,
      objects: { ...doc0.objects, t: { ...t, graphLink: "g", fillY: true } },
    };
    const mine = withLink(old, { from: { object: "g", function: fn2(old) }, to: { object: "t", column: 1 } }, true);
    const fills = effectiveLinks(mine).filter((l) => l.to.object === "t" && l.to.column === 1);
    expect(fills).toHaveLength(1);
    expect(fills[0]!.from.function).toBe(fn2(old));
    expect(effectiveLinks(old).some((l) => l.to.column === 1 && l.from.function !== undefined)).toBe(true);
  });

  it("show an equation on the graph", () => {
    const doc = withLink(
      documentOf([createGraph({ id: "g", position: at }), createEquation({ id: "e", position: at, latex: "y=3x" })]),
      { from: { object: "e" }, to: { object: "g" } },
      true,
    );
    expect(equationsLinkedTo(doc, "g").map((e) => e.id)).toEqual(["e"]);
  });
});
