import { afterEach, describe, expect, it } from "vitest";
import { cycleRegion, focusRegion } from "./regions";

/** The five places F6 visits, as the app lays them out (a board, a tool dock, a command box, a top bar, panels). */
function page() {
  document.body.innerHTML = `
    <header><button id="menu">Menu</button>
      <div data-testid="command-field"><input id="cmd" /></div></header>
    <div data-canvas-bar="top"><button id="read">Read</button></div>
    <div id="canvas-region"><div class="mc-board" tabindex="0" id="board"></div></div>
    <nav aria-label="Tools"><button id="pen">Pen</button><button id="sel" aria-pressed="true">Select</button></nav>
    <div id="outline-region"><div id="outline"><div tabindex="0" id="row"></div></div></div>
    <div id="details-region"><input id="det" /></div>`;
  // jsdom has no layout: say every element takes room, so it counts as visible.
  for (const el of document.querySelectorAll<HTMLElement>("*"))
    el.getClientRects = () => [{} as DOMRect] as unknown as DOMRectList;
}

const order = (backwards: boolean, from: string, steps: number) => {
  document.getElementById(from)!.focus();
  const seen: string[] = [];
  for (let i = 0; i < steps; i++) {
    cycleRegion(backwards);
    seen.push(document.activeElement!.id);
  }
  return seen;
};

afterEach(() => {
  document.body.innerHTML = "";
});

describe("F6 regions", () => {
  it("F6 goes board, tools dock, command box, top bar, open panels, and round again", () => {
    page();
    expect(order(false, "board", 7)).toEqual(["sel", "cmd", "menu", "row", "det", "board", "sel"]);
  });

  it("Shift + F6 goes the other way", () => {
    page();
    expect(order(true, "board", 4)).toEqual(["det", "row", "menu", "cmd"]);
  });

  it("the right half of the top bar is the top bar too", () => {
    page();
    expect(order(false, "read", 1)).toEqual(["row"]);
  });

  it("skips a closed panel", () => {
    page();
    document.getElementById("outline-region")!.remove();
    expect(order(false, "menu", 2)).toEqual(["det", "board"]);
  });

  it("goes to one region by name, and says when it isn't there", () => {
    page();
    expect(focusRegion("toolbar")).toBe("the toolbar");
    expect(document.activeElement!.id).toBe("sel");
    expect(focusRegion("commands")).toBe("the command box");
    expect(document.activeElement!.id).toBe("cmd");
    document.querySelector("nav")!.remove();
    expect(focusRegion("toolbar")).toBeNull();
  });
});
