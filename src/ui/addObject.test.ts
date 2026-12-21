import { describe, expect, it } from "vitest";
import {
  ADD_GROUPS,
  ADD_ITEMS,
  addItemsFor,
  addPositionFor,
  addedMessage,
  defaultAddSize,
  matchAddItems,
} from "./addObject";
import { DEFAULT_BOX_SIZE, DEFAULT_GEOMETRY_SIZE, DEFAULT_GRAPH_SIZE } from "../doc/factories";

const first = (query: string, teacher = false) => matchAddItems(addItemsFor(teacher), query)[0]?.label;

describe("the Add menu's rows", () => {
  it("has every kind the dialog had, in the three student groups", () => {
    const student = addItemsFor(false);
    expect(student.map((i) => i.label)).toEqual([
      "Equation",
      "System of equations",
      "Graph",
      "Number line",
      "Table",
      "Algebra tiles",
      "Grid math",
      "Calculator",
      "Geometry",
      "Text",
      "Sticky note",
      "Rectangle",
      "Oval",
      "Diamond",
      "Line",
      "Arrow",
      "Picture",
      "Frame",
      "Glossary card",
    ]);
    expect(new Set(student.map((i) => i.group))).toEqual(new Set(ADD_GROUPS.slice(0, 3)));
  });

  it("gives a teacher the templates and the worksheet too, and a student neither", () => {
    expect(addItemsFor(false).some((i) => i.kind === "template" || i.kind === "worksheet")).toBe(false);
    const teacher = addItemsFor(true).filter((i) => i.group === "For teachers");
    expect(teacher.some((i) => i.kind === "template")).toBe(true);
    expect(teacher.some((i) => i.kind === "worksheet")).toBe(true);
    expect(new Set(ADD_ITEMS.map((i) => i.id)).size).toBe(ADD_ITEMS.length);
  });
});

describe("searching the Add menu", () => {
  it("gives every row, in order, when nothing is typed", () => {
    expect(matchAddItems(addItemsFor(false), "  ")).toHaveLength(19);
  });

  it("finds by name, best fit first", () => {
    expect(first("line")).toBe("Line");
    expect(first("number")).toBe("Number line");
    expect(first("rect")).toBe("Rectangle");
    expect(first("note")).toBe("Sticky note");
  });

  it("finds by other words", () => {
    expect(first("formula")).toBe("Equation");
    expect(first("function")).toBe("Graph");
    expect(first("image")).toBe("Picture");
    expect(first("tiles")).toBe("Algebra tiles");
    expect(first("x-box")).toBe("Algebra tiles");
    expect(matchAddItems(addItemsFor(false), "shape").map((i) => i.label)).toEqual([
      "Rectangle",
      "Oval",
      "Diamond",
      "Line",
      "Arrow",
      "Geometry",
    ]);
  });

  it("needs every word of a longer search to fit", () => {
    expect(first("grid math")).toBe("Grid math");
    expect(matchAddItems(addItemsFor(false), "banana")).toEqual([]);
  });

  it("leaves templates out of a student's search and finds them for a teacher", () => {
    expect(matchAddItems(addItemsFor(false), "template")).toEqual([]);
    expect(first("frayer", true)).toBe("Template: Frayer model");
  });
});

describe("where and how big", () => {
  it("staggers new objects from the middle of the view, five steps then back", () => {
    expect(addPositionFor({ x: 200, y: 150 }, 0)).toEqual({ x: 120, y: 100 });
    expect(addPositionFor({ x: 200, y: 150 }, 2)).toEqual({ x: 168, y: 148 });
    expect(addPositionFor({ x: 200, y: 150 }, 5)).toEqual({ x: 120, y: 100 });
  });

  it("sizes graphs, geometry, lines and boxes", () => {
    expect(defaultAddSize("graph")).toEqual(DEFAULT_GRAPH_SIZE);
    expect(defaultAddSize("geometry")).toEqual(DEFAULT_GEOMETRY_SIZE);
    expect(defaultAddSize("rectangle")).toEqual(DEFAULT_BOX_SIZE);
    expect(defaultAddSize("arrow").height).toBe(0);
  });

  it("says what was added", () => {
    const row = (kind: string) => ADD_ITEMS.find((i) => i.kind === kind)!;
    expect(addedMessage(row("note"))).toBe("Added a sticky note");
    expect(addedMessage(row("ellipse"))).toBe("Added an oval");
  });
});
