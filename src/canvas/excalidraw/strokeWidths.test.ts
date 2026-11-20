import { describe, expect, it } from "vitest";
import { STROKE_WIDTHS } from "../../doc/palette";
import { fromExcalidrawWidth, isOutlined, toExcalidrawWidth } from "./strokeWidths";

describe("stroke widths", () => {
  it("draws shapes, lines and arrows as thick as the pen draws at the same line width", () => {
    for (const type of ["rectangle", "ellipse", "diamond", "line", "arrow"]) {
      expect(isOutlined(type)).toBe(true);
      expect(toExcalidrawWidth(type, 1)).toBe(2.5);
      expect(toExcalidrawWidth(type, 2)).toBe(8);
      expect(toExcalidrawWidth(type, 4)).toBe(24);
    }
  });

  it("leaves the pen, text and pictures as they are", () => {
    for (const type of ["freedraw", "text", "image", "frame", "embeddable", "selection"]) {
      expect(isOutlined(type)).toBe(false);
      expect(toExcalidrawWidth(type, 2)).toBe(2);
      expect(fromExcalidrawWidth(type, 4)).toBe(4);
    }
  });

  it("reads back exactly the line width it was given, for every width (custom ones too)", () => {
    for (const width of [...STROKE_WIDTHS.map((w) => w.value), 0.5, 1.5, 3, 6, 10]) {
      expect(fromExcalidrawWidth("rectangle", toExcalidrawWidth("rectangle", width))).toBeCloseTo(width, 9);
    }
    // Thicker for a thicker line width, all the way.
    let last = 0;
    for (let w = 0.25; w <= 12; w += 0.25) {
      const drawn = toExcalidrawWidth("line", w);
      expect(drawn).toBeGreaterThan(last);
      last = drawn;
    }
    expect(toExcalidrawWidth("arrow", 0)).toBe(0);
  });
});
