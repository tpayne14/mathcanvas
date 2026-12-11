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
