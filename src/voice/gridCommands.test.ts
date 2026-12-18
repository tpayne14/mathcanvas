import { describe, expect, it } from "vitest";
import { gridVoiceFrom, nameAsLatex, parseGridVoice, parseWriteInBoxes } from "./gridCommands";

describe("grid math voice", () => {
  it("knows the moving and editing phrases", () => {
    expect(parseGridVoice("new line")).toEqual({ kind: "newLine" });
    expect(parseGridVoice("Next box.")).toEqual({ kind: "nextBox" });
    expect(parseGridVoice("go back")).toEqual({ kind: "goBack" });
    expect(parseGridVoice("delete this box")).toEqual({ kind: "deleteBox" });
  });

  it("moves a term to an end, a row or beside another term", () => {
    expect(parseGridVoice("move 3 to the end")).toEqual({ kind: "move", what: "3", to: { kind: "end" } });
    expect(parseGridVoice("move two x to the start of row two")).toEqual({
      kind: "move",
      what: "two x",
      to: { kind: "start", row: 2 },
    });
    expect(parseGridVoice("move 3 to row 2")).toEqual({ kind: "move", what: "3", to: { kind: "row", row: 2 } });
    expect(parseGridVoice("move 3 before 7")).toEqual({ kind: "move", what: "3", to: { kind: "before", name: "7" } });
    expect(parseGridVoice("put plus after seven")).toEqual({
      kind: "move",
      what: "plus",
      to: { kind: "after", name: "seven" },
    });
  });

  it("swaps two terms", () => {
    expect(parseGridVoice("swap 2x and 7")).toEqual({ kind: "swap", a: "2x", b: "7" });
    expect(parseGridVoice("swap two x with seven")).toEqual({ kind: "swap", a: "two x", b: "seven" });
  });

  it("has the words for picking up and placing", () => {
    expect(parseGridVoice("pick up")).toEqual({ kind: "pickUp" });
    expect(parseGridVoice("pick up the 3")).toEqual({ kind: "pickUp", what: "the 3" });
    expect(parseGridVoice("next spot")).toEqual({ kind: "nextSpot" });
    expect(parseGridVoice("previous spot")).toEqual({ kind: "previousSpot" });
    expect(parseGridVoice("place it")).toEqual({ kind: "place" });
    expect(parseGridVoice("cancel the move")).toEqual({ kind: "cancelMove" });
  });

  it("leaves everything else alone", () => {
    expect(parseGridVoice("add a rectangle")).toBeNull();
    expect(parseGridVoice("two x plus three")).toBeNull();
    expect(gridVoiceFrom(["whatever", "swap 2x and 7"])?.command.kind).toBe("swap");
  });

  it("reads a spoken name as math", () => {
    expect(nameAsLatex("two x")).toBe("2x");
    expect(nameAsLatex("seven")).toBe("7");
    expect(nameAsLatex("plus")).toBeUndefined();
  });

  it("finds what to write when it is said with the boxes named", () => {
    expect(parseWriteInBoxes("write two x plus three equals seven in the boxes")).toBe("two x plus three equals seven");
    expect(parseWriteInBoxes("grid math two x plus three")).toBe("two x plus three");
    expect(parseWriteInBoxes("put x squared in the grid")).toBe("x squared");
    expect(parseWriteInBoxes("grid math")).toBeNull();
    expect(parseWriteInBoxes("add a rectangle")).toBeNull();
  });

  it("doesn't take the convert phrases for writing", () => {
    for (const said of [
      "put in grid boxes",
      "put it in grid boxes",
      "put the equation in grid boxes",
      "write the equation in boxes",
    ])
      expect(parseWriteInBoxes(said)).toBeNull();
  });
});
