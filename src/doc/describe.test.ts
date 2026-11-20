import { describe as group, expect, it } from "vitest";
import { describe, describeInDocument, readAloudText } from "./describe";
import { createEquation, createFrame, createFreehand, createPicture, createShape, createText } from "./factories";
import { frameContents, outlineOrder } from "./frames";
import { directionName } from "./geometry";
import { displayName, nextAutoLabel } from "./naming";
import type { DocObject, WorkspaceDocument } from "./types";

group("describe", () => {
  it("describes a text block with its content", () => {
    const t = createText({ text: "  2x + 3 = 7 ", position: { x: 12.4, y: 80 } });
    expect(describe(t)).toBe("Text at (12, 80): “2x + 3 = 7”");
    expect(displayName(t)).toBe("2x + 3 = 7");
  });

  it("describes a picture by its description, and says when it has none", () => {
    const src = "data:image/png;base64,iVBORw0KGgo=";
    const p = createPicture({ position: { x: 5, y: 6 }, size: { width: 300, height: 200 }, src });
    expect(describe(p)).toBe("Picture 300 wide by 200 tall at (5, 6), not described yet");
    expect(displayName(p)).toBe("Picture");
    const described = { ...p, alt: "A bar chart of favorite fruits" };
    expect(describe(described)).toBe(
      "Picture 300 wide by 200 tall at (5, 6), showing “A bar chart of favorite fruits”",
    );
    expect(readAloudText(described)).toBe("Picture: A bar chart of favorite fruits");
  });

  it("names empty text clearly", () => {
    const t = createText({ text: "", position: { x: 0, y: 0 } });
    expect(displayName(t)).toBe("Empty text");
    expect(describe(t)).toBe("Text at (0, 0), empty");
  });

  it("describes a box with size, colors by name, rotation and inner text", () => {
    const r = {
      ...createShape({
        kind: "rectangle",
        position: { x: 10, y: 20 },
        size: { width: 200, height: 100 },
        text: "Area",
      }),
      style: { stroke: "#1971c2", fill: "#ffec99", strokeWidth: 2 },
      rotation: 45,
    };
    expect(describe(r)).toBe(
      "Rectangle 200 wide by 100 tall at (10, 20), blue outline, filled light yellow, rotated 45 degrees, with text “Area”",
    );
  });

  it("describes an arrow by its ends and direction", () => {
    const arrow = createShape({
      kind: "arrow",
      position: { x: 0, y: 0 },
      points: [
        { x: 0, y: 0 },
        { x: 100, y: 100 },
      ],
    });
    expect(describe(arrow)).toBe("Arrow from (0, 0) to (100, 100), pointing down-right, 141 long");
  });

  it("mentions bends in a multi-point line", () => {
    const line = createShape({
      kind: "line",
      position: { x: 5, y: 5 },
      points: [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: -20 },
      ],
    });
    expect(describe(line)).toMatch(/^Line with 1 bend from \(5, 5\) to \(15, -15\), going up-right/);
  });

  it("describes a freehand drawing by its extent", () => {
    const f = createFreehand({
      position: { x: 1, y: 2 },
      points: [
        { x: 0, y: 0 },
        { x: 40, y: 3 },
        { x: 80, y: -10 },
      ],
    });
    expect(describe(f)).toBe("Freehand drawing about 80 wide by 13 tall, starting at (1, 2)");
  });

  it("prefers a typed label for the name", () => {
    const r = createShape({ kind: "ellipse", position: { x: 0, y: 0 }, label: "  Sun " });
    expect(displayName(r)).toBe("Sun");
  });
});

group("directionName", () => {
  it.each([
    [1, 0, "right"],
    [0, 1, "down"],
    [-1, 0, "left"],
    [0, -1, "up"],
    [-1, -1, "up-left"],
    [1, -1, "up-right"],
    [0, 0, "nowhere"],
  ])("(%d, %d) is %s", (dx, dy, name) => {
    expect(directionName(dx, dy)).toBe(name);
  });
});

group("frames", () => {
  const docOf = (...objects: DocObject[]): WorkspaceDocument => ({
    schemaVersion: 1,
    objects: Object.fromEntries(objects.map((o) => [o.id, o])),
    order: objects.map((o) => o.id),
  });
  const frame = createFrame({
    id: "fr",
    position: { x: 4, y: 6 },
    size: { width: 320, height: 180 },
    label: "Frame 1",
  });
  const rect = {
    ...createShape({ id: "r", kind: "rectangle", position: { x: 20, y: 20 }, label: "Rectangle 1" }),
    frameId: "fr",
  };
  const oval = {
    ...createShape({ id: "o", kind: "ellipse", position: { x: 200, y: 20 }, label: "Oval 1" }),
    frameId: "fr",
  };
  const note = createText({ id: "t", text: "Notes", position: { x: 500, y: 0 } });

  it("names frames Frame 1, Frame 2, … and describes their box", () => {
    const doc = docOf(frame);
    expect(nextAutoLabel(doc, createFrame({ position: { x: 0, y: 0 }, size: { width: 1, height: 1 } }))).toBe(
      "Frame 2",
    );
    expect(displayName({ ...frame, label: "" })).toBe("Frame");
    expect(describe(frame)).toBe("Frame 320 wide by 180 tall at (4, 6)");
    expect(readAloudText(frame)).toBe("Frame 1. Frame 320 wide by 180 tall at (4, 6).");
  });

  it("says what a frame holds, and which frame an object is in", () => {
    const doc = docOf(rect, note, oval, frame);
    expect(describeInDocument(doc, frame)).toBe(
      "Frame 320 wide by 180 tall at (4, 6). Holds 2 objects: Rectangle 1 and Oval 1",
    );
    expect(describeInDocument(doc, rect)).toMatch(/^Rectangle 160 wide by 100 tall at \(20, 20\)\. In Frame 1$/);
    expect(describeInDocument(doc, note)).toBe(describe(note));
    expect(describeInDocument(docOf(frame), frame)).toMatch(/\. Nothing in it yet$/);
  });

  it("lists a frame in the outline right before what's in it, where the first of them is", () => {
    // Stacking order: the frame was put on top by "Wrap selection in frame".
    const doc = docOf(rect, note, oval, frame);
    expect(outlineOrder(doc)).toEqual(["fr", "r", "o", "t"]);
    expect(frameContents(doc, "fr").map((o) => o.id)).toEqual(["r", "o"]);
    // An object whose frame is missing is listed where it is, in no frame.
    const stray = { ...note, frameId: "gone" };
    expect(outlineOrder(docOf(stray, rect))).toEqual(["t", "r"]);
  });
});

group("an equation solved step by step", () => {
  it("says its steps, what each did, and the answer", () => {
    const eq = {
      ...createEquation({ latex: "2x+3=7", position: { x: 10, y: 20 } }),
      solving: {
        variable: "x",
        steps: [
          { id: "a", latex: "2x=4" },
          { id: "b", latex: "x=2" },
        ],
      },
    };
    expect(describe(eq)).toBe(
      "Equation at (10, 20): 2 x plus 3 equals 7. Solving for x in 2 steps. Step 1: 2 x equals 4, subtract 3 from both sides. Step 2: x equals 2, divide both sides by 2. Solved: x equals 2",
    );
    expect(readAloudText(eq)).toBe(
      "2 x plus 3 equals 7. Solving for x in 2 steps. Step 1: 2 x equals 4, subtract 3 from both sides. Step 2: x equals 2, divide both sides by 2. Solved: x equals 2.",
    );
  });

  it("says a step that changes the answer, and that it isn't solved yet", () => {
    const eq = {
      ...createEquation({ latex: "2x+3=7", position: { x: 0, y: 0 } }),
      solving: { variable: "x", steps: [{ id: "a", latex: "2x=10" }] },
    };
    expect(describe(eq)).toMatch(
      /Step 1: 2 x equals 10, this step doesn't have the same answer as the one before\. Not solved yet$/,
    );
  });
});
