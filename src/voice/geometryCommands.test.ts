import { describe, expect, it } from "vitest";
import { geometryCommand } from "./geometryCommands";

const heard = (...alternatives: string[]) => {
  const result = geometryCommand(alternatives);
  return result?.kind === "command" ? result.command : result;
};

describe("voice commands in Geometry mode", () => {
  it.each([
    ["done", { kind: "done" }],
    ["Close geometry mode.", { kind: "done" }],
    ["undo", { kind: "undo" }],
    ["redo that", { kind: "redo" }],
    ["read the shapes", { kind: "read" }],
    ["stop", { kind: "stop" }],
    ["select tool", { kind: "tool", tool: "select" }],
    ["move and zoom", { kind: "tool", tool: "pan" }],
    ["draw a polygon", { kind: "tool", tool: "polygon" }],
    ["add a triangle", { kind: "shape", shape: "triangle" }],
    ["Add a triangle, please", { kind: "shape", shape: "triangle" }],
    ["triangle", { kind: "shape", shape: "triangle" }],
    ["put a quadrilateral", { kind: "shape", shape: "quadrilateral" }],
    ["add a four-sided shape", { kind: "shape", shape: "quadrilateral" }],
    ["add another pentagon", { kind: "shape", shape: "pentagon" }],
    ["make a hexagon", { kind: "shape", shape: "hexagon" }],
  ])("“%s”", (said, command) => {
    expect(heard(said)).toEqual(command);
  });

  it("turns away a shape that isn't there yet, saying which ones are", () => {
    const result = geometryCommand(["add a square"]);
    expect(result).toMatchObject({ kind: "error", heard: "add a square" });
    expect(result?.kind === "error" && result.message).toMatch(/add a triangle/);
  });

  it("isn't a command for anything else", () => {
    expect(geometryCommand(["the quick brown fox"])).toBeNull();
  });

  it("uses the recognizer's next guess when the first isn't a command", () => {
    expect(heard("add a try angle", "add a triangle")).toEqual({ kind: "shape", shape: "triangle" });
  });
});
