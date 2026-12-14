import { describe, expect, it } from "vitest";
import { portKey } from "../../doc/connections";
import { createEquation, createGraph, createTable } from "../../doc/factories";
import type { Graph, Port } from "../../doc/types";
import { documentOf } from "../../test/documents";
import { allPoints, linkBetween, offeredFrom, pointsOf, refusalBetween } from "./connectionPoints";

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
