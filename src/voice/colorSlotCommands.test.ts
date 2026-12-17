import { afterEach, describe, expect, it, vi } from "vitest";
import { editChosenColor, resetColors } from "./colorSlotCommands";

afterEach(() => {
  document.body.innerHTML = "";
});

const row = (reset: boolean) => `
  <button data-swatch data-changeable aria-pressed="false" aria-label="Black">b</button>
  <button data-swatch data-changeable aria-pressed="true" aria-label="Blue, chosen">u</button>
  ${reset ? '<button aria-label="Reset colors">Reset</button>' : ""}`;

describe("change and reset colors by voice", () => {
  it("opens the palette by pressing the chosen swatch", () => {
    document.body.innerHTML = row(false);
    const chosen = document.querySelector<HTMLButtonElement>('[aria-pressed="true"]')!;
    const click = vi.fn();
    chosen.addEventListener("click", click);
    expect(editChosenColor().ok).toBe(true);
    expect(click).toHaveBeenCalledTimes(1);
  });

  it("says so when no changeable color is chosen", () => {
    document.body.innerHTML = '<button data-swatch aria-pressed="true">x</button>';
    expect(editChosenColor().ok).toBe(false);
  });

  it("presses Reset colors when it shows, and says when nothing differs", () => {
    document.body.innerHTML = row(true);
    const click = vi.fn();
    document.querySelector("[aria-label='Reset colors']")!.addEventListener("click", click);
    expect(resetColors()).toEqual({ ok: true, message: "Colors reset to the originals" });
    expect(click).toHaveBeenCalledTimes(1);
    document.body.innerHTML = row(false);
    expect(resetColors().message).toMatch(/already/);
    document.body.innerHTML = "";
    expect(resetColors().ok).toBe(false);
  });
});
