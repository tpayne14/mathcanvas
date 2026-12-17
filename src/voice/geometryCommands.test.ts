import { describe, expect, it } from "vitest";
import { geometryCommand } from "./geometryCommands";

const heard = (...alternatives: string[]) => {
  const result = geometryCommand(alternatives);
  return result?.kind === "command" ? result.command : result;
};

describe("voice commands in Geometry mode", () => {
  it.each([
    ["done", { kind: "done" }],
    ["Close geometry mode.", { kind: "done" }],
    ["undo", { kind: "undo" }],
    ["redo that", { kind: "redo" }],
    ["read the shapes", { kind: "read" }],
    ["stop", { kind: "stop" }],
    ["select tool", { kind: "tool", tool: "select" }],
    ["move and zoom", { kind: "tool", tool: "pan" }],
    ["draw a polygon", { kind: "tool", tool: "polygon" }],
    ["add a triangle", { kind: "shape", shape: "triangle" }],
    ["Add a triangle, please", { kind: "shape", shape: "triangle" }],
    ["triangle", { kind: "shape", shape: "triangle" }],
    ["put a quadrilateral", { kind: "shape", shape: "quadrilateral" }],
    ["add a four-sided shape", { kind: "shape", shape: "quadrilateral" }],
    ["add another pentagon", { kind: "shape", shape: "pentagon" }],
    ["make a hexagon", { kind: "shape", shape: "hexagon" }],
    ["make side AB 5", { kind: "sideLength", side: "AB", value: 5 }],
    ["Make side a b 5.", { kind: "sideLength", side: "AB", value: 5 }],
    ["set side BC to two point five", { kind: "sideLength", side: "BC", value: 2.5 }],
    ["make AB equal to 3/2", { kind: "sideLength", side: "AB", value: 1.5 }],
    ["make side CA five long", { kind: "sideLength", side: "CA", value: 5 }],
    ["set angle B to 90 degrees", { kind: "angle", corner: "B", value: 90 }],
    ["make angle a 45", { kind: "angle", corner: "A", value: 45 }],
    ["set the angle at C to sixty degrees", { kind: "angle", corner: "C", value: 60 }],
    ["show side lengths", { kind: "marks", what: "lengths", on: true }],
    ["hide the angles", { kind: "marks", what: "angles", on: false }],
    ["show the angles", { kind: "marks", what: "angles", on: true }],
    ["whole number sides on", { kind: "wholeSides", on: true }],
    ["turn off whole number sides", { kind: "wholeSides", on: false }],
    ["add a 3 4 5 triangle", { kind: "preset", id: "right-3-4-5", values: {} }],
    ["add a 3-4-5 triangle", { kind: "preset", id: "right-3-4-5", values: {} }],
    ["add a five twelve thirteen triangle", { kind: "preset", id: "right-5-12-13", values: {} }],
    ["add a 9 12 15 triangle", { kind: "preset", id: "right", values: { legA: 12, legB: 9 } }],
    ["add a right triangle with legs 3 and 4", { kind: "preset", id: "right", values: { legA: 3, legB: 4 } }],
    [
      "add a right triangle with leg 5 and hypotenuse 13",
      { kind: "preset", id: "right", values: { legA: 5, hyp: 13 } },
    ],
    ["add a right triangle", { kind: "preset", id: "right", values: {} }],
    ["add a square with side 5", { kind: "preset", id: "square", values: { side: 5 } }],
    ["add a square", { kind: "preset", id: "square", values: {} }],
    ["add a rectangle 4 by 6", { kind: "preset", id: "rectangle", values: { width: 4, height: 6 } }],
    ["add a four by six rectangle", { kind: "preset", id: "rectangle", values: { width: 4, height: 6 } }],
    ["add a regular hexagon with side 3", { kind: "preset", id: "regular-6", values: { side: 3 } }],
    ["add a regular pentagon", { kind: "preset", id: "regular-5", values: {} }],
    ["add an octagon", { kind: "preset", id: "regular-8", values: {} }],
    ["add an equilateral triangle with sides of 4", { kind: "preset", id: "equilateral", values: { side: 4 } }],
    ["add an isosceles trapezoid", { kind: "preset", id: "isosceles-trapezoid", values: {} }],
    ["add a kite", { kind: "preset", id: "kite", values: {} }],
    ["add a rhombus", { kind: "preset", id: "rhombus", values: {} }],
    ["reset the angles", { kind: "reset", what: "angles" }],
    ["Reset the sides.", { kind: "reset", what: "sides" }],
    ["make it red", { kind: "color", name: "red" }],
    ["color it dark green", { kind: "color", name: "dark green" }],
    ["change the color to blue", { kind: "color", name: "blue" }],
    ["make it regular", { kind: "reset", what: "both" }],
    ["snap to whole sides", { kind: "wholeSnap" }],
    ["free this shape", { kind: "free" }],
    ["scale by 2", { kind: "scale", factor: 2 }],
    ["scale it by one half", { kind: "scale", factor: 0.5 }],
    ["make it twice as big", { kind: "scale", factor: 2 }],
    ["more shapes", { kind: "more" }],
    ["find the midpoint of AB", { kind: "construct", what: "midpoint", points: ["A", "B"] }],
    ["the midpoint of a b", { kind: "construct", what: "midpoint", points: ["A", "B"] }],
    ["draw the perpendicular bisector of BC", { kind: "construct", what: "perpendicularBisector", points: ["B", "C"] }],
    ["bisect angle B", { kind: "construct", what: "angleBisector", points: ["B"] }],
    ["bisect angle ABC", { kind: "construct", what: "angleBisector", points: ["B"] }],
    ["draw the angle bisector of angle C", { kind: "construct", what: "angleBisector", points: ["C"] }],
    ["draw a line through C parallel to AB", { kind: "through", what: "parallel", through: "C", line: ["A", "B"] }],
    ["perpendicular to side AB through C", { kind: "through", what: "perpendicular", through: "C", line: ["A", "B"] }],
    ["measure AC", { kind: "measure", points: ["A", "C"] }],
    ["what is the distance from A to C", { kind: "measure", points: ["A", "C"] }],
    ["measure angle ABC", { kind: "measure", points: ["A", "B", "C"] }],
    ["measure", { kind: "tool", tool: "measure" }],
    ["rotate 90 degrees", { kind: "rotate", degrees: 90 }],
    ["turn it 45 degrees clockwise", { kind: "rotate", degrees: -45 }],
    ["rotate a quarter turn", { kind: "rotate", degrees: 90 }],
    ["reflect over the x axis", { kind: "reflect", across: "x-axis" }],
    ["flip it upside down", { kind: "reflect", across: "horizontal" }],
    ["reflect across AB", { kind: "reflect", across: { side: ["A", "B"] } }],
    ["translate by 3, 2", { kind: "translate", dx: 3, dy: 2 }],
    ["translate by negative one half and 4", { kind: "translate", dx: -0.5, dy: 4 }],
    ["slide it 3 right and 2 down", { kind: "translate", dx: 3, dy: -2 }],
    ["show coordinates", { kind: "coordinates", on: true }],
    ["use centimeters", { kind: "units", unit: "cm" }],
    ["no units", { kind: "units", unit: null }],
    ["add a circle", { kind: "circle" }],
    ["add a circle with radius 3", { kind: "circle", radius: 3 }],
    ["draw a circle of radius two point five", { kind: "circle", radius: 2.5 }],
    ["make the radius 4", { kind: "radius", value: 4 }],
    ["show the centroid", { kind: "extra", extra: "centroid", on: true }],
    ["find the circumcenter", { kind: "extra", extra: "circumcenter", on: true }],
    ["draw the medians", { kind: "extra", extra: "medians", on: true }],
    ["draw squares on the sides", { kind: "extra", extra: "squares", on: true }],
    ["hide the altitudes", { kind: "extra", extra: "altitudes", on: false }],
    ["dilate by 2", { kind: "dilate", factor: 2 }],
    ["dilate it by one half from point A", { kind: "dilate", factor: 0.5, from: "A" }],
    ["are they similar", { kind: "compare" }],
    ["compare them", { kind: "compare" }],
    ["mark angle B with 2 arcs", { kind: "handMark", which: "angle", name: "B", count: 2 }],
    ["put two arcs on angle C", { kind: "handMark", which: "angle", name: "C", count: 2 }],
    ["give angle A one arc", { kind: "handMark", which: "angle", name: "A", count: 1 }],
    ["take the arcs off angle B", { kind: "handMark", which: "angle", name: "B", count: 0 }],
    ["no arcs on angle B", { kind: "handMark", which: "angle", name: "B", count: 0 }],
    ["automatic arcs on angle B", { kind: "handMark", which: "angle", name: "B", count: null }],
    ["put 1 tick on side AB", { kind: "handMark", which: "side", name: "AB", count: 1 }],
    ["put a tick mark on AB", { kind: "handMark", which: "side", name: "AB", count: 1 }],
    ["give side CD three tick marks", { kind: "handMark", which: "side", name: "CD", count: 3 }],
    ["mark side a b with to ticks", { kind: "handMark", which: "side", name: "AB", count: 2 }],
    ["remove the ticks from BC", { kind: "handMark", which: "side", name: "BC", count: 0 }],
    ["show the two angles", { kind: "halves", on: true }],
    ["hide the half angles", { kind: "halves", on: false }],
    ["snap to the grid", { kind: "snapping", which: "grid", on: true }],
    ["turn off grid snapping", { kind: "snapping", which: "grid", on: false }],
    ["integer angles on", { kind: "snapping", which: "angles", on: true }],
    ["turn off integer sides", { kind: "snapping", which: "sides", on: false }],
    ["snap to whole sides", { kind: "wholeSnap" }],
    ["bigger text", { kind: "textSize", size: "bigger" }],
    ["make the text smaller", { kind: "textSize", size: "smaller" }],
    ["text size large", { kind: "textSize", size: 24 }],
    ["make the text largest", { kind: "textSize", size: 32 }],
  ])("“%s”", (said, command) => {
    expect(heard(said)).toEqual(command);
  });

  it("turns away a shape that isn't there yet, saying which ones are", () => {
    const result = geometryCommand(["add a star"]);
    expect(result).toMatchObject({ kind: "error", heard: "add a star" });
    expect(result?.kind === "error" && result.message).toMatch(/more shapes/);
  });

  it("turns away sizes it can't make out, or a triple that isn't right", () => {
    expect(geometryCommand(["add a rectangle four by banana"])).toMatchObject({ kind: "error", message: /4 by 6/ });
    expect(geometryCommand(["add a 3 4 6 triangle"])).toMatchObject({
      kind: "error",
      message: /don't make a right triangle/,
    });
    expect(geometryCommand(["scale by banana"])).toMatchObject({ kind: "error", message: /scale by 2/ });
  });

  it("turns away a side or angle without a usable number, saying what to say", () => {
    expect(geometryCommand(["make side AB zero"])).toMatchObject({ kind: "error", message: /make side AB 5/ });
    expect(geometryCommand(["set angle B to 400"])).toMatchObject({ kind: "error", message: /90 degrees/ });
  });

  it("isn't a command for anything else", () => {
    expect(geometryCommand(["the quick brown fox"])).toBeNull();
  });

  it("uses the recognizer's next guess when the first isn't a command", () => {
    expect(heard("add a try angle", "add a triangle")).toEqual({ kind: "shape", shape: "triangle" });
  });
});
