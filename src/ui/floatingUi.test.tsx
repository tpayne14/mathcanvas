/* eslint-disable jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions, jsx-a11y/no-noninteractive-element-to-interactive-role -- a stand-in for the board and the bars, to test events */
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { consumePointer, isOverFloatingUi } from "./floatingUi";

describe("floating bars consume the pointer (T6)", () => {
  it("keeps pointer down and up, click, double click and right click from reaching what is under the bar", () => {
    const under = vi.fn();
    render(
      <div
        data-testid="board"
        onPointerDown={under}
        onPointerUp={under}
        onClick={under}
        onDoubleClick={under}
        onContextMenu={under}
      >
        <div role="toolbar" data-floating-bar="" {...consumePointer}>
          <button>Bigger</button>
        </div>
        <p>Plain</p>
      </div>,
    );
    const button = screen.getByRole("button", { name: "Bigger" });
    fireEvent.pointerDown(button);
    fireEvent.pointerUp(button);
    fireEvent.click(button);
    fireEvent.doubleClick(button);
    fireEvent.contextMenu(button);
    expect(under).not.toHaveBeenCalled();
    // The board's own area still gets its events.
    fireEvent.doubleClick(screen.getByText("Plain"));
    expect(under).toHaveBeenCalledTimes(1);
  });

  it("still runs the button's own handler", () => {
    const run = vi.fn();
    render(
      <div role="toolbar" {...consumePointer}>
        <button onClick={run}>Go</button>
      </div>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Go" }));
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("finds an event that started inside a floating bar, menu or dialog", () => {
    render(
      <div>
        <div data-floating-bar="">
          <button>Inside</button>
        </div>
        <ul role="menu">
          <li role="menuitem">Item</li>
        </ul>
        <p>Board</p>
      </div>,
    );
    expect(isOverFloatingUi(screen.getByRole("button", { name: "Inside" }))).toBe(true);
    expect(isOverFloatingUi(screen.getByRole("menuitem"))).toBe(true);
    expect(isOverFloatingUi(screen.getByText("Board"))).toBe(false);
    expect(isOverFloatingUi(null)).toBe(false);
  });
});
