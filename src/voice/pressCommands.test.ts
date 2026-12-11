import { afterEach, describe, expect, it, vi } from "vitest";
import { accessibleName, pressButton, pressableButtons, spokenButtonName } from "./pressCommands";

/** A dock and a contextual bar, as the app draws them. */
function draw(extra = "") {
  document.body.innerHTML = `
    <nav aria-label="Tools" data-floating-bar>
      <button aria-label="Select" aria-pressed="true">S</button>
      <button aria-label="Pen">P</button>
      <button aria-label="Number line">N</button>
      <button aria-label="Undo" disabled>U</button>
    </nav>
    <div role="toolbar" aria-label="Equation tools" data-floating-bar>
      <button>Edit</button>
      <button aria-label="Move and resize">m</button>
      <button aria-label="Make bigger">+</button>
      <button aria-label="Make smaller">-</button>
      <button>Delete</button>
      <button aria-label="More">...</button>
    </div>
    <button>Elsewhere</button>
    ${extra}`;
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("press a button by its name", () => {
  it("reads names as they are said", () => {
    expect(spokenButtonName("Move & resize")).toBe("move resize");
    expect(spokenButtonName("Don't  go")).toBe("dont go");
    expect(
      accessibleName(
        document.createRange().createContextualFragment("<b aria-label=' X  y '>t</b>").firstElementChild!,
      ),
    ).toBe("X y");
  });

  it("lists the buttons of the dock and the bar, not others or disabled ones", () => {
    draw();
    expect(pressableButtons().map(accessibleName)).toEqual([
      "Select",
      "Pen",
      "Number line",
      "Edit",
      "Move and resize",
      "Make bigger",
      "Make smaller",
      "Delete",
      "More",
    ]);
  });

  it.each([
    ["delete", "Delete"],
    ["Delete", "Delete"],
    ["the pen", "Pen"],
    ["number line", "Number line"],
    ["edit", "Edit"],
    ["move and resize", "Move and resize"],
    ["more", "More"],
    ["bigger", "Make bigger"],
    ["make smaller", "Make smaller"],
    ["select", "Select"],
  ])("“%s” presses %s", (words, name) => {
    draw();
    const clicked = vi.fn();
    document.body.addEventListener("click", (e) => clicked(accessibleName(e.target as Element)));
    expect(pressButton(words.replace(/^the /, ""))).toEqual({ ok: true, name });
    expect(clicked).toHaveBeenCalledWith(name);
  });

  it("does not guess between buttons", () => {
    draw();
    const clicked = vi.fn();
    document.body.addEventListener("click", clicked);
    const result = pressButton("make");
    expect(result.ok).toBe(false);
    expect(!result.ok && result.message).toBe("Which one: Make bigger, Make smaller? Say “press” and the whole name.");
    expect(clicked).not.toHaveBeenCalled();
  });

  it("says when there is no such button, or it is off", () => {
    draw();
    for (const words of ["banana", "elsewhere", "undo"]) {
      const result = pressButton(words);
      expect(result.ok).toBe(false);
      expect(!result.ok && result.message).toContain(`There's no button called “${words}”`);
    }
    expect(pressButton("").ok).toBe(false);
  });

  it("leaves out what is hidden or inert", () => {
    draw('<div role="toolbar" data-floating-bar hidden><button>Secret</button></div>');
    expect(pressButton("secret").ok).toBe(false);
  });
});
