import { describe, expect, it } from "vitest";
import { copiedMath } from "./pasteMath";
import { clipboardText } from "../../doc/clipboard";
import { createEquation, createGraph, createGraphFunction, createShape } from "../../doc/factories";

const copied = (...elements: unknown[]) => JSON.stringify({ type: "excalidraw/clipboard", elements, files: {} });
const equation = (latex: string) => ({
  type: "embeddable",
  link: "mathcanvas://object",
  customData: { mathcanvas: { type: "equation", latex, fontSize: 28 } },
});
const graph = (...latexes: string[]) => ({
  type: "embeddable",
  link: "mathcanvas://object",
  customData: { mathcanvas: { type: "graph", functions: latexes.map((latex, i) => ({ id: `f${i}`, latex })) } },
});

describe("copiedMath", () => {
  it("finds the math in equations and graphs copied from the board, in order", () => {
    expect(copiedMath(copied(equation("y=2x+1")))).toEqual(["y=2x+1"]);
    expect(copiedMath(copied(equation("y=x^2"), graph("y=\\sin x", "", "x=3")))).toEqual(["y=x^2", "y=\\sin x", "x=3"]);
  });

  it("leaves out shapes, drawings, deleted objects and empty math", () => {
    const rectangle = { type: "rectangle", customData: undefined };
    expect(copiedMath(copied(rectangle, { ...equation("y=1"), isDeleted: true }, equation("  ")))).toEqual([]);
  });

  it("has nothing for text that wasn't copied from the board", () => {
    expect(copiedMath("y=2x+1")).toEqual([]);
    expect(copiedMath('{"type":"excalidraw/clipboard",')).toEqual([]);
    expect(copiedMath(JSON.stringify({ type: "something else", elements: [equation("y=1")] }))).toEqual([]);
  });

  it("finds the math in what MathCanvas's own board copied, in order", () => {
    const text = clipboardText([
      createEquation({ id: "e", latex: "y=2x+1", position: { x: 0, y: 0 } }),
      createShape({ id: "s", kind: "rectangle", position: { x: 0, y: 0 } }),
      { ...createGraph({ id: "g", position: { x: 0, y: 0 } }), functions: [createGraphFunction("y=x^2", 0)] },
    ]);
    expect(copiedMath(text)).toEqual(["y=2x+1", "y=x^2"]);
  });
});
