import { describe, expect, it } from "vitest";
import { portKey } from "../../doc/connections";
import { createEquation, createGraph, createSystem, createTable } from "../../doc/factories";
import type { Graph, Port, WorkspaceDocument } from "../../doc/types";
import { documentOf } from "../../test/documents";
import {
  allPoints,
  labelsOf,
  linkBetween,
  offeredFrom,
  PORT_GAP_PX,
  PORT_RADIUS_PX,
  pointsOf,
  refusalBetween,
  setLabelExtent,
  setLabelZoom,
} from "./connectionPoints";

const at = { x: 0, y: 0 };
const board = () =>
  documentOf([
    createGraph({ id: "g", position: at, functions: ["y=2x+1", "y=x^2"] }),
    createTable({ id: "t", position: { x: 600, y: 0 }, columns: 3 }),
    createEquation({ id: "e", position: { x: 0, y: 500 }, latex: "y=3x" }),
  ]);
const doc = board();
const fn = (n: number): Port => ({ object: "g", function: (doc.objects.g as Graph).functions[n]!.id });
const keys = (ports: Port[]) => ports.map(portKey).sort();

describe("attachment points", () => {
  it("an equation has one, a graph one and a row for each function when listed, a table one per column after the first", () => {
    expect(pointsOf(doc, "e", false).map((p) => p.name)).toEqual(["Output of y equals 3 x"]);
    expect(pointsOf(doc, "g", false).map((p) => p.name)).toEqual(["Graph, input"]);
    expect(pointsOf(doc, "g", true)).toHaveLength(3);
    expect(pointsOf(doc, "g", true)[2]!.name).toMatch(/^Graph, function 2, output: /);
    expect(pointsOf(doc, "t", false)).toHaveLength(2);
    expect(pointsOf(doc, "t", false).map((p) => p.port.column)).toEqual([1, 2]);
  });

  it("a table with its variables across has its points at the left edge, level with each variable", () => {
    const across = documentOf([
      createGraph({ id: "g", position: at, functions: ["y=x"] }),
      { ...createTable({ id: "t", position: { x: 600, y: 100 }, columns: 3 }), layout: "across" as const },
    ]);
    const points = pointsOf(across, "t", false);
    expect(points.map((p) => p.port.column)).toEqual([1, 2]);
    // Three variables as rows of a 120-high box: rows 40 apart, the points on the left edge (x = 600).
    const t = across.objects.t as import("../../doc/types").Table;
    const row = t.size.height / 3;
    expect(points.map((p) => p.at.x)).toEqual([600, 600]);
    expect(points.map((p) => p.at.y)).toEqual([100 + 1.5 * row, 100 + 2.5 * row]);
  });

  it("the rows sit beside the graph, one under another", () => {
    const rows = pointsOf(doc, "g", true).slice(1);
    expect(rows[0]!.at.x).toBeGreaterThan(pointsOf(doc, "g", false)[0]!.at.x);
    expect(rows[1]!.at.y).toBeGreaterThan(rows[0]!.at.y);
  });

  it("a number line has none", () => {
    const line = documentOf([createGraph({ id: "n", position: at, display: "numberLine" })]);
    expect(allPoints(line, () => true)).toEqual([]);
  });

  it("from an equation, only the graph is offered", () => {
    expect(keys(offeredFrom(doc, { object: "e" }))).toEqual(["g"]);
  });

  it("from a function, every table column is offered; from a column, the graph and every function", () => {
    expect(keys(offeredFrom(doc, fn(1)))).toEqual(["t#1", "t#2"]);
    expect(keys(offeredFrom(doc, { object: "t", column: 2 }))).toEqual(keys([{ object: "g" }, fn(0), fn(1)]));
  });

  it("joins a column and a graph either way round, and a function and a column", () => {
    const column: Port = { object: "t", column: 1 };
    expect(linkBetween(doc, column, { object: "g" })?.from).toEqual(column);
    expect(linkBetween(doc, { object: "g" }, column)?.from).toEqual(column);
    expect(linkBetween(doc, column, fn(0))?.to).toEqual(column);
    expect(linkBetween(doc, { object: "e" }, column)).toBeNull();
  });

  it("says why two ends can't be joined", () => {
    expect(refusalBetween(doc, { object: "e" }, { object: "t", column: 1 })).toMatch(/table column/i);
    expect(refusalBetween(doc, { object: "e" }, { object: "g" })).toBe("");
  });
});

describe("function labels (P2)", () => {
  it("default to the column on the right, in the order of the functions", () => {
    const labels = labelsOf(doc, "g");
    expect(labels.map((l) => l.side)).toEqual(["right", "right"]);
    expect(labels.map((l) => l.latex)).toEqual(["y=2x+1", "y=x^2"]);
    expect(labels.every((l) => l.port)).toBe(true);
  });

  it("follow a stored place, and an attachment point moves with its label", () => {
    const g = doc.objects.g as Graph;
    const moved = {
      ...doc,
      objects: { ...doc.objects, g: { ...g, labelPlaces: { [g.functions[0]!.id]: { side: "top", t: 0.5 } } } },
    };
    const first = labelsOf(moved as typeof doc, "g")[0]!;
    expect(first.side).toBe("top");
    const point = pointsOf(moved as typeof doc, "g", true).find((p) => portKey(p.port) === portKey(first.port!))!;
    expect(point.at).toEqual(first.portAt);
    expect(point.at.y).toBeLessThan(0);
  });

  it("T18: a label sits against the graph and its connection point is on the outer side, past the box", () => {
    setLabelZoom(1);
    const g = doc.objects.g as Graph;
    const box = {
      minX: g.position.x,
      maxX: g.position.x + g.size.width,
      minY: g.position.y,
      maxY: g.position.y + g.size.height,
    };
    const right = labelsOf(doc, "g")[0]!;
    // Against the graph: its box starts a few units from the edge, never a point's width away.
    expect(right.at.x - box.maxX).toBeLessThanOrEqual(10);
    expect(right.portAt.x).toBeGreaterThan(right.at.x);
    expect(right.portAt.y).toBe(right.at.y);
    // A measured label puts the point just past its real width, at any zoom.
    setLabelExtent("g", g.functions[0]!.id, 100, 44);
    expect(labelsOf(doc, "g")[0]!.portAt.x - right.at.x).toBe(100 + PORT_GAP_PX + PORT_RADIUS_PX);
    setLabelZoom(2);
    expect(labelsOf(doc, "g")[0]!.portAt.x - right.at.x).toBe((100 + PORT_GAP_PX + PORT_RADIUS_PX) / 2);
    setLabelZoom(1);
    // On the top and left the point is past the box on that side, not between box and graph.
    const place = (side: "top" | "left") =>
      ({
        ...doc,
        objects: { ...doc.objects, g: { ...g, labelPlaces: { [g.functions[0]!.id]: { side, t: 0.5 } } } },
      }) as typeof doc;
    const top = labelsOf(place("top"), "g")[0]!;
    expect(top.portAt.y).toBeLessThan(top.at.y);
    expect(top.at.y).toBeLessThan(box.minY);
    const left = labelsOf(place("left"), "g")[0]!;
    expect(left.portAt.x).toBeLessThan(left.at.x);
    expect(left.at.x).toBeLessThan(box.minX);
  });

  it("T5: every point says which way is out of its object, so its hit area can sit outside it", () => {
    expect(pointsOf(doc, "e", false)[0]!.out).toEqual({ x: 1, y: 0 });
    expect(pointsOf(doc, "g", false)[0]!.out.x).toBeLessThan(0);
    expect(
      pointsOf(doc, "g", true)
        .slice(1)
        .every((p) => p.out.x > 0),
    ).toBe(true);
  });

  it("include the functions of a linked system, labelled and moved the same way but with no output point", () => {
    const withSystem = documentOf([
      createGraph({ id: "g", position: at, functions: ["y=x"] }),
      createSystem({ id: "s", position: { x: 0, y: 500 }, functions: ["y=2x+1", "x+y=7"] }),
    ]);
    const linked: WorkspaceDocument = { ...withSystem, links: { l1: { from: { object: "s" }, to: { object: "g" } } } };
    const labels = labelsOf(linked, "g");
    expect(labels).toHaveLength(3);
    const system = labels.filter((l) => !l.port);
    expect(system.map((l) => l.latex)).toEqual(["y=2x+1", "x+y=7"]);
    const g = linked.objects.g as Graph;
    const placed = {
      ...linked,
      objects: { ...linked.objects, g: { ...g, labelPlaces: { [system[0]!.fn]: { side: "bottom", t: 0.3 } } } },
    };
    expect(labelsOf(placed as WorkspaceDocument, "g").find((l) => l.fn === system[0]!.fn)!.side).toBe("bottom");
    // Only the graph's own function has an output point.
    expect(pointsOf(placed as WorkspaceDocument, "g", true).filter((p) => p.port.function !== undefined)).toHaveLength(
      1,
    );
  });
});
