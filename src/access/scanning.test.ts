import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildScanTree, createScanner, isTypingTarget, keyName, type Scanner } from "./scanning";

/** A page shaped like the shell: two top islands, a dock with a divider, and two bottom islands. */
function shell() {
  document.body.innerHTML = `
    <header data-canvas-bar="top"><button>Menu</button><button>Search</button></header>
    <div data-canvas-bar="top"><button>Read</button><button>Aa</button></div>
    <div data-canvas-bar="bottom">
      <div>
        <div role="group" aria-label="Zoom"><button aria-label="Zoom out"></button><button aria-label="Zoom in"></button></div>
        <div role="group" aria-label="History"><button aria-label="Undo"></button><button aria-label="Redo" aria-disabled="true"></button></div>
      </div>
      <nav aria-label="Tools">
        <div role="group" aria-label="Tools">
          <button>Select</button><button>Hand</button>
          <span aria-hidden="true" data-scan-break=""></span>
          <button>Pen</button><button>Text</button>
          <button style="display: none">Hidden</button>
        </div>
      </nav>
    </div>
    <div data-scan-skip=""><button data-scan-back>Back</button><button data-scan-exit>Exit scanning</button></div>`;
}

const labels = (nodes: { label: string }[]) => nodes.map((n) => n.label);

describe("the scan tree", () => {
  beforeEach(shell);
  afterEach(() => (document.body.innerHTML = ""));

  it("has the top corners, the dock and the bottom corners as its regions", () => {
    expect(labels(buildScanTree())).toEqual(["Top corners", "Dock", "Bottom corners"]);
  });

  it("splits a region into groups: the islands, and the dock at its dividers", () => {
    const [top, dock, bottom] = buildScanTree();
    expect(labels(top!.children!())).toEqual(["Top corners, part 1", "Top corners, part 2"]);
    expect(labels(dock!.children!())).toEqual(["Tools, part 1", "Tools, part 2"]);
    expect(labels(bottom!.children!())).toEqual(["Zoom, part 1", "History, part 2"]);
    expect(labels(dock!.children!()[1]!.children!())).toEqual(["Pen", "Text"]);
  });

  it("leaves out what is hidden, disabled or marked to skip, and names icon buttons by their label", () => {
    const [, dock, bottom] = buildScanTree();
    expect(labels(dock!.children!().flatMap((g) => g.children!()))).not.toContain("Hidden");
    const history = bottom!.children!()[1]!.children!();
    expect(labels(history)).toEqual(["Undo"]);
    expect(labels(bottom!.children!()[0]!.children!())).toEqual(["Zoom out", "Zoom in"]);
    expect(labels(buildScanTree().flatMap((r) => r.children!().flatMap((g) => g.children!())))).not.toContain("Back");
  });

  it("is only the open menu while one is open, with the button that opened it", () => {
    document.body.insertAdjacentHTML(
      "beforeend",
      `<button id="t" aria-controls="m" aria-expanded="true">More</button><div role="menu" id="m"><button role="menuitem">Copy</button><button role="menuitem">Paste</button></div>`,
    );
    const tree = buildScanTree();
    expect(labels(tree)).toEqual(["Menu"]);
    expect(labels(tree[0]!.children!())).toEqual(["Copy", "Paste", "More"]);
  });

  it("is only the open dialog while one is open", () => {
    document.body.insertAdjacentHTML(
      "beforeend",
      `<div role="dialog" aria-label="Settings"><nav><button>Look</button></nav><button>Close</button></div>`,
    );
    const tree = buildScanTree();
    expect(labels(tree)).toEqual(["Settings"]);
    expect(labels(tree[0]!.children!())).toEqual(["Settings, part 1", "Settings, part 2"]);
  });
});

describe("the scanner", () => {
  let scanner: Scanner;
  let at: string[];
  let mode: "one" | "two";
  const make = () => {
    at = [];
    scanner = createScanner({
      mode: () => mode,
      intervalMs: () => 1000,
      highlight: (_box, node) => node && at.push(node.label),
    });
  };
  const here = () => at.at(-1);

  beforeEach(() => {
    vi.useFakeTimers();
    shell();
    mode = "one";
    make();
  });
  afterEach(() => {
    scanner.destroy();
    vi.useRealTimers();
    document.body.innerHTML = "";
  });

  it("waits for a first press, then rests on the first region", () => {
    vi.advanceTimersByTime(10_000);
    expect(at).toEqual([]);
    scanner.select();
    expect(here()).toBe("Top corners");
    expect(scanner.state()).toMatchObject({ active: true, depth: 0 });
  });

  it("with one switch moves by itself every interval, wrapping through Exit scanning, and the switch chooses", () => {
    scanner.select();
    vi.advanceTimersByTime(999);
    expect(here()).toBe("Top corners");
    vi.advanceTimersByTime(1);
    expect(here()).toBe("Dock");
    vi.advanceTimersByTime(1000);
    expect(here()).toBe("Bottom corners");
    vi.advanceTimersByTime(1000);
    expect(here()).toBe("Exit scanning");
    vi.advanceTimersByTime(1000);
    expect(here()).toBe("Top corners");
  });

  it("picks a tool with one switch: region, group, item, and then starts again from the top", () => {
    const pressed = vi.fn();
    document.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => pressed(b.textContent)));
    scanner.select(); // starts: Top corners
    vi.advanceTimersByTime(1000); // Dock
    scanner.select(); // into the dock
    expect(here()).toBe("Tools, part 1");
    vi.advanceTimersByTime(1000); // Tools, part 2
    scanner.select();
    expect(here()).toBe("Pen");
    expect(scanner.state().depth).toBe(2);
    vi.advanceTimersByTime(1000); // Text
    scanner.select();
    expect(pressed).toHaveBeenCalledWith("Text");
    expect(pressed).toHaveBeenCalledTimes(1);
    expect(here()).toBe("Top corners");
    expect(scanner.state().depth).toBe(0);
  });

  it("picks a tool with two switches: one moves on, the other chooses, and nothing moves by itself", () => {
    scanner.destroy();
    mode = "two";
    make();
    const pressed = vi.fn();
    document.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => pressed(b.textContent)));
    scanner.next(); // the first press starts it
    vi.advanceTimersByTime(60_000);
    expect(here()).toBe("Top corners");
    scanner.next();
    expect(here()).toBe("Dock");
    scanner.select();
    scanner.next();
    scanner.select();
    expect(here()).toBe("Pen");
    scanner.select();
    expect(pressed).toHaveBeenCalledWith("Pen");
    expect(here()).toBe("Top corners");
  });

  it("ends every level with Back (not at the top) and Exit scanning", () => {
    scanner.destroy();
    mode = "two";
    make();
    scanner.select();
    scanner.next();
    scanner.select(); // the dock's groups
    scanner.next();
    scanner.next();
    expect(here()).toBe("Back");
    scanner.next();
    expect(here()).toBe("Exit scanning");
    scanner.next();
    expect(here()).toBe("Tools, part 1");
    // Back goes up a level.
    scanner.back();
    expect(scanner.state()).toMatchObject({ depth: 0, label: "Dock" });
  });

  it("Back, chosen as an item, goes up a level", () => {
    scanner.destroy();
    mode = "two";
    make();
    scanner.select();
    scanner.next();
    scanner.select();
    scanner.next();
    scanner.next();
    expect(here()).toBe("Back");
    scanner.select();
    expect(here()).toBe("Dock");
    expect(scanner.state().depth).toBe(0);
  });

  it("Exit scanning stops it, and the next press starts it again", () => {
    scanner.select();
    vi.advanceTimersByTime(3000);
    expect(here()).toBe("Exit scanning");
    scanner.select();
    expect(scanner.state().active).toBe(false);
    const count = at.length;
    vi.advanceTimersByTime(10_000);
    expect(at.length).toBe(count);
    scanner.select();
    expect(scanner.state().active).toBe(true);
    expect(here()).toBe("Top corners");
  });

  it("holds still while paused, as when a box is being typed in, and carries on after", () => {
    scanner.select();
    scanner.pause(true);
    vi.advanceTimersByTime(10_000);
    expect(here()).toBe("Top corners");
    scanner.select();
    scanner.next();
    expect(scanner.state().depth).toBe(0);
    scanner.pause(false);
    vi.advanceTimersByTime(1000);
    expect(here()).toBe("Dock");
  });

  it("reads a menu that has just opened, so it is what is scanned next", () => {
    scanner.select();
    const trigger = document.querySelector("button")!;
    trigger.addEventListener("click", () => {
      document.body.insertAdjacentHTML("beforeend", `<div role="menu"><button role="menuitem">Settings</button></div>`);
    });
    // The first region's first group's first item is "Menu".
    scanner.select();
    expect(here()).toBe("Top corners, part 1");
    scanner.select();
    expect(here()).toBe("Menu");
    scanner.select();
    expect(here()).toBe("Menu");
    expect(scanner.state().depth).toBe(0);
    scanner.select();
    expect(here()).toBe("Settings");
  });

  it("does not press a button that has gone", () => {
    const pressed = vi.fn();
    const pen = [...document.querySelectorAll("button")].find((b) => b.textContent === "Pen")!;
    pen.addEventListener("click", pressed);
    scanner.select();
    vi.advanceTimersByTime(1000);
    scanner.select();
    vi.advanceTimersByTime(1000);
    scanner.select();
    expect(here()).toBe("Pen");
    pen.remove();
    scanner.select();
    expect(pressed).not.toHaveBeenCalled();
  });
});

describe("keys", () => {
  it("names the keys as a person says them", () => {
    expect(keyName(" ")).toBe("Space");
    expect(keyName("Enter")).toBe("Enter");
    expect(keyName("a")).toBe("A");
    expect(keyName("ArrowRight")).toBe("Arrow Right");
  });

  it("leaves text and math fields, and only those, to type", () => {
    document.body.innerHTML = `<input id="t" type="text"><input id="c" type="checkbox"><textarea id="a"></textarea>
      <math-field id="m"></math-field><button id="b"></button><div contenteditable="true" id="e"><span id="s"></span></div>`;
    const at = (id: string) => document.getElementById(id);
    expect(isTypingTarget(at("t"))).toBe(true);
    expect(isTypingTarget(at("a"))).toBe(true);
    expect(isTypingTarget(at("m"))).toBe(true);
    expect(isTypingTarget(at("s"))).toBe(true);
    expect(isTypingTarget(at("c"))).toBe(false);
    expect(isTypingTarget(at("b"))).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
    document.body.innerHTML = "";
  });
});
