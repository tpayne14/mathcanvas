import { describe, expect, it } from "vitest";
import { isCloseRequest, isHintRequest, isWholeStep, solvingCommand } from "./solvingCommands";

const said = (...alternatives: string[]) => {
  const result = solvingCommand(alternatives);
  return result?.kind === "command" ? result.command : result;
};

describe("voice commands while solving step by step", () => {
  it.each([
    ["hint", { kind: "hint" }],
    ["Give me a hint, please.", { kind: "hint" }],
    ["I'm stuck", { kind: "hint" }],
    ["show me the next step", { kind: "hint" }],
    ["check it", { kind: "check" }],
    ["is that right?", { kind: "check" }],
    ["take it back", { kind: "takeBack" }],
    ["undo", { kind: "undo" }],
    ["redo", { kind: "redo" }],
    ["read the steps", { kind: "read" }],
    ["stop", { kind: "stop" }],
    ["done", { kind: "done" }],
    ["2x equals 4", { kind: "step", latex: "2x=4" }],
    ["x is greater than negative 3", { kind: "step", latex: "x>-3" }],
    ["factor", { kind: "move", move: "factor" }],
    ["Factor it.", { kind: "move", move: "factor" }],
    ["complete the square", { kind: "move", move: "completeSquare" }],
    ["use the quadratic formula", { kind: "move", move: "formula" }],
    ["square root both sides", { kind: "move", move: "squareRoot" }],
    ["substitute", { kind: "substitute" }],
    ["eliminate", { kind: "eliminate" }],
    ["use elimination", { kind: "eliminate" }],
    ["add the equations", { kind: "combine", how: "add" }],
    ["Add them.", { kind: "combine", how: "add" }],
    ["subtract the equations", { kind: "combine", how: "subtract" }],
    ["multiply the first equation by 2", { kind: "scale", row: 0, factor: 2 }],
    ["multiply the second equation by 3", { kind: "scale", row: 1, factor: 3 }],
    ["multiply the second equation by negative two", { kind: "scale", row: 1, factor: -2 }],
    ["multiply the top equation by minus 3", { kind: "scale", row: 0, factor: -3 }],
    ["multiply equation two by a half", { kind: "scale", row: 1, factor: 0.5 }],
    ["multiply the first equation by 1/2", { kind: "scale", row: 0, factor: 0.5 }],
    ["Substitute it in.", { kind: "substitute" }],
    ["x plus 2 equals 0 or x plus 3 equals 0", { kind: "step", latex: "x+2=0\\lor x+3=0" }],
  ])("%s", (words, command) => {
    expect(said(words)).toEqual(command);
  });

  it("turns away what isn't a step or a command, saying what to say", () => {
    expect(said("2x plus 4")).toMatchObject({ kind: "error", message: expect.stringContaining("“hint”") });
    expect(said("banana")).toMatchObject({ kind: "error" });
  });

  it("uses another guess when the first isn't one", () => {
    expect(said("hymn", "hint")).toEqual({ kind: "hint" });
  });

  it("knows a hint asked for in the step box, and a whole step", () => {
    expect(isHintRequest(["give me a hint"])).toBe("give me a hint");
    expect(isHintRequest(["x plus 4"])).toBeNull();
    expect(isWholeStep("2x=4")).toBe(true);
    expect(isWholeStep("x\\le 3")).toBe(true);
    expect(isWholeStep("2x+4")).toBe(false);
    expect(isWholeStep("\\left(x\\right)")).toBe(false);
  });
});

describe("leaving solving from the step box", () => {
  it("is asked for by “stop solving” and its kin, and not by “done” (which checks the line) or math", () => {
    expect(isCloseRequest(["Stop solving."])).toBe("Stop solving.");
    expect(isCloseRequest(["exit solving"])).toBe("exit solving");
    expect(isCloseRequest(["done"])).toBeNull();
    expect(isCloseRequest(["x plus 4"])).toBeNull();
  });
});
