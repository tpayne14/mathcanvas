import { describe, expect, it } from "vitest";
import { createActions } from "./actions";
import { describeTable } from "./describe";
import { createWorkspaceStore } from "./store";
import { createTable } from "./factories";
import {
  cellName,
  layoutForDrag,
  sameCells,
  shownCells,
  sizeFor,
  storedCells,
  storedSpot,
  swapped,
  tableFromDrag,
  tableShape,
  transpose,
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
import { TABLE_MAX_COLUMNS, TABLE_MAX_ROWS, type Table } from "./types";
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

describe("tables with their variables across (item 57)", () => {
  const base = createTable({ id: "t", position: { x: 100, y: 50 } });
  // x and y with three values each.
  const cells = [
    ["x", "y"],
    ["1", "2"],
    ["2", "4"],
    ["3", "6"],
  ];
  const across = { ...base, cells, layout: "across" as const, size: { width: 240, height: 72 } };

  it("turns the stored cells round to show them, and back", () => {
    expect(transpose(cells)).toEqual([
      ["x", "1", "2", "3"],
      ["y", "2", "4", "6"],
    ]);
    expect(shownCells({ ...base, cells })).toBe(cells);
    expect(shownCells(across)).toEqual(transpose(cells));
    expect(storedCells(across, shownCells(across))).toEqual(cells);
    expect(storedSpot(across, 1, 3)).toEqual({ row: 3, column: 1 });
    expect(storedSpot(base, 1, 3)).toEqual({ row: 1, column: 3 });
  });

  it("is made across by dragging a box wider than 1.5 to 1, and the usual way otherwise", () => {
    expect(layoutForDrag(300, 100)).toBe("across");
    expect(layoutForDrag(150, 100)).toBeUndefined();
    expect(layoutForDrag(100, 300)).toBeUndefined();
    const wide = tableFromDrag({ x: 400, y: 300 }, { x: 100, y: 200 }, 5, 2);
    expect(wide).toEqual({ layout: "across", position: { x: 100, y: 200 }, size: { width: 300, height: 100 } });
    const tall = tableFromDrag({ x: 0, y: 0 }, { x: 100, y: 300 }, 5, 2);
    expect(tall).toEqual({ layout: undefined, position: { x: 0, y: 0 }, size: { width: 100, height: 300 } });
    // Never smaller than the cells can hold: 5 shown columns at least 40 wide.
    expect(tableFromDrag({ x: 0, y: 0 }, { x: 100, y: 40 }, 5, 2).size.width).toBe(200);
  });

  it("sizes new cells as shown, so a row added to an across table widens it", () => {
    const more = withRowAdded(cells, 4);
    expect(sizeFor(across, more)).toEqual({ width: 300, height: 72 });
  });

  it("swaps round its middle, keeping each cell's size, and back again", () => {
    const there = swapped(base);
    expect(there.layout).toBe("across");
    // 160 x 180 made of 2 x 5 cells (80 x 36): shown across, 5 columns by 2 rows.
    expect(there.size).toEqual({ width: 400, height: 72 });
    expect(there.position).toEqual({ x: base.position.x + (160 - 400) / 2, y: base.position.y + (180 - 72) / 2 });
    const back = swapped({ ...base, ...there, layout: "across" as const });
    expect(back.layout).toBeNull();
    expect(back.size).toEqual(base.size);
    expect(back.position).toEqual(base.position);
  });

  it("is read aloud with its variables as rows, and named by variable and value", () => {
    expect(describeTable(across)).toBe("Table, 2 rows across; x: 1, 2, 3; y: 2, 4, 6");
    expect(cellName(cells, 2, 1, true)).toBe("y, value 2");
    expect(cellName(cells, 0, 0, true)).toBe("Heading of row 1");
  });

  it("is kept when a board file is read, and only as 'across'", () => {
    expect(validateObject(across, "t")).toMatchObject({ layout: "across" });
    expect(validateObject({ ...across, layout: "down" }, "t")).not.toHaveProperty("layout");
  });

  it("is swapped as one undo step that changes only the layout and box, so every value stays with its variable", () => {
    const store = createWorkspaceStore();
    const actions = createActions(store);
    actions.addObjects([{ ...base, cells }], "Add");
    const before = store.getState().doc.objects.t as Table;
    expect(actions.swapTable("t")).toBe(true);
    const swappedTable = store.getState().doc.objects.t as Table;
    expect(swappedTable.layout).toBe("across");
    expect(swappedTable.cells).toEqual(cells);
    expect(actions.swapTable("t")).toBe(true);
    expect((store.getState().doc.objects.t as Table).layout).toBeUndefined();
    expect(store.getState().doc.objects.t).toEqual({ ...before, size: before.size, position: before.position });
    store.getState().undo();
    expect((store.getState().doc.objects.t as Table).layout).toBe("across");
    store.getState().undo();
    expect(store.getState().doc.objects.t).toEqual(before);
    expect(actions.swapTable("missing")).toBe(false);
  });
});
