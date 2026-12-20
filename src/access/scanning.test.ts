import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BAR_DELAY_MS,
  BAR_TRIES,
  buildScanTree,
  createScanner,
  isTypingTarget,
  keyName,
  type Scanner,
} from "./scanning";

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

  it("adds a region for the reading strip or the focus banner while one is showing", () => {
    document.body.insertAdjacentHTML(
      "beforeend",
      '<section data-scan-region="reading"><button>Next part</button><button>Stop reading</button></section>',
    );
    const tree = buildScanTree();
    expect(labels(tree)).toEqual(["Top corners", "Reading and focus", "Dock", "Bottom corners"]);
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

  it("picks up a menu drawn a moment after the press that opened it, so its items can be reached", () => {
    scanner.select();
    const trigger = document.querySelector("button")!;
    trigger.addEventListener("click", () => {
      setTimeout(
        () =>
          document.body.insertAdjacentHTML(
            "beforeend",
            `<div role="menu"><button role="menuitem">Settings</button></div>`,
          ),
        30,
      );
    });
    scanner.select();
    scanner.select();
    expect(here()).toBe("Menu");
    // Pressed: the menu is not drawn yet, so the ring is back at the top, on the first region.
    scanner.select();
    expect(scanner.state().depth).toBe(0);
    expect(here()).not.toBe("Menu");
    vi.advanceTimersByTime(200);
    expect(here()).toBe("Menu");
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

describe("the board, the contextual bar, the drawers and typing", () => {
  let scanner: Scanner;
  let at: string[];
  const here = () => at.at(-1);
  const selected = vi.fn();
  const board = {
    objects: () => [
      { id: "a", label: "Rectangle 1" },
      { id: "b", label: "Oval 1" },
    ],
    box: () => null,
    select: (id: string) => {
      selected(id);
      // Selecting puts the object's bar on the page.
      if (!document.querySelector("[role=toolbar]"))
        document.body.insertAdjacentHTML(
          "beforeend",
          `<div role="toolbar" data-floating-bar="" aria-label="Oval tools"><div role="group" aria-label="Color"><button aria-label="Red"></button><button aria-label="Blue"></button></div><button>Delete</button></div>`,
        );
    },
  };

  beforeEach(() => {
    vi.useFakeTimers();
    shell();
    selected.mockClear();
    at = [];
    scanner = createScanner({
      mode: () => "two",
      intervalMs: () => 1000,
      board,
      highlight: (_box, node) => node && at.push(node.label),
    });
  });
  afterEach(() => {
    scanner.destroy();
    vi.useRealTimers();
    document.body.innerHTML = "";
  });

  it("has the board's objects as a region after the shell's, in the board's order", () => {
    const tree = buildScanTree(document, board);
    expect(labels(tree)).toEqual(["Top corners", "Dock", "Bottom corners", "Board"]);
    expect(labels(tree[3]!.children!())).toEqual(["Rectangle 1", "Oval 1"]);
  });

  it("has the Board panel when it is open, and not when it is not", () => {
    expect(labels(buildScanTree(document))).toEqual(["Top corners", "Dock", "Bottom corners"]);
    document.body.insertAdjacentHTML("beforeend", `<aside id="board-panel"><button>Rectangle 1 row</button></aside>`);
    expect(labels(buildScanTree(document))).toEqual(["Top corners", "Dock", "Bottom corners", "Board panel"]);
  });

  it("puts the selected object's bar first, as a region of its own", () => {
    board.select("b");
    expect(labels(buildScanTree(document, board))[0]).toBe("Oval tools");
  });

  it("selects the object chosen, then scans its bar next, with Back to the top", () => {
    scanner.select(); // Top corners
    scanner.next();
    scanner.next();
    scanner.next();
    expect(here()).toBe("Board");
    scanner.select();
    scanner.next();
    expect(here()).toBe("Oval 1");
    scanner.select();
    expect(selected).toHaveBeenCalledWith("b");
    vi.advanceTimersByTime(100);
    expect(here()).toBe("Color, part 1");
    expect(scanner.state().depth).toBe(1);
    scanner.select();
    expect(here()).toBe("Red");
    scanner.select();
    // Back at the top, where the bar is the first region.
    expect(scanner.state().depth).toBe(0);
    expect(here()).toBe("Oval tools");
  });

  it("looks again for a bar that is drawn late, and goes into it once it is there", () => {
    const late = { ...board, select: (id: string) => void selected(id) };
    scanner.destroy();
    scanner = createScanner({
      mode: () => "two",
      intervalMs: () => 1000,
      board: late,
      highlight: (_box, node) => node && at.push(node.label),
    });
    scanner.select();
    scanner.next();
    scanner.next();
    scanner.next();
    scanner.select();
    scanner.select(); // Rectangle 1 chosen: no bar on the page yet
    vi.advanceTimersByTime(BAR_DELAY_MS * 3);
    expect(scanner.state().depth).toBe(0);
    document.body.insertAdjacentHTML(
      "beforeend",
      `<div role="toolbar" data-floating-bar="" aria-label="Rectangle tools"><div role="group" aria-label="Color"><button aria-label="Red"></button></div></div>`,
    );
    vi.advanceTimersByTime(BAR_DELAY_MS * 2);
    expect(scanner.state().depth).toBe(1);
    expect(here()).toBe("Red");
  });

  it("gives up looking for a bar that never comes, leaving the ring at the top", () => {
    const none = { ...board, select: (id: string) => void selected(id) };
    scanner.destroy();
    scanner = createScanner({ mode: () => "two", intervalMs: () => 1000, board: none, highlight: () => {} });
    scanner.select();
    scanner.next();
    scanner.next();
    scanner.next();
    scanner.select();
    scanner.select();
    vi.advanceTimersByTime(BAR_DELAY_MS * (BAR_TRIES + 2));
    expect(scanner.state().depth).toBe(0);
  });

  it("does not go to the bar if something else was done in between", () => {
    scanner.select();
    scanner.next();
    scanner.next();
    scanner.next();
    scanner.select();
    scanner.select(); // Rectangle 1 chosen
    scanner.next(); // moved on before the bar was looked for
    vi.advanceTimersByTime(100);
    expect(scanner.state().depth).toBe(0);
  });

  describe("in a box being typed in", () => {
    const panel = () =>
      document.body.insertAdjacentHTML(
        "beforeend",
        `<div role="group" data-scan-typing=""><button>Done typing</button><button>Keyboard</button></div>`,
      );

    it("goes to the typing panel, Done typing first, and back to the top when the box is left", () => {
      scanner.select();
      scanner.next();
      expect(here()).toBe("Dock");
      panel();
      scanner.typing(true);
      expect(here()).toBe("Done typing");
      expect(scanner.state()).toMatchObject({ typing: true, depth: 0 });
      scanner.next();
      expect(here()).toBe("Keyboard");
      scanner.next();
      expect(here()).toBe("Exit scanning");
      scanner.typing(false);
      expect(scanner.state().typing).toBe(false);
      expect(here()).toBe("Top corners");
    });

    it("reads the panel again once it is on the page", () => {
      scanner.select();
      scanner.typing(true);
      expect(here()).toBe("Exit scanning");
      panel();
      scanner.refresh();
      expect(here()).toBe("Done typing");
    });

    it("stays on the typing panel after a button is chosen, and does nothing if scanning is not running", () => {
      const done = vi.fn();
      scanner.select();
      panel();
      document.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => done(b.textContent)));
      scanner.typing(true);
      scanner.select();
      expect(done).toHaveBeenCalledWith("Done typing");
      expect(here()).toBe("Done typing");
      scanner.exit();
      scanner.typing(true);
      expect(scanner.state()).toMatchObject({ active: false, typing: false });
    });

    it("scans the on-screen keyboard first once it is open: its groups, then their keys", () => {
      const pressed = vi.fn();
      scanner.select();
      panel();
      document.body.insertAdjacentHTML(
        "beforeend",
        `<div role="group" aria-label="Math keyboard" data-scan-keyboard="">
          <div role="group" aria-label="Templates"><button aria-label="Fraction">a/b</button><button aria-label="Exponent">x</button></div>
          <div role="group" aria-label="Numbers"><button aria-label="1">1</button><button aria-label="2">2</button></div>
        </div>`,
      );
      document.querySelectorAll("[data-scan-keyboard] button").forEach((b) => {
        b.addEventListener("click", () => pressed(b.getAttribute("aria-label")));
      });
      scanner.typing(true);
      expect(here()).toBe("On-screen keyboard");
      scanner.select();
      expect(here()).toBe("Templates, part 1");
      scanner.next();
      expect(here()).toBe("Numbers, part 2");
      scanner.select();
      scanner.next();
      expect(here()).toBe("2");
      scanner.select();
      expect(pressed).toHaveBeenCalledWith("2");
      // Pressed: back to the keyboard's own level, ready for the next key.
      expect(here()).toBe("On-screen keyboard");
      scanner.next();
      expect(here()).toBe("Done typing");
    });

    it("leaves the keyboard out until it is on the page", () => {
      scanner.select();
      panel();
      scanner.typing(true);
      expect(here()).toBe("Done typing");
      document.body.insertAdjacentHTML(
        "beforeend",
        `<div role="group" data-scan-keyboard=""><div role="group" aria-label="Numbers"><button>1</button></div></div>`,
      );
      scanner.refresh();
      expect(here()).toBe("On-screen keyboard");
    });
  });
});
