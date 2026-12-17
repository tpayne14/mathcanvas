import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DropFromFrameIcon } from "./DropFromFrameIcon";
import { TextSizeIcon } from "./TextSizeIcon";

describe("the context bar's own icons", () => {
  it("draws Bigger text and Smaller text as an A with a caret, with no letters or signs in them (T16)", () => {
    const bigger = render(<TextSizeIcon bigger />).container.querySelector("svg")!;
    const smaller = render(<TextSizeIcon bigger={false} />).container.querySelector("svg")!;
    expect(bigger.getAttribute("data-icon")).toBe("bigger-text");
    expect(smaller.getAttribute("data-icon")).toBe("smaller-text");
    for (const icon of [bigger, smaller]) {
      expect(icon.textContent).toBe("");
      expect(icon.getAttribute("aria-hidden")).toBe("true");
    }
    // The smaller A is a little smaller than the bigger one: its legs are shorter.
    const top = (svg: SVGElement) =>
      Number(/^M[\d.]+ [\d.]+L[\d.]+ ([\d.]+)/.exec(svg.querySelector("path")!.getAttribute("d")!)![1]);
    expect(top(smaller)).toBeGreaterThan(top(bigger));
    // The caret points up on the bigger one and down on the smaller one.
    const caret = (svg: SVGElement) => svg.querySelectorAll("path")[1]!.getAttribute("d")!;
    expect(caret(bigger)).toMatch(/^M[\d.]+ 8\.5L[\d.]+ 6l/);
    expect(caret(smaller)).toMatch(/^M[\d.]+ 15\.5L[\d.]+ 18l/);
  });

  it("draws Drop objects from frame as a frame with an arrow leaving it, not a download tray (T17)", () => {
    const icon = render(<DropFromFrameIcon />).container.querySelector("svg")!;
    expect(icon.getAttribute("data-icon")).toBe("drop-from-frame");
    expect(icon.querySelector("rect")).not.toBeNull();
    expect(icon.getAttribute("aria-hidden")).toBe("true");
  });
});
