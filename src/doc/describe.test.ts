import { describe as group, expect, it } from "vitest";
import { describe, readAloudText } from "./describe";
import { createFreehand, createPicture, createShape, createText } from "./factories";
import { directionName } from "./geometry";
import { displayName } from "./naming";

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
