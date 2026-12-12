import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PiecewiseMarks } from "./PiecewiseMarks";

const VIEW = { xMin: -10, xMax: 10, yMin: -10, yMax: 10 };
const marks = (latex: string) =>
  render(
    <PiecewiseMarks
      functions={[{ id: "f", latex, color: "#c92a2a" }]}
      parameters={[]}
      view={VIEW}
      width={400}
      height={400}
      lineWidth={3}
    />,
  ).container;

describe("a piecewise function's piece ends", () => {
  it("draws a closed end as a filled dot and an open end as a hollow ring, told by shape and not by color", () => {
    const container = marks("y=\\begin{cases}x&x<0\\\\x^2+1&x\\ge 0\\end{cases}");
    const open = container.querySelector('[data-mark="open"]')!;
    const closed = container.querySelector('[data-mark="closed"]')!;
    // Same color, so only the fill tells them apart: the ring's inside is the board's.
    expect(open.getAttribute("stroke")).toBe(closed.getAttribute("stroke"));
    expect(closed.getAttribute("fill")).toBe("#c92a2a");
    expect(open.getAttribute("fill")).toBe("var(--mc-bg)");
    expect(Number(open.getAttribute("stroke-width"))).toBeGreaterThan(Number(closed.getAttribute("stroke-width")));
    // At (0, 0) and (0, 1) of a 400 pixel view from -10 to 10: x = 200, y = 200 and 180.
    expect([open.getAttribute("cx"), open.getAttribute("cy")]).toEqual(["200", "200"]);
    expect([closed.getAttribute("cx"), closed.getAttribute("cy")]).toEqual(["200", "180"]);
  });

  it("draws nothing for a function with no pieces, or pieces that join", () => {
    expect(marks("y=|x|").querySelector("[data-mark]")).toBeNull();
    expect(marks("y=\\begin{cases}-x&x<0\\\\x&x\\ge 0\\end{cases}").querySelector("[data-mark]")).toBeNull();
  });
});
