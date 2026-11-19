import { describe, expect, it } from "vitest";
import { graphingCommand, spokenPair, type GraphingCommand } from "./graphingCommands";

const said = (text: string, numberLine = false) => {
  const resolved = graphingCommand([text], numberLine);
  return resolved?.kind === "command" ? resolved.command : resolved;
};

describe("voice commands in Interactive graphing", () => {
  it("reads two numbers said together", () => {
    expect(spokenPair("2, 3")).toEqual({ x: 2, y: 3 });
    expect(spokenPair("(negative 2, 3)")).toEqual({ x: -2, y: 3 });
    expect(spokenPair("negative 2 comma negative 3")).toEqual({ x: -2, y: -3 });
    expect(spokenPair("-1 4")).toEqual({ x: -1, y: 4 });
    expect(spokenPair("one half 2")).toEqual({ x: 0.5, y: 2 });
    expect(spokenPair("2")).toBeNull();
  });

  it.each<[string, GraphingCommand]>([
    ["add a closed point at 2, 3", { kind: "point", open: false, at: [2, 3] }],
    ["Open point at negative 1, 4.", { kind: "point", open: true, at: [-1, 4] }],
    ["plot the point (5, -2)", { kind: "point", open: false, at: [5, -2] }],
    [
      "add a dashed line through 0, 0 and 2, 2",
      { kind: "line", shape: "line", dashed: true, a: { x: 0, y: 0 }, b: { x: 2, y: 2 } },
    ],
    [
      "draw a segment from 1, 1 to 4, 3",
      { kind: "line", shape: "segment", dashed: false, a: { x: 1, y: 1 }, b: { x: 4, y: 3 } },
    ],
    ["shade above the line", { kind: "shadeSide", side: "above", line: null }],
    ["shade below line 2", { kind: "shadeSide", side: "below", line: 2 }],
    ["shade at 0, 5", { kind: "shadeAt", at: { x: 0, y: 5 } }],
    ["select tool", { kind: "tool", tool: "select" }],
    ["move and zoom", { kind: "tool", tool: "pan" }],
    ["undo", { kind: "undo" }],
    ["read the graph", { kind: "read" }],
    ["I'm done", { kind: "done" }],
  ])("“%s” on a coordinate plane", (text, command) => {
    expect(said(text)).toEqual(command);
  });

  it.each<[string, GraphingCommand]>([
    ["add a closed point at 3", { kind: "point", open: false, at: [3] }],
    ["add a segment from negative 2 to 5", { kind: "lineSegment", from: -2, to: 5 }],
    ["add a segment from 5 to 1", { kind: "lineSegment", from: 1, to: 5 }],
    ["add an open ray from 3 going left", { kind: "ray", at: 3, open: true, toward: "left" }],
    ["ray at negative 1", { kind: "ray", at: -1, open: false, toward: "right" }],
  ])("“%s” on a number line", (text, command) => {
    expect(said(text, true)).toEqual(command);
  });

  it("explains what it couldn't read, and leaves anything else alone", () => {
    expect(said("add a line through 2, 2 and 2, 2")).toMatchObject({ kind: "error", message: /two different points/ });
    expect(said("add a ray at 3")).toMatchObject({ kind: "error", message: /number line/ });
    expect(said("shade above the line", true)).toMatchObject({ kind: "error" });
    expect(said("add a point at banana")).toMatchObject({ kind: "error", message: /x and y/ });
    expect(said("the slope is two")).toBeNull();
  });

  it("tries the recognizer's other guesses", () => {
    expect(graphingCommand(["add a closed pint at 2 3", "add a closed point at 2 3"], false)).toMatchObject({
      kind: "command",
      command: { kind: "point", at: [2, 3] },
    });
  });
});
