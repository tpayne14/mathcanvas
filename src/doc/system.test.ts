import { describe, expect, it } from "vitest";
import { createActions } from "./actions";
import { checkLink, linksOf } from "./connections";
import { describe as describeObject, describeInDocument, readAloudText } from "./describe";
import { createEquation, createGraph, createSystem, createTable } from "./factories";
import { styleParts } from "./style";
import { createWorkspace } from "./workspace";
import { runBoardCommand, type BoardContext } from "../voice/boardCommands";
import { crossingPoints, equationsLinkedTo, linkedFunctions } from "./linkedFunctions";
import { displayName } from "./naming";
import { canRemoveFunction, systemLatex, withFunctionAdded } from "./system";
import { SYSTEM_FUNCTIONS_MAX, type System } from "./types";
import { validateObject } from "./validate";
import { createWorkspaceStore } from "./store";
import { documentOf } from "../test/documents";
import { pointsOf } from "../canvas/svg/connectionPoints";

const at = { x: 0, y: 0 };

const setup = () => {
  const store = createWorkspaceStore(
    documentOf([
      createGraph({ id: "g", position: at, functions: ["y=x"] }),
      createTable({ id: "t", position: at, columns: 3 }),
    ]),
  );
  const actions = createActions(store);
  const sys = actions.addSystem({ functions: ["y=2x+1", "y=-x+7"], position: at }) as System;
  const system = () => store.getState().doc.objects[sys.id] as System;
  return { store, actions, sys, system };
};

describe("a system (Phase 2, P6)", () => {
  it("starts with two empty functions, each with its own id, drawn stacked under a left brace", () => {
    const s = createSystem({ position: at });
    expect(s.rows).toHaveLength(2);
    expect(new Set(s.rows.map((r) => r.id)).size).toBe(2);
    expect(systemLatex(createSystem({ position: at, functions: ["y=2x+1", "x+y=7"] }))).toBe(
      "\\begin{cases}y=2x+1\\\\x+y=7\\end{cases}",
    );
    expect(systemLatex(s)).toContain("\\placeholder{}");
  });

  it("adds and removes functions, each one undo step, and always keeps one", () => {
    const { actions, store, sys, system } = setup();
    const id = actions.addSystemFunction(sys.id)!;
    expect(
      system()
        .rows.map((r) => r.id)
        .at(-1),
    ).toBe(id);
    expect(system().rows).toHaveLength(3);
    expect(actions.setSystemFunction(sys.id, id, "y=3")).toBe(true);
    expect(system().rows[2]!.latex).toBe("y=3");
    expect(actions.setSystemFunction(sys.id, id, "y=3")).toBe(false);
    expect(actions.removeSystemFunction(sys.id, id)).toBe(true);
    expect(system().rows).toHaveLength(2);
    actions.undo();
    expect(system().rows).toHaveLength(3);
    expect(store.getState().past.at(-1)?.label).toMatch(/y=3|Changed|Added/);
    expect(actions.removeSystemFunction(sys.id, system().rows[0]!.id)).toBe(true);
    expect(actions.removeSystemFunction(sys.id, system().rows[0]!.id)).toBe(true);
    expect(system().rows).toHaveLength(1);
    expect(canRemoveFunction(system())).toBe(false);
    expect(actions.removeSystemFunction(sys.id, system().rows[0]!.id)).toBe(false);
    expect(system().rows).toHaveLength(1);
  });

  it("is full at its largest size", () => {
    let s = createSystem({ position: at });
    while (s.rows.length < SYSTEM_FUNCTIONS_MAX) s = withFunctionAdded(s);
    expect(withFunctionAdded(s)).toBe(s);
    const { actions, sys } = setup();
    for (let i = 0; i < SYSTEM_FUNCTIONS_MAX; i++) actions.addSystemFunction(sys.id);
    expect(actions.addSystemFunction(sys.id)).toBeNull();
  });

  it("is named and described in words", () => {
    const { sys, actions, system } = setup();
    expect(displayName(system())).toBe("System of equations 1");
    expect(describeObject(system())).toBe(
      "System of 2 equations: y equals 2 x plus 1; y equals minus x plus 7 at (0, 0)",
    );
    expect(readAloudText(system())).toMatch(/^System of 2 equations: y equals 2 x plus 1/);
    const empty = actions.addSystem({ position: at });
    expect(describeObject(empty)).toMatch(/^System of 2 equations, empty at/);
    expect(sys.type).toBe("system");
  });

  it("is saved and loaded through the document check", () => {
    const { system } = setup();
    expect(validateObject(JSON.parse(JSON.stringify(system())), system().id)).toEqual(system());
    const bad = { ...system(), rows: [] };
    expect(() => validateObject(bad, system().id)).toThrow(/1 to 12 functions/);
    const twice = { ...system(), rows: [system().rows[0], system().rows[0]] };
    expect(() => validateObject(twice, system().id)).toThrow(/same id/);
    expect(() => validateObject({ ...system(), rows: [{ id: "a" }] }, system().id)).toThrow();
  });

  describe("linked to a graph", () => {
    it("joins a graph through one port and puts every function on it, after the graph's own", () => {
      const { actions, sys, store } = setup();
      expect(pointsOf(store.getState().doc, sys.id, false)).toHaveLength(1);
      expect(actions.connect({ from: { object: sys.id }, to: { object: "g" } }).ok).toBe(true);
      const doc = store.getState().doc;
      expect(equationsLinkedTo(doc, "g").map((o) => o.id)).toEqual([sys.id]);
      const shown = linkedFunctions(doc, doc.objects.g as never);
      expect(shown.map((f) => f.latex)).toEqual(["y=2x+1", "y=-x+7"]);
      expect(new Set(shown.map((f) => f.id)).size).toBe(2);
      expect(new Set(shown.map((f) => f.color)).size).toBe(2);
      // The lines cross, where the graph marks it.
      expect(crossingPoints(doc, "g").map((p) => p.name)).toEqual(["(2, 5)"]);
      expect(describeInDocument(doc, doc.objects.g!)).toContain(
        "Shows y equals 2 x plus 1 and y equals minus x plus 7",
      );
    });

    it("follows the functions as they are added, changed and removed, and keeps the others' ids and colors", () => {
      const { actions, sys, store, system } = setup();
      actions.connect({ from: { object: sys.id }, to: { object: "g" } });
      const shown = () => {
        const doc = store.getState().doc;
        return linkedFunctions(doc, doc.objects.g as never);
      };
      const before = shown();
      const extra = actions.addSystemFunction(sys.id)!;
      actions.setSystemFunction(sys.id, extra, "y=4");
      expect(shown().map((f) => f.latex)).toEqual(["y=2x+1", "y=-x+7", "y=4"]);
      actions.removeSystemFunction(sys.id, system().rows[0]!.id);
      expect(shown().map((f) => f.latex)).toEqual(["y=-x+7", "y=4"]);
      expect(shown()[0]!.id).toBe(before[1]!.id);
      // An empty function adds nothing.
      actions.setSystemFunction(sys.id, extra, "");
      expect(shown().map((f) => f.latex)).toEqual(["y=-x+7"]);
    });

    it("unlinking takes them all away, and deleting either end drops the link, undo bringing both back", () => {
      const { actions, sys, store } = setup();
      const link = { from: { object: sys.id }, to: { object: "g" } };
      actions.connect(link);
      const count = () => linkedFunctions(store.getState().doc, store.getState().doc.objects.g as never).length;
      expect(count()).toBe(2);
      expect(actions.disconnect(link)).toBe(true);
      expect(count()).toBe(0);
      actions.undo();
      expect(count()).toBe(2);
      actions.remove([sys.id]);
      expect(count()).toBe(0);
      expect(store.getState().doc.links).toBeUndefined();
      actions.undo();
      expect(count()).toBe(2);
      actions.remove(["g"]);
      expect(store.getState().doc.links).toBeUndefined();
      actions.undo();
      expect(count()).toBe(2);
    });

    it("refuses a number line and a table column, with the reason", () => {
      const { actions, sys, store } = setup();
      const line = actions.addGraph({ position: at, display: "numberLine", functions: ["x>3"] });
      expect(checkLink(store.getState().doc, { from: { object: sys.id }, to: { object: line.id } })).toMatchObject({
        ok: false,
        reason: expect.stringContaining("a system follows a graph"),
      });
      expect(
        checkLink(store.getState().doc, { from: { object: sys.id }, to: { object: "t", column: 1 } }),
      ).toMatchObject({
        ok: false,
        reason: "A table column can be filled from a graph's function, not from a system.",
      });
    });
  });
});

describe("systems by voice and the command box (P6)", () => {
  function board() {
    const workspace = createWorkspace();
    const { actions, store } = workspace;
    const graph = actions.addGraph({ position: at, functions: [] });
    const system = actions.addSystem({ functions: ["y=x", "y=2x"], position: at }) as System;
    const edited: unknown[][] = [];
    const ctx = {
      workspace,
      canvas: null,
      read() {},
      editOnBoard: (...args: unknown[]) => edited.push(args),
    } as unknown as BoardContext;
    const run = (command: Parameters<typeof runBoardCommand>[0]) => runBoardCommand(command, ctx);
    return { store, actions, graph, system, run, edited };
  }

  it("adds a function to the selected system and opens it there, and deletes one, never the last", () => {
    const { actions, store, system, run, edited } = board();
    actions.select([system.id]);
    expect(run({ kind: "systemFunction", what: "add" })).toMatchObject({ ok: true });
    const rows = () => (store.getState().doc.objects[system.id] as System).rows;
    expect(rows()).toHaveLength(3);
    expect(edited).toEqual([[system.id, rows()[2]!.id]]);
    expect(run({ kind: "systemFunction", what: "remove" })).toMatchObject({ ok: true });
    expect(rows()).toHaveLength(2);
    run({ kind: "systemFunction", what: "remove" });
    expect(rows()).toHaveLength(1);
    expect(run({ kind: "systemFunction", what: "remove" })).toMatchObject({
      ok: false,
      message: "A system keeps at least one function.",
    });
  });

  it("says what to select when there is no system to change", () => {
    const { actions, system, run } = board();
    actions.remove([system.id]);
    expect(run({ kind: "systemFunction", what: "add" })).toMatchObject({ ok: false });
  });

  it("links the selected system to the only graph, and unlinks it", () => {
    const { actions, store, system, run } = board();
    actions.select([system.id]);
    expect(run({ kind: "linkGraph" })).toMatchObject({ ok: true });
    expect(linksOf(store.getState().doc)).toHaveLength(1);
    expect(run({ kind: "unlinkGraph" })).toMatchObject({ ok: true });
    expect(linksOf(store.getState().doc)).toHaveLength(0);
  });

  it("shares a text's style parts and size, like an equation", () => {
    const { system } = board();
    expect(styleParts(system)).toEqual(styleParts(createEquation({ position: at, latex: "x" })));
  });
});

describe("one System of Equations object, however it is made (P12)", () => {
  const cases = "\\begin{cases}y=2x+1\\\\x+y=7\\end{cases}";

  it("an equation added written as a system is a system of equations", () => {
    const store = createWorkspaceStore();
    const actions = createActions(store);
    const made = actions.addEquation({ latex: cases, position: at, label: "Pair" });
    expect(made.type).toBe("system");
    expect((made as System).rows.map((r) => r.latex)).toEqual(["y=2x+1", "x+y=7"]);
    expect(made.label).toBe("Pair");
    const and = actions.addEquation({ latex: "y=2x+1\\land x+y=7", position: at });
    expect(and.type).toBe("system");
    expect(actions.addEquation({ latex: "2x+3=7", position: at }).type).toBe("equation");
  });

  it("an equation changed to a system becomes the same object as one, in one undo step", () => {
    const store = createWorkspaceStore();
    const actions = createActions(store);
    const first = actions.addEquation({ latex: "y=1", position: at });
    const eq = actions.addEquation({ latex: "2x+3=7", position: at, fontSize: 30, label: "Mine" });
    const last = actions.addEquation({ latex: "y=2", position: at });
    actions.setStyle(eq.id, { stroke: "#e03131" });
    expect(actions.setLatex(eq.id, cases)).toBe(true);
    const doc = () => store.getState().doc;
    expect(doc().order).toEqual([first.id, eq.id, last.id]);
    expect(doc().objects[eq.id]).toMatchObject({
      type: "system",
      fontSize: 30,
      label: "Mine",
      style: { stroke: "#e03131" },
    });
    expect((doc().objects[eq.id] as System).rows.map((r) => r.latex)).toEqual(["y=2x+1", "x+y=7"]);
    actions.undo();
    expect(doc().objects[eq.id]).toMatchObject({ type: "equation", latex: "2x+3=7" });
    expect(doc().order).toEqual([first.id, eq.id, last.id]);
    // Redo brings the system back, still one object.
    actions.redo();
    expect(doc().objects[eq.id]!.type).toBe("system");
    expect(doc().order).toHaveLength(3);
  });

  it("keeps its steps and its link to a graph when it becomes a system", () => {
    const store = createWorkspaceStore(documentOf([createGraph({ id: "g", position: at, functions: [] })]));
    const actions = createActions(store);
    const eq = actions.addEquation({ latex: "2x+3=7", position: at });
    actions.linkGraph(eq.id, "g");
    actions.addSolveStep(eq.id, "2x=4", "x");
    expect(actions.makeSystem(eq.id, ["2x+3=7", "y=x"])).toBe(true);
    const system = store.getState().doc.objects[eq.id] as System;
    expect(system.solving?.steps).toHaveLength(1);
    expect(system.graphLink).toBe("g");
    expect(actions.makeSystem(eq.id)).toBe(false);
  });

  it("a system becomes one equation again, its first written function, and that undoes", () => {
    const store = createWorkspaceStore();
    const actions = createActions(store);
    const sys = actions.addSystem({ functions: ["", "x+y=7"], position: at });
    expect(actions.makeEquation(sys.id)).toBe(true);
    expect(store.getState().doc.objects[sys.id]).toMatchObject({ type: "equation", latex: "x+y=7" });
    actions.undo();
    expect(store.getState().doc.objects[sys.id]!.type).toBe("system");
    expect(actions.makeEquation("nothing")).toBe(false);
  });

  it("is named System of equations, by what it says", () => {
    expect(displayName(createSystem({ position: at, functions: ["y=x", "y=2x"] }))).toBe(
      "System of equations: y equals x; y equals 2 x",
    );
    expect(displayName(createSystem({ position: at }))).toBe("Empty system of equations");
    expect(displayName(createSystem({ position: at, label: "System of equations 3" }))).toBe("System of equations 3");
  });
});
