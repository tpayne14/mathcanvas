import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { axeViolations } from "../../test/axe";
import { Button } from "./Button";
import { Tooltip, TOOLTIP_DELAY_MS } from "./Tooltip";
import { ToolButton } from "./ToolButton";

const Icon = () => <svg />;

afterEach(() => vi.useRealTimers());

describe("Tooltip", () => {
  it("shows the name and key on keyboard focus at once, linked with aria-describedby", async () => {
    const user = userEvent.setup();
    render(
      <Tooltip label="Pen" shortcut="P">
        <button type="button">Pen</button>
      </Tooltip>,
    );
    expect(screen.queryByRole("tooltip")).toBeNull();
    await user.tab();
    const tip = screen.getByRole("tooltip");
    expect(tip).toHaveTextContent("Pen");
    expect(tip).toHaveTextContent("P");
    expect(screen.getByRole("button")).toHaveAccessibleDescription(/Pen/);
    expect(screen.getByRole("button")).toHaveAttribute("aria-describedby", tip.id);
    await user.tab();
    expect(screen.queryByRole("tooltip")).toBeNull();
    expect(screen.getByRole("button")).not.toHaveAttribute("aria-describedby");
  });

  it("shows on hover after 400 ms, and goes when the pointer leaves", () => {
    vi.useFakeTimers();
    render(
      <Tooltip label="Undo" shortcut="Ctrl + Z">
        <button type="button">Undo</button>
      </Tooltip>,
    );
    const button = screen.getByRole("button");
    act(() => {
      button.dispatchEvent(new PointerEvent("pointerover", { bubbles: true, pointerType: "mouse" }));
    });
    // React's onPointerEnter comes from pointerover.
    act(() => vi.advanceTimersByTime(TOOLTIP_DELAY_MS - 1));
    expect(screen.queryByRole("tooltip")).toBeNull();
    act(() => vi.advanceTimersByTime(2));
    expect(screen.getByRole("tooltip")).toHaveTextContent("Undo");
    act(() => {
      button.dispatchEvent(new PointerEvent("pointerout", { bubbles: true, pointerType: "mouse" }));
    });
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("hides on Escape, and never takes the pointer", async () => {
    const user = userEvent.setup();
    render(
      <Tooltip label="Pen">
        <button type="button">Pen</button>
      </Tooltip>,
    );
    await user.tab();
    expect(screen.getByRole("tooltip").className).toContain("pointer-events-none");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("keeps the child's own handlers and its own aria-describedby", async () => {
    const user = userEvent.setup();
    const onFocus = vi.fn();
    render(
      <>
        <p id="own">Draws freehand</p>
        <Tooltip label="Pen">
          <button type="button" onFocus={onFocus} aria-describedby="own">
            Pen
          </button>
        </Tooltip>
      </>,
    );
    await user.tab();
    expect(onFocus).toHaveBeenCalled();
    expect(screen.getByRole("button").getAttribute("aria-describedby")).toMatch(/^own /);
  });

  it("is on every icon-only base button, and on a tool whose name shows only with Accessible sizes", async () => {
    const user = userEvent.setup();
    render(
      <>
        <Button iconOnly icon={<Icon />} aria-label="Close" shortcut="Esc" />
        <ToolButton label="Pen" icon={<Icon />} pressed={false} onSelect={() => {}} nameBySize shortcut="P" />
      </>,
    );
    await user.tab();
    expect(screen.getByRole("tooltip")).toHaveTextContent(/Close.*Esc/);
    await user.tab();
    expect(screen.getByRole("tooltip")).toHaveTextContent(/Pen.*P/);
    expect(screen.getAllByText("Pen", { selector: "span" })[0]!.className).toContain("names:not-sr-only");
  });

  it("passes axe, shown and hidden", async () => {
    const user = userEvent.setup();
    const { container } = render(<Button iconOnly icon={<Icon />} aria-label="Close" shortcut="Esc" />);
    expect(await axeViolations(container)).toEqual([]);
    await user.tab();
    // The tooltip sits in the body, outside the page's landmarks, as a floating label does.
    expect(await axeViolations(document.body, ["region"])).toEqual([]);
  });
});
