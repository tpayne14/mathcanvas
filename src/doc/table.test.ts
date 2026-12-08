import { describe, expect, it } from "vitest";
import { describeTable } from "./describe";
import { createTable } from "./factories";
import {
  cellName,
  sameCells,
  sizeFor,
  tableShape,
  withColumnCleared,
  withRowCleared,
  withTableCleared,
  withCell,
  withColumnAdded,
  withColumnRemoved,
  withRowAdded,
  withRowRemoved,
  withShape,
} from "./table";
import { TABLE_MAX_COLUMNS, TABLE_MAX_ROWS } from "./types";
import { validateObject } from "./validate";

/** Tables of values (the owner's request, 30 November 2026). */

describe("tables of values", () => {
  const table = createTable({ id: "t", position: { x: 0, y: 0 } });

  it("start as two columns headed x and y, with four rows to fill in", () => {
    expect(tableShape(table.cells)).toEqual({ rows: 5, columns: 2 });
    expect(table.cells[0]).toEqual(["x", "y"]);
    expect(table.size).toEqual({ width: 160, height: 180 });
  });

  it("add and take away rows and columns, within the limits, keeping each cell's size", () => {
    const filled = withCell(withCell(table.cells, 1, 0, "-2"), 1, 1, "4");
    expect(withRowAdded(filled, 1)[1]).toEqual(["", ""]);
    expect(withRowRemoved(filled, 1)[1]).toEqual(["", ""]);
    expect(withColumnAdded(filled, 1)[1]).toEqual(["-2", "", "4"]);
    expect(withColumnRemoved(filled, 0)[1]).toEqual(["4"]);
    expect(withRowRemoved([["a"]], 0)).toEqual([["a"]]);
    expect(tableShape(withShape(filled, 999, 999))).toEqual({ rows: TABLE_MAX_ROWS, columns: TABLE_MAX_COLUMNS });
    expect(withShape(filled, 2, 3)).toEqual([
      ["x", "y", ""],
      ["-2", "4", ""],
    ]);
    expect(sizeFor(table, withShape(filled, 2, 3))).toEqual({ width: 240, height: 72 });
    expect(sameCells(filled, withCell(filled, 1, 0, "-2"))).toBe(true);
  });

  it("insert and take away in the middle, at any index, and stop at the limits", () => {
    const grid = [
      ["x", "y"],
      ["1", "2"],
      ["3", "4"],
    ];
    expect(withRowAdded(grid, 2)).toEqual([
      ["x", "y"],
      ["1", "2"],
      ["", ""],
      ["3", "4"],
    ]);
    expect(withRowAdded(grid, 3)[3]).toEqual(["", ""]);
    expect(withRowRemoved(grid, 1)).toEqual([
      ["x", "y"],
      ["3", "4"],
    ]);
    expect(withColumnAdded(grid, 1)).toEqual([
      ["x", "", "y"],
      ["1", "", "2"],
      ["3", "", "4"],
    ]);
    expect(withColumnRemoved(grid, 1)).toEqual([["x"], ["1"], ["3"]]);
    const full = withShape(grid, TABLE_MAX_ROWS, TABLE_MAX_COLUMNS);
    expect(withRowAdded(full, 1)).toHaveLength(TABLE_MAX_ROWS);
    expect(withColumnAdded(full, 1)[0]).toHaveLength(TABLE_MAX_COLUMNS);
    expect(withColumnRemoved([["a"], ["b"]], 0)).toEqual([["a"], ["b"]]);
  });

  it("empty a row, a column or the whole table without changing its shape", () => {
    const grid = [
      ["x", "y"],
      ["1", "2"],
    ];
    expect(withRowCleared(grid, 1)).toEqual([
      ["x", "y"],
      ["", ""],
    ]);
    expect(withColumnCleared(grid, 0)).toEqual([
      ["", "y"],
      ["", "2"],
    ]);
    expect(withTableCleared(grid)).toEqual([
      ["", ""],
      ["", ""],
    ]);
    expect(grid[1]).toEqual(["1", "2"]);
  });

  it("are read row by row, and name each cell by its column's heading", () => {
    const cells = withCell(withCell(table.cells, 1, 0, "-2"), 1, 1, "4");
    expect(describeTable({ ...table, cells })).toBe("Table, 2 columns by 5 rows; headings x, y; row 1: -2, 4");
    expect(describeTable(table)).toMatch(/nothing filled in yet$/);
    expect(cellName(cells, 1, 1)).toBe("y, row 1");
    expect(cellName(cells, 0, 0)).toBe("Heading of column 1");
  });

  it("are checked when a board file is read: rows made even, limits kept", () => {
    const read = validateObject({ ...table, cells: [["x", "y"], ["1"], ["2", "4", "extra"]] }, "t");
    expect(read).toMatchObject({
      cells: [
        ["x", "y"],
        ["1", ""],
        ["2", "4"],
      ],
    });
    expect(() => validateObject({ ...table, cells: [] }, "t")).toThrow(/rows/);
    expect(() => validateObject({ ...table, cells: [["x", 3]] }, "t")).toThrow();
  });
});
