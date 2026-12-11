import { describe, expect, it } from "vitest";
import { createWorkspace } from "../doc/workspace";
import { findObjects, runBoardCommand, type BoardContext } from "./boardCommands";
import { boardCommand } from "./commands";

function board() {
  const { store, actions } = createWorkspace();
  const at = { x: 0, y: 0 };
  const g1 = actions.addGraph({ position: at, functions: ["y=2x+1"] });
  const eq = actions.addEquation({ latex: "x^2+3x=10", position: at });
  const g2 = actions.addGraph({ position: at, functions: ["y=x^2"] });
  const text = actions.addText({ text: "The slope is 2", position: at });
  const rect = actions.addShape({ kind: "rectangle", position: at });
  const line = actions.addGraph({ position: at, functions: ["x>3"] });
  return {
    doc: () => store.getState().doc,
    ids: { g1: g1.id, eq: eq.id, g2: g2.id, text: text.id, rect: rect.id, line: line.id },
  };
}

describe("finding what a student named", () => {
  const { doc, ids } = board();
  it.each([
    ["graph 1", "g1"],
    ["Graph one", "g1"],
    ["graph to", "g2"],
    ["the second graph", "g2"],
    ["the last graph", "g2"],
    ["graph number 2", "g2"],
    ["the equation", "eq"],
    ["equation 1", "eq"],
    ["x squared plus 3x equals 10", "eq"],
    ["y equals x squared", "g2"],
    ["the slope is 2", "text"],
    ["the slope", "text"],
    ["the text box", "text"],
    ["rectangle 1", "rect"],
    ["the box", "rect"],
    ["number line 1", "line"],
    ["the number line", "line"],
  ] as const)("“%s”", (spoken, key) => {
    expect(findObjects(doc(), spoken)).toEqual({ ids: [ids[key]] });
  });

  it.each([
    ["the graph", "There are 2 graphs. Say which one, like “the first graph” or “the last graph”."],
    ["the third graph", "There are only 2 graphs."],
    ["the circle", "There's no oval on the board."],
    ["the elephant", "Couldn't find “the elephant” on the board."],
  ])("“%s” says why it can't", (spoken, error) => {
    expect(findObjects(doc(), spoken)).toEqual({ error });
  });
});

describe("algebra tiles by voice and the command box", () => {
  const setup = () => {
    const workspace = createWorkspace();
    const ctx = { workspace, canvas: null } as unknown as BoardContext;
    const say = (text: string) => {
      const parsed = boardCommand([text]);
      if (parsed?.kind !== "command") throw new Error(`not a command: ${text}`);
      return runBoardCommand(parsed.command, ctx);
    };
    const sets = () => {
      const doc = workspace.store.getState().doc;
      return doc.order.map((id) => doc.objects[id]!).filter((o) => o.type === "tiles");
    };
    return { workspace, say, sets };
  };

  it("makes a set with the tiles in it when there is none, as one undo step", () => {
    const { workspace, say, sets } = setup();
    const result = say("add two x tiles");
    expect(result).toMatchObject({ ok: true });
    expect(sets()).toHaveLength(1);
    expect(sets()[0]).toMatchObject({ counts: { x: 2 }, label: "Algebra tiles 1" });
    expect(workspace.store.getState().selection).toEqual([sets()[0]!.id]);
    workspace.actions.undo();
    expect(sets()).toHaveLength(0);
  });

  it("adds to and takes from the selected set, and says what it adds up to", () => {
    const { say, sets } = setup();
    say("add an x squared tile");
    const result = say("add three negative ones");
    expect(result).toMatchObject({ ok: true, message: expect.stringContaining("Together: x squared minus 3") });
    expect(sets()[0]).toMatchObject({ counts: { xx: 1, negOne: 3 } });
    say("remove a negative one tile");
    expect(sets()[0]).toMatchObject({ counts: { xx: 1, negOne: 2 } });
    expect(say("remove five x tiles")).toEqual({ ok: false, message: "There are no x tiles to take away." });
  });

  it("removes zero pairs, and says when there are none", () => {
    const { say, sets } = setup();
    say("add two x tiles");
    say("add two negative x tiles");
    say("add one tile");
    expect(say("remove zero pairs")).toMatchObject({ ok: true });
    expect(sets()[0]).toMatchObject({ counts: { x: 0, negX: 0, one: 1 } });
    expect(say("remove zero pairs")).toMatchObject({ ok: true, message: "There are no zero pairs to remove" });
  });

  it("asks which set when there are two and none is selected, and finds one by name", () => {
    const { workspace, say, sets } = setup();
    say("add tiles");
    say("add tiles");
    workspace.actions.select([]);
    expect(say("add an x tile")).toMatchObject({ ok: false });
    expect(say("select algebra tiles 2")).toMatchObject({ ok: true });
    expect(say("add an x tile")).toMatchObject({ ok: true });
    expect(sets().map((s) => (s.type === "tiles" ? s.counts.x : -1))).toEqual([0, 1]);
  });
});

describe("the equation mat by voice and the command box", () => {
  const setup = () => {
    const workspace = createWorkspace();
    const ctx = { workspace, canvas: null } as unknown as BoardContext;
    const say = (text: string) => {
      const parsed = boardCommand([text]);
      if (parsed?.kind !== "command") throw new Error(`not a command: ${text}`);
      return runBoardCommand(parsed.command, ctx);
    };
    const state = () => workspace.store.getState();
    const mats = () =>
      state()
        .doc.order.map((id) => state().doc.objects[id]!)
        .filter((o) => o.type === "tiles");
    const equations = () =>
      state()
        .doc.order.map((id) => state().doc.objects[id]!)
        .filter((o) => o.type === "equation");
    return { workspace, say, mats, equations, state };
  };

  it("makes a mat from the equation, then solves 2x + 3 = 7 by checked moves, one undo step each", () => {
    const { workspace, say, mats } = setup();
    const eq = workspace.actions.addEquation({ latex: "2x+3=7", position: { x: 0, y: 0 } });
    workspace.actions.select([eq.id]);
    expect(say("make a mat from the equation")).toMatchObject({ ok: true });
    expect(mats()).toHaveLength(1);
    expect(mats()[0]).toMatchObject({ counts: { x: 2, one: 3 }, right: { one: 7 }, equation: eq.id });
    expect(say("remove three one tiles from both sides")).toMatchObject({ ok: true });
    expect(mats()[0]).toMatchObject({ counts: { x: 2, one: 0 }, right: { one: 4 } });
    expect(say("split into 2 equal groups")).toMatchObject({ ok: true });
    expect(mats()[0]).toMatchObject({ counts: { x: 1 }, right: { one: 2 } });
    // The equation follows the mat on request, and the mat is linked to it.
    expect(say("write the mat as an equation")).toMatchObject({ ok: true });
    expect(workspace.store.getState().doc.objects[eq.id]).toMatchObject({ latex: "x=2" });
    workspace.actions.undo();
    expect(workspace.store.getState().doc.objects[eq.id]).toMatchObject({ latex: "2x+3=7" });
    workspace.actions.undo();
    expect(mats()[0]).toMatchObject({ counts: { x: 2 }, right: { one: 4 } });
  });

  it("refuses what the solver would not keep, and says why", () => {
    const { workspace, say, mats } = setup();
    const eq = workspace.actions.addEquation({ latex: "2x+3=7", position: { x: 0, y: 0 } });
    workspace.actions.select([eq.id]);
    say("make a mat from the equation");
    expect(say("remove an x tile from both sides")).toMatchObject({ ok: false });
    expect(say("add two x tiles")).toMatchObject({ ok: false, message: expect.stringContaining("which side") });
    workspace.actions.update(mats()[0]!.id, { right: { one: 8, negOne: 0, x: 0, negX: 0, xx: 0, negXx: 0 } });
    expect(say("split into 2 equal groups")).toMatchObject({ ok: false });
    expect(mats()[0]).toMatchObject({ counts: { x: 2, one: 3 }, right: { one: 8 } });
  });

  it("sets an empty mat up one side at a time, and writes it as a new equation", () => {
    const { say, mats, equations } = setup();
    expect(say("make an equation mat")).toMatchObject({ ok: true });
    expect(mats()[0]).toMatchObject({ right: { one: 0 } });
    say("add two x tiles to the left side");
    say("add four one tiles to the right side");
    expect(say("write the mat as an equation")).toMatchObject({ ok: true });
    expect(equations()).toHaveLength(1);
    expect(equations()[0]).toMatchObject({ latex: "2x=4" });
    expect(mats()[0]).toMatchObject({ equation: equations()[0]!.id });
    // A second time it changes that equation instead of adding another.
    say("split into 2 equal groups");
    say("write the mat as an equation");
    expect(equations()).toHaveLength(1);
    expect(equations()[0]).toMatchObject({ latex: "x=2" });
  });

  it("refreshes a mat from its equation, and says why an equation can't be tiled", () => {
    const { workspace, say, mats } = setup();
    const eq = workspace.actions.addEquation({ latex: "2x+3=7", position: { x: 0, y: 0 } });
    workspace.actions.select([eq.id]);
    say("make a mat from the equation");
    say("remove three one tiles from both sides");
    workspace.actions.select([mats()[0]!.id]);
    expect(say("update the mat from the equation")).toMatchObject({ ok: true });
    expect(mats()[0]).toMatchObject({ counts: { x: 2, one: 3 }, right: { one: 7 } });
    workspace.actions.setLatex(eq.id, "x/2=1");
    expect(say("update the mat from the equation")).toMatchObject({ ok: false });
  });
});
