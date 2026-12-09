import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DWELL_COOLDOWN_MS, startDwell, type Dwell, type DwellBoard } from "./dwell";

// jsdom has no PointerEvent: a MouseEvent with the same name carries what dwell reads.
function move(target: Element, x = 5, y = 5, pointerType = "mouse") {
  const event = new MouseEvent("pointermove", { bubbles: true, clientX: x, clientY: y });
  Object.defineProperty(event, "pointerType", { value: pointerType });
  target.dispatchEvent(event);
}

function button(label: string, box = { left: 0, top: 0, width: 100, height: 50 }) {
  const el = document.createElement("button");
  el.textContent = label;
  el.getBoundingClientRect = () => ({ ...box, right: box.left + box.width, bottom: box.top + box.height }) as DOMRect;
  document.body.append(el);
  return el;
}

describe("dwell to click", () => {
  let dwell: Dwell;
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    dwell?.stop();
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  it("presses a button the pointer rests on for the time, and shows a ring while it waits", () => {
    dwell = startDwell({ ms: () => 1000 });
    const el = button("Go");
    const click = vi.fn();
    el.addEventListener("click", click);
    move(el);
    expect(document.querySelector(".mc-dwell-ring")).not.toBeNull();
    vi.advanceTimersByTime(999);
    expect(click).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(click).toHaveBeenCalledTimes(1);
    expect(document.querySelector(".mc-dwell-ring")).toBeNull();
  });

  it("runs the ring for as long as the wait (the time is read when it starts)", () => {
    dwell = startDwell({ ms: () => 700 });
    const el = button("Go");
    move(el);
    const ring = document.querySelector<HTMLElement>(".mc-dwell-ring")!;
    expect(ring.style.getPropertyValue("--mc-dwell-ms")).toBe("700ms");
    // Moving onto nothing takes the ring away.
    move(document.body, 500, 500);
    expect(document.querySelector(".mc-dwell-ring")).toBeNull();
  });

  it("does nothing when the pointer moves away first, and stays put while it jitters on the same button", () => {
    dwell = startDwell({ ms: () => 1000 });
    const a = button("A");
    const b = button("B");
    const clickA = vi.fn();
    a.addEventListener("click", clickA);
    move(a);
    vi.advanceTimersByTime(600);
    move(a, 8, 9);
    vi.advanceTimersByTime(300);
    const clickB = vi.fn();
    b.addEventListener("click", clickB);
    // Moving to another button starts that one's wait afresh.
    move(b);
    vi.advanceTimersByTime(999);
    expect(clickA).not.toHaveBeenCalled();
    expect(clickB).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(clickA).not.toHaveBeenCalled();
    expect(clickB).toHaveBeenCalledTimes(1);
  });

  it("presses once, and nothing repeats until the pointer has left", () => {
    dwell = startDwell({ ms: () => 500 });
    const el = button("Go");
    const click = vi.fn();
    el.addEventListener("click", click);
    move(el);
    vi.advanceTimersByTime(500);
    expect(click).toHaveBeenCalledTimes(1);
    move(el, 6, 6);
    vi.advanceTimersByTime(10_000);
    expect(click).toHaveBeenCalledTimes(1);
    // Leave, and come back: it presses again.
    move(document.body, 500, 500);
    move(el);
    vi.advanceTimersByTime(500 + DWELL_COOLDOWN_MS);
    expect(click).toHaveBeenCalledTimes(2);
  });

  it("holds off a new button that appears where the pressed one was, until the pointer leaves", () => {
    dwell = startDwell({ ms: () => 500 });
    const first = button("Open");
    first.addEventListener("click", () => {
      first.remove();
    });
    move(first);
    vi.advanceTimersByTime(500);
    const item = button("Item");
    const click = vi.fn();
    item.addEventListener("click", click);
    move(item, 10, 10);
    vi.advanceTimersByTime(10_000);
    expect(click).not.toHaveBeenCalled();
    move(document.body, 800, 800);
    move(item, 10, 10);
    vi.advanceTimersByTime(500 + DWELL_COOLDOWN_MS);
    expect(click).toHaveBeenCalledTimes(1);
  });

  it("waits out the cooldown before the next press on another button", () => {
    dwell = startDwell({ ms: () => 500 });
    const a = button("A", { left: 0, top: 0, width: 100, height: 50 });
    const b = button("B", { left: 200, top: 0, width: 100, height: 50 });
    const clickB = vi.fn();
    b.addEventListener("click", clickB);
    move(a);
    vi.advanceTimersByTime(500);
    move(b, 210, 10);
    vi.advanceTimersByTime(500);
    expect(clickB).not.toHaveBeenCalled();
    vi.advanceTimersByTime(DWELL_COOLDOWN_MS);
    expect(clickB).toHaveBeenCalledTimes(1);
  });

  it("leaves a button that is unavailable, text fields, and touch alone", () => {
    dwell = startDwell({ ms: () => 500 });
    const off = button("Off");
    off.setAttribute("aria-disabled", "true");
    const gone = button("Gone");
    gone.disabled = true;
    const field = document.createElement("input");
    document.body.append(field);
    const touched = button("Touched");
    const clicks = vi.fn();
    for (const el of [off, gone, field, touched]) el.addEventListener("click", clicks);
    move(off);
    move(gone);
    move(field);
    move(touched, 5, 5, "touch");
    vi.advanceTimersByTime(5000);
    expect(clicks).not.toHaveBeenCalled();
    expect(document.querySelector(".mc-dwell-ring")).toBeNull();
  });

  it("presses menu items, switches and anything marked data-dwell", () => {
    dwell = startDwell({ ms: () => 500 });
    const item = document.createElement("div");
    item.setAttribute("role", "menuitem");
    const marked = document.createElement("div");
    marked.dataset.dwell = "";
    document.body.append(item, marked);
    const clicks = vi.fn();
    item.addEventListener("click", clicks);
    marked.addEventListener("click", clicks);
    move(item);
    vi.advanceTimersByTime(500 + DWELL_COOLDOWN_MS);
    move(marked, 300, 300);
    vi.advanceTimersByTime(500 + DWELL_COOLDOWN_MS);
    expect(clicks).toHaveBeenCalledTimes(2);
  });

  it("does not press what the person just clicked", () => {
    dwell = startDwell({ ms: () => 500 });
    const el = button("Go");
    const click = vi.fn();
    el.addEventListener("click", click);
    move(el);
    el.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    vi.advanceTimersByTime(5000);
    expect(click).not.toHaveBeenCalled();
  });

  it("stops: nothing waiting is pressed, and nothing starts", () => {
    dwell = startDwell({ ms: () => 500 });
    const el = button("Go");
    const click = vi.fn();
    el.addEventListener("click", click);
    move(el);
    dwell.stop();
    vi.advanceTimersByTime(5000);
    move(el);
    vi.advanceTimersByTime(5000);
    expect(click).not.toHaveBeenCalled();
    expect(document.querySelector(".mc-dwell-ring")).toBeNull();
  });

  describe("on the board", () => {
    function board(tool: string, over: string | null) {
      const surface = document.createElement("div");
      surface.className = "mc-board";
      surface.dataset.tool = tool;
      document.body.append(surface);
      const select = vi.fn();
      const api: DwellBoard = {
        objectAt: () => over,
        screenBounds: () => ({ left: 10, top: 10, width: 80, height: 40 }),
        select,
      };
      return { surface, select, api };
    }

    it("selects the object the pointer rests on, with the Select tool", () => {
      const { surface, select, api } = board("select", "a");
      dwell = startDwell({ ms: () => 800, board: api });
      move(surface, 20, 20);
      expect(document.querySelector(".mc-dwell-ring")).not.toBeNull();
      vi.advanceTimersByTime(800);
      expect(select).toHaveBeenCalledWith("a");
    });

    it("never selects, draws or presses with a drawing tool, or on empty board", () => {
      const drawing = board("rectangle", "a");
      dwell = startDwell({ ms: () => 800, board: drawing.api });
      move(drawing.surface, 20, 20);
      vi.advanceTimersByTime(5000);
      expect(drawing.select).not.toHaveBeenCalled();
      expect(document.querySelector(".mc-dwell-ring")).toBeNull();
      dwell.stop();
      document.body.replaceChildren();
      const empty = board("select", null);
      dwell = startDwell({ ms: () => 800, board: empty.api });
      move(empty.surface, 20, 20);
      vi.advanceTimersByTime(5000);
      expect(empty.select).not.toHaveBeenCalled();
    });

    it("cancels when the pointer moves onto another object", () => {
      let over: string | null = "a";
      const surface = document.createElement("div");
      surface.className = "mc-board";
      surface.dataset.tool = "select";
      document.body.append(surface);
      const select = vi.fn();
      dwell = startDwell({
        ms: () => 800,
        board: { objectAt: () => over, screenBounds: () => null, select },
      });
      move(surface);
      vi.advanceTimersByTime(500);
      over = "b";
      move(surface, 50, 50);
      vi.advanceTimersByTime(500);
      expect(select).not.toHaveBeenCalled();
      vi.advanceTimersByTime(300);
      expect(select).toHaveBeenCalledWith("b");
    });
  });
});
