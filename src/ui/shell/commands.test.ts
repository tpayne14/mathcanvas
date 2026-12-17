import { describe, expect, it } from "vitest";
import { allSuggestions, matchSuggestions, parseTypedMath, rowsFor, rowsForText } from "./commands";

const all = allSuggestions();
const labels = (rows: { label: string }[]) => rows.map((r) => r.label);

describe("matchSuggestions", () => {
  it("starts with a short list when nothing is typed", () => {
    expect(matchSuggestions("", all)).toHaveLength(8);
  });

  it("finds a row by the start of a word in it, best first", () => {
    expect(labels(matchSuggestions("gra", all)).slice(0, 2)).toEqual(["Graph tool", "Add a graph"]);
    expect(labels(matchSuggestions("undo", all))[0]).toBe("Undo");
  });

  it("needs every typed word", () => {
    expect(labels(matchSuggestions("zoom fit", all))).toEqual(["Fit everything in view"]);
    expect(matchSuggestions("zzzz", all)).toEqual([]);
  });

  it("finds a tool by its own name or a word it's also called", () => {
    expect(labels(matchSuggestions("circle", all))).toContain("Oval tool");
    expect(labels(matchSuggestions("highlighter", all))[0]).toBe("Highlighter tool");
  });

  it("has a row for every tool and each of voice's add and view commands", () => {
    for (const tool of ["Select", "Move", "Rectangle", "Diamond", "Oval", "Arrow", "Line", "Pen", "Highlighter"]) {
      expect(labels(all)).toContain(`${tool} tool`);
    }
    for (const row of ["Add an equation", "Add a graph", "Add text", "Add a table", "Add geometry", "Zoom in"]) {
      expect(labels(all)).toContain(row);
    }
  });
});

describe("typed math", () => {
  it("reads equations and expressions, with typed minus signs", () => {
    expect(parseTypedMath("2x+5=13")).toBe("2x+5=13");
    expect(parseTypedMath("y = 3x − 2")).toBe("y = 3x - 2");
    // Cases typed as words
    expect(parseTypedMath("y = x for x < 0 and 2 for x >= 0")).toBe("y=\\begin{cases}x&x<0\\\\2&x\\ge 0\\end{cases}");
    expect(parseTypedMath("y = -x if x < 0 and 3 otherwise")).toBe(
      "y=\\begin{cases}-x&x<0\\\\3&\\text{otherwise}\\end{cases}",
    );
    // Comparisons joined by and or or
    expect(parseTypedMath("y > 7 and y < 9")).toBe("y > 7 \\land y < 9");
    expect(parseTypedMath("x < -1 or x > 3")).toBe("x < -1 \\lor x > 3");
    expect(parseTypedMath("x^2")).toBe("x^2");
  });

  it("leaves words alone", () => {
    expect(parseTypedMath("add text")).toBeNull();
    expect(parseTypedMath("solve")).toBeNull();
    expect(parseTypedMath("x")).toBeNull();
    expect(parseTypedMath("")).toBeNull();
  });

  it("offers to add an equation and to go through it step by step", () => {
    const rows = rowsForText("2x+5=13");
    expect(labels(rows)).toEqual(["Add the equation 2x+5=13", "Step by step on 2x+5=13"]);
    expect(rows[1]!.run).toEqual({ type: "typedMath", latex: "2x+5=13", solve: true });
  });

  it("offers step by step on an expression with no equals sign too (it is simplified)", () => {
    expect(labels(rowsForText("x^2+1"))).toEqual(["Add the equation x^2+1", "Step by step on x^2+1"]);
  });

  it("makes “graph …” a plot command, which adds a graph or adds to the selected one", () => {
    const [row] = rowsForText("graph y = 3x − 2");
    expect(row!.label).toBe("Graph y = 3x − 2");
    expect(row!.run).toMatchObject({ type: "board", command: { kind: "plot", latex: "y = 3x - 2" } });
  });
});

describe("rowsFor", () => {
  it("puts the text's own rows first, then matching suggestions, without the same command twice", () => {
    const rows = rowsFor("undo", all);
    expect(rows[0]!.label).toBe("Run “undo”");
    expect(labels(rows)).not.toContain("Undo");
  });

  it("offers a spoken command as typed: the same parser", () => {
    const [row] = rowsFor("zoom in", all);
    expect(row!.run).toMatchObject({ type: "board", command: { kind: "zoom", how: "in" } });
  });

  it("reads a tool by name and a button to press, as spoken", () => {
    expect(rowsFor("use the pen", all)[0]!.run).toMatchObject({
      type: "board",
      command: { kind: "tool", tool: "freehand" },
    });
    expect(rowsFor("press delete", all)[0]!.run).toMatchObject({
      type: "board",
      command: { kind: "press", name: "delete" },
    });
  });

  it("suggests pressing the bar's buttons", () => {
    expect(labels(matchSuggestions("press", all))).toEqual(
      expect.arrayContaining(["Press Move and resize", "Press More"]),
    );
    const row = matchSuggestions("press more", all)[0]!;
    expect(row.run).toMatchObject({ type: "board", command: { kind: "press", name: "More" } });
  });

  it("is empty when nothing matches", () => {
    expect(rowsFor("qwertyuiop", all)).toEqual([]);
  });
});

describe("choosing a suggestion from the command box (Step M8)", () => {
  it("finds a row for each of the five by its number or its word", () => {
    for (const [n, word] of [
      [1, "one"],
      [2, "two"],
      [3, "three"],
      [4, "four"],
      [5, "five"],
    ] as const) {
      const rows = matchSuggestions(`choose suggestion ${word}`, allSuggestions());
      expect(rows[0]?.run).toEqual({ type: "suggestion", n });
      expect(matchSuggestions(`suggestion ${n}`, allSuggestions()).some((r) => r.run.type === "suggestion")).toBe(true);
    }
  });
});
