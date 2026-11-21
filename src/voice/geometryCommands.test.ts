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
    ["make side AB 5", { kind: "sideLength", side: "AB", value: 5 }],
    ["Make side a b 5.", { kind: "sideLength", side: "AB", value: 5 }],
    ["set side BC to two point five", { kind: "sideLength", side: "BC", value: 2.5 }],
    ["make AB equal to 3/2", { kind: "sideLength", side: "AB", value: 1.5 }],
    ["make side CA five long", { kind: "sideLength", side: "CA", value: 5 }],
    ["set angle B to 90 degrees", { kind: "angle", corner: "B", value: 90 }],
    ["make angle a 45", { kind: "angle", corner: "A", value: 45 }],
    ["set the angle at C to sixty degrees", { kind: "angle", corner: "C", value: 60 }],
    ["show side lengths", { kind: "marks", what: "lengths", on: true }],
    ["hide the angles", { kind: "marks", what: "angles", on: false }],
    ["show the angles", { kind: "marks", what: "angles", on: true }],
    ["whole number sides on", { kind: "wholeSides", on: true }],
    ["turn off whole number sides", { kind: "wholeSides", on: false }],
  ])("“%s”", (said, command) => {
    expect(heard(said)).toEqual(command);
  });

  it("turns away a shape that isn't there yet, saying which ones are", () => {
    const result = geometryCommand(["add a square"]);
    expect(result).toMatchObject({ kind: "error", heard: "add a square" });
    expect(result?.kind === "error" && result.message).toMatch(/add a triangle/);
  });

  it("turns away a side or angle without a usable number, saying what to say", () => {
    expect(geometryCommand(["make side AB zero"])).toMatchObject({ kind: "error", message: /make side AB 5/ });
    expect(geometryCommand(["set angle B to 400"])).toMatchObject({ kind: "error", message: /90 degrees/ });
  });

  it("isn't a command for anything else", () => {
    expect(geometryCommand(["the quick brown fox"])).toBeNull();
  });

  it("uses the recognizer's next guess when the first isn't a command", () => {
    expect(heard("add a try angle", "add a triangle")).toEqual({ kind: "shape", shape: "triangle" });
  });
});
