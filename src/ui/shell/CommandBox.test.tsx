import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { axeViolations } from "../../test/axe";
import { CommandBox } from "./CommandBox";

function open() {
  const onClose = vi.fn();
  const onRun = vi.fn();
  const view = render(<CommandBox open onClose={onClose} onRun={onRun} />);
  return { onClose, onRun, ...view };
}
const box = () => screen.getByRole("combobox");

describe("CommandBox", () => {
  it("is a dialog with a combobox that has focus, and a list of things to do", () => {
    open();
    expect(screen.getByRole("dialog", { name: "What do you want to do?" })).toBeInTheDocument();
    expect(box()).toHaveFocus();
    expect(box()).toHaveAttribute("placeholder", "Type or say it: graph y = 3x − 2, solve, add text…");
    expect(screen.getByRole("listbox", { name: "Things to do" })).toBeInTheDocument();
    expect(screen.getAllByRole("option").length).toBeGreaterThan(3);
  });

  it("chooses with the arrow keys while focus stays in the box", async () => {
    const user = userEvent.setup();
    open();
    const [first, second] = screen.getAllByRole("option");
    expect(first).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{ArrowDown}");
    expect(second).toHaveAttribute("aria-selected", "true");
    expect(box()).toHaveAttribute("aria-activedescendant", second!.id);
    expect(box()).toHaveFocus();
    await user.keyboard("{ArrowUp}{ArrowUp}");
    expect(screen.getAllByRole("option").at(-1)).toHaveAttribute("aria-selected", "true");
  });

  it("runs the chosen row on Enter, closing first", async () => {
    const user = userEvent.setup();
    const { onClose, onRun } = open();
    await user.type(box(), "undo{Enter}");
    expect(onClose).toHaveBeenCalledOnce();
    expect(onRun).toHaveBeenCalledWith({ type: "board", command: { kind: "undo" }, heard: "undo" }, "undo");
  });

  it("offers to solve typed math and runs it", async () => {
    const user = userEvent.setup();
    const { onRun } = open();
    await user.type(box(), "2x+5=13");
    expect(screen.getByRole("option", { name: /Solve 2x\+5=13 step by step/ })).toBeInTheDocument();
    await user.click(screen.getByRole("option", { name: /Solve 2x\+5=13 step by step/ }));
    expect(onRun).toHaveBeenCalledWith({ type: "typedMath", latex: "2x+5=13", solve: true }, "2x+5=13");
  });

  it("says when nothing matches", async () => {
    const user = userEvent.setup();
    open();
    await user.type(box(), "qwertyuiop");
    expect(screen.queryAllByRole("option")).toHaveLength(0);
    expect(screen.getByText("Nothing matches yet. Try “graph y = 3x − 2” or “solve”.")).toBeInTheDocument();
  });

  it("closes on Escape", async () => {
    const user = userEvent.setup();
    const { onClose } = open();
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalled();
  });

  it("passes axe", async () => {
    const { baseElement } = open();
    expect(await axeViolations(baseElement)).toEqual([]);
  });
});
