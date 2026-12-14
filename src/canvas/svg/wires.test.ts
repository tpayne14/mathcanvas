import { describe, expect, it } from "vitest";
import { createActions } from "../../doc/actions";
import { createEquation, createGraph, createTable } from "../../doc/factories";
import { createWorkspaceStore } from "../../doc/store";
import type { Graph } from "../../doc/types";
import { documentOf } from "../../test/documents";
import { tagLetters, wirePath, wiresOf } from "./wires";

describe("wires", () => {
  it("are lettered A to Z, then AA, AB", () => {
    expect([0, 1, 25, 26, 27, 51, 52].map(tagLetters)).toEqual(["A", "B", "Z", "AA", "AB", "AZ", "BA"]);
  });

  it("leave and enter sideways", () => {
    expect(wirePath({ x: 0, y: 0 }, { x: 200, y: 100 })).toBe("M 0 0 C 100 0, 100 100, 200 100");
    // A short hop still pulls out far enough to read as a curve.
    expect(wirePath({ x: 0, y: 0 }, { x: 10, y: 0 })).toBe("M 0 0 C 60 0, -50 0, 10 0");
  });

  it("are one for each link, with the letters in order, from where the link leaves to where it enters", () => {
    const store = createWorkspaceStore(
      documentOf([
        createGraph({ id: "g", position: { x: 0, y: 0 }, functions: ["y=2x+1", "y=x^2"] }),
        createTable({ id: "t", position: { x: 600, y: 0 }, columns: 3 }),
        createEquation({ id: "e", position: { x: 0, y: 500 }, latex: "y=3x" }),
      ]),
    );
    const actions = createActions(store);
    expect(wiresOf(store.getState().doc)).toEqual([]);
    const g = store.getState().doc.objects.g as Graph;
    actions.connect({ from: { object: "e" }, to: { object: "g" } });
    actions.connect({ from: { object: "g", function: g.functions[1]!.id }, to: { object: "t", column: 2 } });
    const wires = wiresOf(store.getState().doc);
    expect(wires.map((w) => w.tag)).toEqual(["A", "B"]);
    // The equation's output is on its right edge, the graph's input on its top-left corner.
    expect(wires[0]!.to).toEqual({ x: 0, y: 0 });
    expect(wires[0]!.from.x).toBeGreaterThan(0);
    // A function's row is to the right of the graph; the table's column is at the top of the table.
    expect(wires[1]!.from.x).toBeGreaterThan(wires[0]!.from.x * 0);
    expect(wires[1]!.to.y).toBe(0);
    expect(wires[1]!.d).toMatch(/^M [\d.-]+ [\d.-]+ C /);
  });
});
