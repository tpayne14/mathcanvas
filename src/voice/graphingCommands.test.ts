import { describe, expect, it } from "vitest";
import type { Point, Viewport } from "../doc/types";
import { graphingCommand, spokenPair, type GraphingCommand } from "./graphingCommands";

const said = (text: string, numberLine = false, view?: Viewport) => {
  const resolved = graphingCommand([text], numberLine, view);
  return resolved?.kind === "command" ? resolved.command : resolved;
};

/** A whole line (or segment) through a and b, as a command, without any note. */
const line = (a: Point, b: Point, shape: "line" | "segment" = "line", dashed = false) => ({
  kind: "line" as const,
  shape,
  dashed,
  a,
  b,
});

describe("voice commands in Interactive graphing", () => {
  it("reads two numbers said together", () => {
    expect(spokenPair("2, 3")).toEqual({ x: 2, y: 3 });
    expect(spokenPair("(negative 2, 3)")).toEqual({ x: -2, y: 3 });
    expect(spokenPair("negative 2 comma negative 3")).toEqual({ x: -2, y: -3 });
    expect(spokenPair("-1 4")).toEqual({ x: -1, y: 4 });
    expect(spokenPair("one half 2")).toEqual({ x: 0.5, y: 2 });
    // "zero two" can come back as "02".
    expect(spokenPair("02")).toEqual({ x: 0, y: 2 });
    expect(spokenPair("2")).toBeNull();
  });

  it.each<[string, GraphingCommand]>([
    ["add a closed point at 2, 3", { kind: "point", open: false, at: [2, 3] }],
    ["Open point at negative 1, 4.", { kind: "point", open: true, at: [-1, 4] }],
    ["plot the point (5, -2)", { kind: "point", open: false, at: [5, -2] }],
    ["point 0 2", { kind: "point", open: false, at: [0, 2] }],
    [
      "add a dashed line through 0, 0 and 2, 2",
      { kind: "line", shape: "line", dashed: true, a: { x: 0, y: 0 }, b: { x: 2, y: 2 } },
    ],
    [
      "draw a segment from 1, 1 to 4, 3",
      { kind: "line", shape: "segment", dashed: false, a: { x: 1, y: 1 }, b: { x: 4, y: 3 } },
    ],
    ["shade above the line", { kind: "shadeSide", side: "above", line: null }],
    ["shade below line 2", { kind: "shadeSide", side: "below", line: 2 }],
    ["shade at 0, 5", { kind: "shadeAt", at: { x: 0, y: 5 } }],
    ["select tool", { kind: "tool", tool: "select" }],
    ["move and zoom", { kind: "tool", tool: "pan" }],
    ["undo", { kind: "undo" }],
    ["read the graph", { kind: "read" }],
    ["I'm done", { kind: "done" }],
  ])("“%s” on a coordinate plane", (text, command) => {
    expect(said(text)).toEqual(command);
  });

  it.each<[string, GraphingCommand]>([
    ["add a closed point at 3", { kind: "point", open: false, at: [3] }],
    ["add a segment from negative 2 to 5", { kind: "lineSegment", from: -2, to: 5 }],
    ["add a segment from 5 to 1", { kind: "lineSegment", from: 1, to: 5 }],
    ["add a line between 1 and 4", { kind: "lineSegment", from: 1, to: 4 }],
    ["add an open ray from 3 going left", { kind: "ray", at: 3, open: true, toward: "left" }],
    ["ray at negative 1", { kind: "ray", at: -1, open: false, toward: "right" }],
  ])("“%s” on a number line", (text, command) => {
    expect(said(text, true)).toEqual(command);
  });

  it("explains what it couldn't read, and leaves anything else alone", () => {
    expect(said("add a line through 2, 2 and 2, 2")).toMatchObject({ kind: "error", message: /two different points/ });
    expect(said("add a ray at 3")).toMatchObject({ kind: "error", message: /number line/ });
    expect(said("shade above the line", true)).toMatchObject({ kind: "error" });
    expect(said("add a point at banana")).toMatchObject({ kind: "error", message: /x and y/ });
    expect(said("the slope is two")).toBeNull();
  });

  it("tries the recognizer's other guesses", () => {
    expect(graphingCommand(["add a closed pint at 2 3", "add a closed point at 2 3"], false)).toMatchObject({
      kind: "command",
      command: { kind: "point", at: [2, 3] },
    });
  });
});

describe("lines said by two points", () => {
  const through = line({ x: 0, y: 2 }, { x: 2, y: 4 });
  const between = line({ x: 0, y: 2 }, { x: 2, y: 4 }, "segment");

  it.each([
    // However the recognizer writes the numbers.
    "add a line through 0 2 and 2 4",
    "add a line through (0, 2) and (2, 4)",
    "add a line through zero comma two and two comma four",
    "add a line through 0,2 and 2,4",
    "Add a line through 0, 2 and 2, 4.",
    "add a line through zero two and two four",
    "add a line through 02 and 2 4",
    // "at" is the same as "through".
    "add a line at (0, 2) and (2, 4)",
    "add a line at 0 2 and 2 4",
    "line through 0, 2 and 2, 4",
    "draw the line passing through 0, 2 and 2, 4",
    "add a line through the points 0, 2 and 2, 4",
    "add a line through point 0 2 and point 2 4",
    "add a line through the point (0, 2) and the point (2, 4)",
    "add a solid line through 0, 2 and 2, 4",
  ])("“%s” is a whole line", (text) => {
    expect(said(text)).toEqual(through);
  });

  it.each([
    "add a line between (0, 2) and (2, 4)",
    "add a line between 0 2 and 2 4",
    "add a line from (0, 2) to (2, 4)",
    "add a line from 0,2 to 2,4",
    "add a line connecting 0, 2 and 2, 4",
    "add a segment through 0, 2 and 2, 4",
    "add a segment between 0, 2 and 2, 4",
    "add a line segment from 0 2 to 2 4",
  ])("“%s” is a segment", (text) => {
    expect(said(text)).toEqual(between);
  });

  it("reads negatives, fractions and decimals, said or written", () => {
    expect(said("add a line through negative 3, 1 and minus 2, 4")).toEqual(line({ x: -3, y: 1 }, { x: -2, y: 4 }));
    expect(said("add a line through -3, -1 and 2, -4")).toEqual(line({ x: -3, y: -1 }, { x: 2, y: -4 }));
    expect(said("add a line through one half, 2 and 2.5, two point five")).toEqual(
      line({ x: 0.5, y: 2 }, { x: 2.5, y: 2.5 }),
    );
    expect(said("add a line through 1/2 2 and 3 4")).toEqual(line({ x: 0.5, y: 2 }, { x: 3, y: 4 }));
    expect(said("add a line through the origin and 2, 4")).toEqual(line({ x: 0, y: 0 }, { x: 2, y: 4 }));
  });

  it("keeps the look said", () => {
    expect(said("add a dashed line at 0, 2 and 2, 4")).toEqual(line({ x: 0, y: 2 }, { x: 2, y: 4 }, "line", true));
    expect(said("add a dotted segment between 0, 2 and 2, 4")).toEqual(
      line({ x: 0, y: 2 }, { x: 2, y: 4 }, "segment", true),
    );
  });

  it("places a vertical line through two points straight above each other", () => {
    expect(said("add a line through 3, 0 and 3, 5")).toEqual(line({ x: 3, y: 0 }, { x: 3, y: 5 }));
  });

  it("says when what was placed is off the view", () => {
    expect(said("add a segment from 20, 20 to 30, 30")).toMatchObject({ note: /off the part of the graph on screen/ });
    // Its points are off the view, but the line crosses it.
    expect(said("add a line through 20, 20 and 30, 25")).toEqual(line({ x: 20, y: 20 }, { x: 30, y: 25 }));
    // On a view that shows it, nothing more is said.
    expect(said("add a segment from 20, 20 to 30, 30", false, { xMin: 0, xMax: 40, yMin: 0, yMax: 40 })).toEqual(
      line({ x: 20, y: 20 }, { x: 30, y: 30 }, "segment"),
    );
  });

  it("turns away what isn't two different points, saying how", () => {
    expect(said("add a line through 2, 2 and 2, 2")).toMatchObject({
      kind: "error",
      message: "A line needs two different points, and both were (2, 2).",
    });
    expect(said("add a line between 1, 1 and 1, 1")).toMatchObject({ message: /segment needs two different points/ });
    expect(said("add a line through 0, 2")).toMatchObject({ kind: "error", message: /Say two points/ });
    expect(said("add a line through 0, 2 and 2")).toMatchObject({ kind: "error", message: /Say two points/ });
    expect(said("add a line at banana and 2, 4")).toMatchObject({ kind: "error", message: /Say two points/ });
    expect(said("add a line")).toMatchObject({ kind: "error", message: /Say where the line goes/ });
    expect(said("add a ray from 0, 2 through 2, 4")).toMatchObject({ kind: "error", message: /number line/ });
  });

  it("on a number line, asks for two numbers instead", () => {
    expect(said("add a line through 0 2 and 2 4", true)).toMatchObject({ kind: "error", message: /two different/ });
    expect(said("add a line with slope 2 and y-intercept 4", true)).toMatchObject({
      kind: "error",
      message: /On a number line, say two numbers/,
    });
  });
});

describe("lines said by their slope", () => {
  const twoXPlusFour = { ...line({ x: 0, y: 4 }, { x: 2, y: 8 }), note: "That's y equals 2 x plus 4." };

  it.each([
    "add a line with y-intercept of 4 and slope of 2",
    "add a line with slope of 2 and y-intercept of 4",
    "add a line with a y-intercept of 4 and a slope of 2",
    "add a line with a slope of 2 and a y intercept of 4",
    "Add a line with slope 2 and intercept 4.",
    "add a line with slope 2, y-intercept 4",
    "add a line slope 2 y-intercept 4",
    "add a line with gradient 2 and y-intercept 4",
    "add a line with m = 2 and b = 4",
    "add a line where m equals 2 and b equals 4",
    "add a line where m is 2 and b is 4",
    "add a line with y-intercept at 4 and slope 2",
    "add a line with y-intercept at (0, 4) and slope 2",
    "add a line that has a slope of 2 and crosses the y-axis at 4",
    "add a line with a slope of two and a y-intercept of four",
    // Words a recognizer can write for a number said on its own.
    "add a line with slope of to and y-intercept of for",
  ])("“%s” is y = 2x + 4, through (0, 4) and (2, 8)", (text) => {
    expect(said(text)).toEqual(twoXPlusFour);
  });

  it.each<[string, Point, Point, string]>([
    [
      "add a line with slope negative 3 and y-intercept 1",
      { x: 0, y: 1 },
      { x: 2, y: -5 },
      "y equals minus 3 x plus 1",
    ],
    [
      "add a line with slope minus 1 and y-intercept negative 2",
      { x: 0, y: -2 },
      { x: 2, y: -4 },
      "y equals minus x minus 2",
    ],
    // A fraction steps across its denominator, so both points are whole numbers.
    ["add a line with slope one half and y-intercept 1", { x: 0, y: 1 }, { x: 2, y: 2 }, "y equals half x plus 1"],
    ["add a line with slope 1/3 and y-intercept 1", { x: 0, y: 1 }, { x: 3, y: 2 }, "y equals one third x plus 1"],
    [
      "add a line with slope -2/3 and y-intercept 2",
      { x: 0, y: 2 },
      { x: 3, y: 0 },
      "y equals minus two third x plus 2",
    ],
    [
      "add a line with gradient negative one half and y-intercept minus 3",
      { x: 0, y: -3 },
      { x: 2, y: -4 },
      "y equals minus half x minus 3",
    ],
    ["add a line with slope 2.5 and y-intercept 0", { x: 0, y: 0 }, { x: 2, y: 5 }, "y equals 5 over 2 x"],
    [
      "add a line with slope two point five and y-intercept negative 1",
      { x: 0, y: -1 },
      { x: 2, y: 4 },
      "y equals 5 over 2 x minus 1",
    ],
    ["add a line with slope one and a half and y-intercept 0", { x: 0, y: 0 }, { x: 2, y: 3 }, "y equals 3 over 2 x"],
    ["add a line with slope 1 and y-intercept 2.5", { x: 0, y: 2.5 }, { x: 2, y: 4.5 }, "y equals x plus 5 over 2"],
    ["add a line with slope 0 and y-intercept 4", { x: 0, y: 4 }, { x: 2, y: 4 }, "y equals 4"],
  ])("“%s”", (text, a, b, equation) => {
    expect(said(text)).toEqual({ ...line(a, b), note: `That's ${equation}.` });
  });

  it("keeps both points on the view where it can", () => {
    // (2, 14) would be off the top: (−2, −6) is 2 the other way.
    expect(said("add a line with slope 5 and y-intercept 4")).toMatchObject({ a: { x: 0, y: 4 }, b: { x: -2, y: -6 } });
    // (2, 10) is on the edge: inside is easier to grab.
    expect(said("add a line with slope 3 and y-intercept 4")).toMatchObject({ a: { x: 0, y: 4 }, b: { x: -2, y: -2 } });
    // Its y-intercept is off the top, but the line comes onto the view.
    const steep = said("add a line with slope -1 and y-intercept 12");
    expect(steep).toMatchObject({ a: { x: 0, y: 12 }, b: { x: 3, y: 9 } });
    expect(steep).toMatchObject({ note: "That's y equals minus x plus 12." });
    // A view somewhere else: the second point is on it.
    expect(
      said("add a line with slope 1 and y-intercept 0", false, { xMin: 10, xMax: 30, yMin: 10, yMax: 30 }),
    ).toMatchObject({ b: { x: 11, y: 11 } });
  });

  it("says when the line misses the view", () => {
    expect(said("add a line with slope 2 and y-intercept 40")).toEqual({
      ...line({ x: 0, y: 40 }, { x: 2, y: 44 }),
      note: "That's y equals 2 x plus 40. It's off the part of the graph on screen: use Move and zoom to find it.",
    });
  });

  it("takes a point it goes through, or where it crosses the x-axis, instead of the y-intercept", () => {
    expect(said("add a line through (1, 3) with a slope of 2")).toEqual({
      ...line({ x: 1, y: 3 }, { x: 3, y: 7 }),
      note: "That's y equals 2 x plus 1.",
    });
    expect(said("add a line with slope 2 through the origin")).toMatchObject({ a: { x: 0, y: 0 }, b: { x: 2, y: 4 } });
    expect(said("add a line at 1, 3 with slope 2")).toMatchObject({ a: { x: 1, y: 3 }, b: { x: 3, y: 7 } });
    expect(said("add a line with slope 2 and x-intercept 3")).toMatchObject({ a: { x: 3, y: 0 }, b: { x: 5, y: 4 } });
    expect(said("add a line with x-intercept 3 and y-intercept 6")).toMatchObject({
      a: { x: 0, y: 6 },
      b: { x: 3, y: 0 },
      note: "That's y equals minus 2 x plus 6.",
    });
    expect(said("add a dashed line with slope 2 and y-intercept 4")).toMatchObject({ dashed: true });
  });

  it("places a line with an undefined slope straight up and down, given where it is", () => {
    const xIsThree = { ...line({ x: 3, y: 0 }, { x: 3, y: 2 }), note: "That's x equals 3." };
    expect(said("add a line with an undefined slope through 3, 0")).toEqual(xIsThree);
    expect(said("add a line with slope undefined and x-intercept 3")).toEqual(xIsThree);
    expect(said("add a line with no slope through 3, 5")).toMatchObject({ a: { x: 3, y: 5 }, b: { x: 3, y: 7 } });
  });

  it("turns away what doesn't make one line, saying how", () => {
    expect(said("add a line with undefined slope and y-intercept 4")).toMatchObject({
      kind: "error",
      message: /undefined slope goes straight up and down, so it has no y-intercept/,
    });
    expect(said("add a line with a slope of infinity and a y-intercept of 4")).toMatchObject({
      kind: "error",
      message: /undefined slope/,
    });
    expect(said("add a line with undefined slope through 3, 0 and 4, 1")).toMatchObject({
      kind: "error",
      message: /aren't straight above each other/,
    });
    expect(said("add a line with slope 2")).toMatchObject({
      kind: "error",
      message: "Say where it crosses the y-axis too, like “add a line with slope 2 and y-intercept 4”.",
    });
    expect(said("add a line with y-intercept 4")).toMatchObject({ kind: "error", message: /Say its slope too/ });
    expect(said("add a line with slope and y-intercept 4")).toMatchObject({ kind: "error", message: /slope's number/ });
    expect(said("add a line with slope banana and y-intercept 4")).toMatchObject({
      kind: "error",
      message: /Couldn't read “banana” as a slope/,
    });
    expect(said("add a line with slope 2 and y-intercept banana")).toMatchObject({
      kind: "error",
      message: /Couldn't read “banana” as the y-intercept/,
    });
    expect(said("add a line with slope 2 and y-intercept 4 through 1, 1")).toMatchObject({
      kind: "error",
      message: /don't make one line/,
    });
    expect(said("add a line with x-intercept 0 and y-intercept 0")).toMatchObject({
      kind: "error",
      message: /say its slope too/,
    });
    expect(said("add a segment with slope 2 and y-intercept 4")).toMatchObject({ kind: "error", message: /two ends/ });
  });
});

describe("lines said by their equation", () => {
  it.each<[string, Point, Point, string]>([
    ["add the line y = 2x + 4", { x: 0, y: 4 }, { x: 2, y: 8 }, "y equals 2 x plus 4"],
    ["add the line y equals 2 x plus 4", { x: 0, y: 4 }, { x: 2, y: 8 }, "y equals 2 x plus 4"],
    [
      "add a line y equals negative one half x minus 3",
      { x: 0, y: -3 },
      { x: 2, y: -4 },
      "y equals minus half x minus 3",
    ],
    ["graph the line 2x + 3y = 6", { x: 0, y: 2 }, { x: 3, y: 0 }, "y equals minus two third x plus 2"],
    ["add the line 2x + 4", { x: 0, y: 4 }, { x: 2, y: 8 }, "y equals 2 x plus 4"],
    ["add the line y = 3", { x: 0, y: 3 }, { x: 2, y: 3 }, "y equals 3"],
    ["add the line x = 3", { x: 3, y: 0 }, { x: 3, y: 2 }, "x equals 3"],
    ["add a vertical line at x equals 3", { x: 3, y: 0 }, { x: 3, y: 2 }, "x equals 3"],
    ["add a vertical line at 3", { x: 3, y: 0 }, { x: 3, y: 2 }, "x equals 3"],
    ["add a vertical line through 3, 5", { x: 3, y: 5 }, { x: 3, y: 7 }, "x equals 3"],
    ["add a horizontal line at y = -2", { x: 0, y: -2 }, { x: 2, y: -2 }, "y equals minus 2"],
    ["add a horizontal line through 1, 3", { x: 1, y: 3 }, { x: 3, y: 3 }, "y equals 3"],
    ["add a horizontal line with y-intercept 5", { x: 0, y: 5 }, { x: 2, y: 5 }, "y equals 5"],
  ])("“%s”", (text, a, b, equation) => {
    expect(said(text)).toEqual({ ...line(a, b), note: `That's ${equation}.` });
  });

  it("keeps the look said", () => {
    expect(said("add a dashed line y = x")).toMatchObject({ dashed: true, a: { x: 0, y: 0 }, b: { x: 2, y: 2 } });
  });

  it("turns away what isn't a straight line, saying how", () => {
    expect(said("add the line y equals x squared")).toMatchObject({ kind: "error", message: /isn't a straight line/ });
    expect(said("add the line y > 2x")).toMatchObject({ kind: "error", message: /inequality/ });
    expect(said("add a vertical line at y = 3")).toMatchObject({ kind: "error", message: /isn't a vertical line/ });
    expect(said("add a horizontal line with slope 2")).toMatchObject({ kind: "error", message: /slope is 0/ });
    expect(said("add a segment y = 2x")).toMatchObject({ kind: "error", message: /two ends/ });
  });
});
