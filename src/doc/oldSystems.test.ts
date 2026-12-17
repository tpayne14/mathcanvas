/**
 * Boards saved before P12 hold a system of equations as an equation whose LaTeX is a `cases` environment. They
 * open as a System of Equations object: the same id, place, steps and link, one function for each row, converted
 * once and the same way on every device.
 */
import { generateKeyBetween } from "fractional-indexing";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { createActions } from "./actions";
import { effectiveLinks } from "./connections";
import { createEquation, createGraph } from "./factories";
import { linkedFunctions } from "./linkedFunctions";
import { createWorkspaceStore } from "./store";
import { solveLatex } from "./system";
import type { Equation, Graph, System, WorkspaceDocument } from "./types";
import { DocumentFormatError, validateDocument, validateObject } from "./validate";
import { fromYDoc, objectEntries, objectsOf, Z_KEY } from "./ydoc";
import { documentOf } from "../test/documents";
import { Network } from "../test/network";
import { joinRows } from "../math/systemRows";

const at = { x: 40, y: 60 };
const CASES = "\\begin{cases}y=2x+1\\\\x+y=7\\end{cases}";

/** An equation as a board saved before P12 held a system. */
const oldSystem = (extra: Partial<Equation> = {}): Equation => ({
  ...createEquation({ id: "old", latex: CASES, position: at, fontSize: 30, label: "My system" }),
  ...extra,
});

/** The old equation written into a store's Y.Doc as an older version of the app stored it. */
function writeOld(ydoc: Y.Doc, obj: Equation) {
  ydoc.transact(() => {
    objectsOf(ydoc).set(obj.id, new Y.Map<unknown>([...objectEntries(obj), [Z_KEY, generateKeyBetween(null, null)]]));
  });
}

describe("an old system (an equation with a cases environment) on load", () => {
  it("becomes a system with the same id, place, size, name and style, a function for each row", () => {
    const old = oldSystem({ rotation: 15 });
    const loaded = validateObject(JSON.parse(JSON.stringify(old)), "old") as System;
    expect(loaded.type).toBe("system");
    expect(loaded).toMatchObject({
      id: "old",
      position: at,
      rotation: 15,
      fontSize: 30,
      label: "My system",
      style: old.style,
    });
    expect(loaded).not.toHaveProperty("latex");
    expect(loaded.rows).toEqual([
      { id: "1", latex: "y=2x+1" },
      { id: "2", latex: "x+y=7" },
    ]);
    // What the solver reads is what the equation held.
    expect(solveLatex(loaded)).toBe(CASES);
  });

  it("keeps its steps, hint count and graph link", () => {
    const solving = {
      variable: "system",
      steps: [{ id: "s1", latex: "\\begin{cases}y=2x+1\\\\x+2x+1=7\\end{cases}" }],
      hintsUsed: 2,
    };
    const loaded = validateObject({ ...oldSystem(), solving, graphLink: "g" }, "old") as System;
    expect(loaded.solving).toEqual(solving);
    expect(loaded.graphLink).toBe("g");
  });

  it("reads the same system written with an and, the empty boxes of an unfinished one, and the rows with & ", () => {
    const and = validateObject({ ...oldSystem(), latex: "y=2x+1\\land x+y=7" }, "old") as System;
    expect(and.rows.map((r) => r.latex)).toEqual(["y=2x+1", "x+y=7"]);
    const empty = validateObject({ ...oldSystem(), latex: joinRows(["", ""]) }, "old") as System;
    expect(empty.type).toBe("system");
    expect(empty.rows.map((r) => r.latex)).toEqual(["", ""]);
    const aligned = validateObject({ ...oldSystem(), latex: "\\begin{aligned}y&=2x+1\\\\x+y&=7\\end{aligned}" }, "old");
    expect(aligned.type).toBe("system");
  });

  it("leaves an ordinary equation, and one environment row, as an equation", () => {
    expect(validateObject({ ...oldSystem(), latex: "2x+3=7" }, "old").type).toBe("equation");
    expect(validateObject({ ...oldSystem(), latex: "\\begin{cases}y=1\\end{cases}" }, "old").type).toBe("equation");
  });

  it("converts twice to the same thing, so two devices never make two", () => {
    const first = validateObject(JSON.parse(JSON.stringify(oldSystem())), "old");
    const second = validateObject(JSON.parse(JSON.stringify(oldSystem())), "old");
    expect(second).toEqual(first);
    // And a converted system loads as itself.
    expect(validateObject(JSON.parse(JSON.stringify(first)), "old")).toEqual(first);
  });

  it("a stored board from before opens with its system converted and its graph still showing both lines", () => {
    const graph = createGraph({ id: "g", position: { x: 400, y: 0 }, functions: ["y=x"] });
    const stored = JSON.parse(
      JSON.stringify(documentOf([graph, { ...oldSystem(), graphLink: "g" } as Equation])),
    ) as WorkspaceDocument;
    const doc = validateDocument(stored);
    expect(doc.objects.old!.type).toBe("system");
    expect(effectiveLinks(doc).map((l) => [l.from.object, l.to.object])).toEqual([["old", "g"]]);
    const shown = linkedFunctions(doc, doc.objects.g as Graph);
    // The same function ids the old equation's rows had, so a label or color kept for one stays.
    expect(shown.map((f) => [f.id, f.latex])).toEqual([
      ["equation:old:1", "y=2x+1"],
      ["equation:old:2", "x+y=7"],
    ]);
  });

  it("a link to a graph that isn't there is dropped, as an equation's is", () => {
    const doc = validateDocument(
      JSON.parse(JSON.stringify(documentOf([{ ...oldSystem(), graphLink: "gone" } as Equation]))),
    );
    expect(doc.objects.old).not.toHaveProperty("graphLink");
  });

  it("is refused, as any equation is, when its steps are damaged", () => {
    expect(() => validateObject({ ...oldSystem(), solving: { variable: "x", steps: 3 } }, "old")).toThrow(
      DocumentFormatError,
    );
  });
});

describe("an old system in a store", () => {
  it("reads as a system, and its first change writes it whole as one", () => {
    const store = createWorkspaceStore();
    const { ydoc } = store.getState();
    writeOld(ydoc, oldSystem());
    const actions = createActions(store);
    expect(store.getState().doc.objects.old!.type).toBe("system");
    expect(fromYDoc(ydoc).objects.old!.type).toBe("system");
    // Still stored as it was until it changes.
    expect(
      objectsOf(ydoc).get("old") instanceof Y.Map && (objectsOf(ydoc).get("old") as Y.Map<unknown>).get("type"),
    ).toBe("equation");
    expect(actions.setSystemFunction("old", "2", "x+y=9")).toBe(true);
    const stored = objectsOf(ydoc).get("old") as Y.Map<unknown>;
    expect(stored.get("type")).toBe("system");
    expect(stored.has("latex")).toBe(false);
    expect(stored.get("rows")).toEqual([
      { id: "1", latex: "y=2x+1" },
      { id: "2", latex: "x+y=9" },
    ]);
    expect(stored.get(Z_KEY)).toBeTypeOf("string");
    expect(fromYDoc(ydoc).objects.old).toEqual(store.getState().doc.objects.old);
    // One undo step puts it back to what it was.
    actions.undo();
    expect((store.getState().doc.objects.old as System).rows[1]!.latex).toBe("x+y=7");
    expect(store.getState().doc.objects.old!.type).toBe("system");
  });

  it("can be unlinked from its graph the old way, and linked again, one undo step each", () => {
    const store = createWorkspaceStore(documentOf([createGraph({ id: "g", position: at, functions: [] })]));
    writeOld(store.getState().ydoc, { ...oldSystem(), graphLink: "g" } as Equation);
    const actions = createActions(store);
    const linked = () => effectiveLinks(store.getState().doc).length;
    expect(linked()).toBe(1);
    expect(actions.unlinkGraph("old")).toBe(true);
    expect(linked()).toBe(0);
    actions.undo();
    expect(linked()).toBe(1);
    // Deleting the graph lets the link go, and undoing brings it back.
    actions.remove(["g"]);
    expect(store.getState().doc.objects.old).not.toHaveProperty("graphLink");
    actions.undo();
    expect(linked()).toBe(1);
  });

  it("is solved as one: steps and hints land on the converted object", () => {
    const store = createWorkspaceStore();
    writeOld(store.getState().ydoc, oldSystem());
    const actions = createActions(store);
    expect(actions.countHint("old", "system")).toBe(true);
    expect(actions.addSolveStep("old", "\\begin{cases}y=2x+1\\\\x+2x+1=7\\end{cases}", "system")).toBe(true);
    const system = store.getState().doc.objects.old as System;
    expect(system.solving?.hintsUsed).toBe(1);
    expect(system.solving?.steps).toHaveLength(1);
    expect(fromYDoc(store.getState().ydoc).objects.old).toEqual(system);
  });

  it("an old system merged with an edit from another store converts once, not twice", () => {
    const net = new Network();
    const a = net.join(documentOf([createGraph({ id: "g", position: at, functions: [] })]));
    const b = net.join();
    net.hold();
    // Both stores hold the old board (as a saved update from before the change is loaded on each).
    writeOld(a.getState().ydoc, oldSystem());
    net.release();
    const actionsA = createActions(a);
    const actionsB = createActions(b);
    expect(b.getState().doc.objects.old!.type).toBe("system");
    net.hold();
    // One changes the first function, the other the second and moves it, at the same time.
    actionsA.setSystemFunction("old", "1", "y=3x");
    actionsB.setSystemFunction("old", "2", "x+y=9");
    actionsB.moveTo("old", { x: 5, y: 5 });
    net.release();
    for (const store of [a, b]) {
      const doc = store.getState().doc;
      expect(doc.order.filter((id) => id === "old")).toHaveLength(1);
      const system = doc.objects.old as System;
      expect(system.type).toBe("system");
      expect(system.rows).toHaveLength(2);
      expect(system.rows.map((r) => r.id)).toEqual(["1", "2"]);
      expect(system.position).toEqual({ x: 5, y: 5 });
      expect(JSON.parse(JSON.stringify(fromYDoc(store.getState().ydoc)))).toEqual(JSON.parse(JSON.stringify(doc)));
    }
    expect(JSON.stringify(a.getState().doc.objects.old)).toBe(JSON.stringify(b.getState().doc.objects.old));
  });

  it("two stores that both write the converted system at once end with one system of two functions", () => {
    const net = new Network();
    const a = net.join(documentOf([]));
    writeOld(a.getState().ydoc, oldSystem());
    const b = net.join();
    net.hold();
    createActions(a).setSystemFunction("old", "1", "y=3x");
    createActions(b).setSystemFunction("old", "1", "y=4x");
    createActions(b).setSystemFunction("old", "2", "x+y=1");
    net.release();
    const [da, db] = [a, b].map((s) => s.getState().doc.objects.old as System);
    expect(da).toEqual(db);
    expect(da!.rows.map((r) => r.id)).toEqual(["1", "2"]);
    expect(Object.keys(a.getState().doc.objects)).toEqual(["old"]);
  });
});
