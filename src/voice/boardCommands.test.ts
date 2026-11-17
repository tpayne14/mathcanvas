import { describe, expect, it } from "vitest";
import { createWorkspace } from "../doc/workspace";
import { findObjects } from "./boardCommands";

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
