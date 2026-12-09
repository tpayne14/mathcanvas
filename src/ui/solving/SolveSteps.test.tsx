import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { createActions } from "../../doc/actions";
import { createWorkspaceStore } from "../../doc/store";
import type { Equation } from "../../doc/types";
import { useSettings } from "../../settings/settings";
import { axeViolations } from "../../test/axe";
import { SolveSteps } from "./SolveSteps";

// MathLive's math field needs a real browser (the e2e suite drives it there); here the two sides are plain boxes.
vi.mock("../../math/mathlive-setup", () => ({ plainLetters: () => {} }));

const board = { current: { screenBounds: () => ({ left: 100, top: 100, width: 200, height: 60 }) } } as never;

function setup(latex = "2x+3=7") {
  const store = createWorkspaceStore();
  const actions = createActions(store);
  const eq = actions.addEquation({ latex, position: { x: 0, y: 0 } });
  const onClose = vi.fn();
  const view = () => (
    <SolveSteps
      equation={store.getState().doc.objects[eq.id] as Equation}
      actions={actions}
      onClose={onClose}
      canvas={board}
      read={{ supported: false, speaking: false, read: () => {}, stop: () => {} }}
    />
  );
  const result = render(view());
  const rerender = () => result.rerender(view());
  return { ...result, store, actions, eq, onClose, rerender };
}

describe("SolveSteps on the board", () => {
  it("shows the lines as one grid of left side, sign, right side and mark, and passes axe", async () => {
    const { actions, eq, rerender, container } = setup();
    act(() => {
      actions.addSolveStep(eq.id, "2x = 4", "x");
      actions.addSolveStep(eq.id, "x = 2", "x");
    });
    rerender();
    const list = screen.getByRole("list", { name: "Steps" });
    // Every line, the Start line, both steps and the one being written, is in the same four-column grid.
    expect(getComputedStyle(list).gridTemplateColumns).toBe("auto auto auto 1fr");
    expect(list.querySelectorAll('[data-side="relation"]')).toHaveLength(4);
    expect(screen.getByRole("listitem", { name: /^Step 1: / })).toBeTruthy();
    // Two fields for the next line, empty.
    expect(screen.getByLabelText("Left side")).toBeTruthy();
    expect(screen.getByLabelText("Right side")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Solved" })).toHaveTextContent(/^Solved: .*x equals 2\./);
    expect(await axeViolations(container)).toEqual([]);
  });

  it("marks a line that changes the answer with an X, and a right one with a check, and says nothing more", () => {
    const { actions, eq, rerender } = setup();
    act(() => {
      actions.addSolveStep(eq.id, "2x = 4", "x");
      actions.addSolveStep(eq.id, "x = 10", "x");
    });
    rerender();
    const marks = screen.getAllByRole("img").filter((m) => m.hasAttribute("data-mark"));
    expect(marks.map((m) => m.getAttribute("aria-label"))).toEqual(["Correct", "Not right yet"]);
    expect(document.body.textContent).not.toMatch(/same answer|subtract|divide/i);
  });

  it("shows no marks when they are off", () => {
    useSettings.setState({ solveMarks: false });
    const { actions, eq, rerender } = setup();
    act(() => void actions.addSolveStep(eq.id, "2x = 4", "x"));
    rerender();
    expect(screen.queryByRole("img", { name: "Correct" })).toBeNull();
    useSettings.setState({ solveMarks: true });
  });

  it("has no Hint button when hints are off", () => {
    useSettings.setState({ solveHints: false });
    setup();
    expect(screen.queryByRole("button", { name: /hint/i })).toBeNull();
    useSettings.setState({ solveHints: true });
  });

  it("takes back the last line from More and stops", async () => {
    const user = userEvent.setup();
    const { actions, eq, rerender, store, onClose } = setup();
    act(() => void actions.addSolveStep(eq.id, "2x = 4", "x"));
    rerender();
    await user.click(screen.getByRole("button", { name: "More" }));
    await user.click(screen.getByRole("menuitem", { name: "Take back" }));
    expect(store.getState().doc.objects[eq.id]).not.toHaveProperty("solving");
    await user.click(screen.getByRole("button", { name: "More" }));
    await user.click(screen.getByRole("menuitem", { name: "Stop solving" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("stops on Escape", async () => {
    const user = userEvent.setup();
    const { onClose } = setup();
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalled();
  });

  it("says why an equation can't be solved", () => {
    setup("2x+3");
    expect(screen.getByTestId("solve-problem")).toHaveTextContent(/needs an equation or inequality/);
  });
});
