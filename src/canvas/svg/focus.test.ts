// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { focusStop } from "./focus";

describe("focusStop", () => {
  it("focuses a math field's typing target at once, not the field, which would do so later", () => {
    const field = document.createElement("math-field");
    const sink = document.createElement("span");
    sink.className = "ML__keyboard-sink";
    sink.tabIndex = 0;
    field.attachShadow({ mode: "open" }).append(sink);
    document.body.append(field);
    const own = vi.spyOn(field, "focus");
    focusStop(field, { preventScroll: true });
    expect(field.shadowRoot!.activeElement).toBe(sink);
    expect(own).not.toHaveBeenCalled();
    field.remove();
  });

  it("scrolls a question's own scrolling part, at the board's scale, to what takes the focus", () => {
    const scroller = document.createElement("div");
    scroller.className = "mc-question-scroll";
    const control = document.createElement("button");
    scroller.append(control);
    document.body.append(scroller);
    // A box of 100 shown at half size, with the control below what is seen.
    Object.defineProperty(scroller, "offsetHeight", { value: 100 });
    scroller.getBoundingClientRect = () => ({ top: 0, bottom: 50, height: 50 }) as DOMRect;
    control.getBoundingClientRect = () => ({ top: 60, bottom: 70, height: 10 }) as DOMRect;
    focusStop(control, { preventScroll: true });
    expect(document.activeElement).toBe(control);
    expect(scroller.scrollTop).toBe(40);
    scroller.remove();
  });
});
