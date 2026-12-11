import { describe, expect, it } from "vitest";
import { createActions } from "./actions";
import { describeInDocument, readAloudTextIn } from "./describe";
import { createEquation, createGraph, createTable } from "./factories";
import {
  crossingPoints,
  equationsLinkedTo,
  isLinkedFunctionId,
  linkedFunctions,
  LINKED_FUNCTION_PREFIX,
  stableFunctions,
} from "./linkedFunctions";
import { createWorkspace } from "./workspace";
import { runBoardCommand, type BoardContext } from "../voice/boardCommands";
import { documentOf } from "../test/documents";
import { createWorkspaceStore } from "./store";

const at = { x: 0, y: 0 };

describe("an equation linked to a graph (step G4)", () => {
  const board = () =>
    documentOf([
      createGraph({ id: "g", position: at, functions: ["y=x"] }),
      { ...createEquation({ id: "e", position: at, latex: "y=2x+1" }), graphLink: "g" },
      createEquation({ id: "free", position: at, latex: "y=5" }),
      { ...createEquation({ id: "empty", position: at, latex: "  " }), graphLink: "g" },
    ]);

  it("gives the graph one function for each linked equation with something in it, after its own", () => {
    const doc = board();
    expect(equationsLinkedTo(doc, "g").map((e) => e.id)).toEqual(["e", "empty"]);
    const [fn, ...rest] = linkedFunctions(doc, doc.objects.g as never);
    expect(rest).toEqual([]);
    expect(fn).toMatchObject({ id: `${LINKED_FUNCTION_PREFIX}e`, latex: "y=2x+1" });
    expect(isLinkedFunctionId(fn!.id)).toBe(true);
    expect(isLinkedFunctionId("f1")).toBe(false);
    // Its color is not the graph's own function's.
    expect(fn!.color).not.toBe((doc.objects.g as unknown as { functions: { color: string }[] }).functions[0]!.color);
  });

  it("is never stored in the graph, follows the equation as it's typed, and goes when unlinked", () => {
    const store = createWorkspaceStore(board());
    const actions = createActions(store);
    const latexes = () => {
      const { doc } = store.getState();
      return linkedFunctions(doc, doc.objects.g as never).map((f) => f.latex);
    };
    expect(latexes()).toEqual(["y=2x+1"]);
    actions.setText("e", "ignored");
    actions.update("e", { latex: "y=3x" });
    expect(latexes()).toEqual(["y=3x"]);
    expect((store.getState().doc.objects.g as unknown as { functions: unknown[] }).functions).toHaveLength(1);
    actions.unlinkGraph("e");
    expect(latexes()).toEqual([]);
    actions.undo();
    expect(latexes()).toEqual(["y=3x"]);
    actions.remove(["g"]);
    expect(store.getState().doc.objects.e).not.toHaveProperty("graphLink");
  });

  it("gives the same array for the same functions", () => {
    const doc = board();
    const one = stableFunctions(linkedFunctions(doc, doc.objects.g as never));
    expect(stableFunctions(linkedFunctions(doc, doc.objects.g as never))).toBe(one);
    expect(stableFunctions([])).toBe(stableFunctions([]));
  });

  it("is said by the graph and by the equation, in the description and read aloud", () => {
    const doc = board();
    expect(describeInDocument(doc, doc.objects.g!)).toContain("Shows y equals 2 x plus 1");
    expect(readAloudTextIn(doc, doc.objects.g!)).toContain("Shows y equals 2 x plus 1");
    expect(describeInDocument(doc, doc.objects.e!)).toContain("Linked to Graph, which follows it");
    expect(readAloudTextIn(doc, doc.objects.e!)).toContain("Linked to Graph, which follows it");
    expect(describeInDocument(doc, doc.objects.free!)).not.toContain("Linked");
  });

  it("a graph with a table and an equation says both", () => {
    const doc = documentOf([
      createGraph({ id: "g", position: at }),
      {
        ...createTable({
          id: "t",
          position: at,
          cells: [
            ["x", "y"],
            ["1", "2"],
          ],
        }),
        graphLink: "g",
      },
      { ...createEquation({ id: "e", position: at, latex: "y=x" }), graphLink: "g" },
    ]);
    expect(describeInDocument(doc, doc.objects.g!)).toContain("1 point from Table. Shows y equals x");
  });
});

describe("“link to graph” by voice (step G4)", () => {
  function setup() {
    const workspace = createWorkspace();
    const { actions, store } = workspace;
    const graph = actions.addGraph({ position: at, functions: [] });
    const eq = actions.addEquation({ latex: "y=2x", position: at });
    const table = actions.addShape({ kind: "rectangle", position: at });
    const ctx = { workspace, canvas: null, read() {} } as unknown as BoardContext;
    const run = (kind: "linkGraph" | "unlinkGraph") => runBoardCommand({ kind }, ctx);
    return { store, actions, graph, eq, table, run };
  }

  it("links the selected equation and graph, in one undo step", () => {
    const { store, actions, graph, eq, run } = setup();
    actions.select([eq.id, graph.id]);
    const before = store.getState().past.length;
    expect(run("linkGraph")).toMatchObject({ ok: true });
    expect(store.getState().doc.objects[eq.id]).toMatchObject({ graphLink: graph.id });
    expect(store.getState().past).toHaveLength(before + 1);
    actions.select([eq.id]);
    expect(run("unlinkGraph")).toMatchObject({ ok: true });
    expect(store.getState().doc.objects[eq.id]).not.toHaveProperty("graphLink");
  });

  it("links the one thing selected to the board's only graph", () => {
    const { store, actions, graph, eq, run } = setup();
    actions.select([eq.id]);
    expect(run("linkGraph")).toMatchObject({ ok: true });
    expect(store.getState().doc.objects[eq.id]).toMatchObject({ graphLink: graph.id });
  });

  it("says what to do when it can't", () => {
    const { actions, eq, table, run } = setup();
    actions.select([table.id]);
    expect(run("linkGraph")).toMatchObject({ ok: false });
    actions.select([]);
    expect(run("linkGraph")).toMatchObject({ ok: false });
    actions.addGraph({ position: at, functions: [] });
    actions.select([eq.id]);
    expect(run("linkGraph")).toMatchObject({ ok: false, message: expect.stringContaining("Select") });
    expect(run("unlinkGraph")).toMatchObject({ ok: true, message: expect.stringContaining("isn't linked") });
  });
});

describe("sliders for a linked equation's letters (step G5)", () => {
  const setup = () => {
    const store = createWorkspaceStore(
      documentOf([
        createGraph({ id: "g", position: at, functions: ["y=x"] }),
        { ...createEquation({ id: "e", position: at, latex: "y=mx+b" }), graphLink: "g" },
      ]),
    );
    return { store, actions: createActions(store) };
  };
  const params = (store: ReturnType<typeof setup>["store"]) =>
    (store.getState().doc.objects.g as unknown as { parameters: { name: string; value: number; max: number }[] })
      .parameters;

  it("moves a slider for a letter only the linked equation uses, as one undo step", () => {
    const { store, actions } = setup();
    expect(params(store)).toEqual([]);
    expect(actions.setParameter("g", "m", 3)).toBe(true);
    expect(params(store).find((p) => p.name === "m")?.value).toBe(3);
    expect(params(store).map((p) => p.name)).toEqual(["b", "m"]);
    expect(store.getState().past).toHaveLength(1);
    actions.undo();
    expect(params(store)).toEqual([]);
  });

  it("types a value past the range and sets the range, for those letters too", () => {
    const { store, actions } = setup();
    expect(actions.typeParameter("g", "b", 25)).toBe(true);
    expect(params(store).find((p) => p.name === "b")).toMatchObject({ value: 25, max: 25 });
    expect(actions.setParameterRange("g", "m", { max: 20 })).toBe(true);
    expect(params(store).find((p) => p.name === "m")?.max).toBe(20);
  });

  it("still refuses a letter nothing uses", () => {
    const { actions } = setup();
    expect(actions.setParameter("g", "q", 2)).toBe(false);
  });

  it("keeps a linked letter's value when the graph's own functions are edited", () => {
    const { store, actions } = setup();
    actions.setParameter("g", "m", 3);
    actions.setGraphFunctions("g", [{ id: "f2", latex: "y=2x", color: "#000" }]);
    expect(params(store).find((p) => p.name === "m")?.value).toBe(3);
    actions.addGraphFunction("g", "y=kx");
    expect(params(store).find((p) => p.name === "m")?.value).toBe(3);
    // Without the equation linked, the letter goes with the functions, as before.
    actions.unlinkGraph("e");
    actions.setGraphFunctions("g", [{ id: "f3", latex: "y=x", color: "#000" }]);
    expect(params(store).find((p) => p.name === "m")).toBeUndefined();
  });
});

describe("a system linked to a graph (step A4)", () => {
  const board = (latex: string) =>
    documentOf([
      createGraph({ id: "g", position: at, functions: [] }),
      { ...createEquation({ id: "s", position: at, latex }), graphLink: "g" },
    ]);
  const cases = (a: string, b: string) => `\\begin{cases}${a}\\\\${b}\\end{cases}`;

  it("draws both lines and marks where they cross", () => {
    const doc = board(cases("y=2x+1", "x+y=7"));
    const fns = linkedFunctions(doc, doc.objects.g as never);
    expect(fns.map((f) => f.latex)).toEqual(["y=2x+1", "x+y=7"]);
    expect(new Set(fns.map((f) => f.id)).size).toBe(2);
    expect(fns.every((f) => isLinkedFunctionId(f.id))).toBe(true);
    expect(crossingPoints(doc, "g")).toMatchObject([{ x: 2, y: 5, name: "(2, 5)" }]);
  });
  it("has no crossing for parallel lines or the same line", () => {
    expect(crossingPoints(board(cases("y=2x+1", "y=2x+3")), "g")).toEqual([]);
    expect(crossingPoints(board(cases("y=2x+1", "2y=4x+2")), "g")).toEqual([]);
    expect(crossingPoints(board("y=2x+1"), "g")).toEqual([]);
  });
  it("is said in the graph's description", () => {
    const doc = board(cases("y=2x+1", "x+y=7"));
    expect(describeInDocument(doc, doc.objects.g!)).toContain("The two lines cross at (2, 5)");
  });
});
