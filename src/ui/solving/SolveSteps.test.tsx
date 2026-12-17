import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { createActions } from "../../doc/actions";
import { createWorkspaceStore } from "../../doc/store";
import type { Equation, System } from "../../doc/types";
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

describe("SolveSteps on a system of equations (P12)", () => {
  function setupSystem(functions = ["y=2x+1", "x+y=7"]) {
    const store = createWorkspaceStore();
    const actions = createActions(store);
    const sys = actions.addSystem({ functions, position: { x: 0, y: 0 } });
    const view = () => (
      <SolveSteps
        equation={store.getState().doc.objects[sys.id] as System}
        actions={actions}
        onClose={() => {}}
        canvas={board}
        read={{ supported: false, speaking: false, read: () => {}, stop: () => {} }}
      />
    );
    const result = render(view());
    return { ...result, store, actions, sys, rerender: () => result.rerender(view()) };
  }

  it("shows two rows of boxes for the next line, the Start line and each step, and passes axe", async () => {
    const { actions, sys, rerender, container } = setupSystem();
    act(() => {
      actions.addSolveStep(sys.id, "\\begin{cases}y=2x+1\\\\x+2x+1=7\\end{cases}", "system");
    });
    rerender();
    expect(screen.getByLabelText("First equation, left side")).toBeTruthy();
    expect(screen.getByLabelText("Second equation, right side")).toBeTruthy();
    expect(
      screen.getByRole("listitem", { name: /^Start: system of 2 equations\. First equation: y equals 2 x plus 1/ }),
    ).toBeTruthy();
    expect(screen.getByRole("listitem", { name: /^Step 1: system of 2 equations/ })).toBeTruthy();
    expect(await axeViolations(container)).toEqual([]);
  });

  it("keeps the steps on the system and takes the last back from More", async () => {
    const user = userEvent.setup();
    const { actions, sys, rerender, store } = setupSystem();
    act(() => void actions.addSolveStep(sys.id, "\\begin{cases}y=2x+1\\\\x+2x+1=7\\end{cases}", "system"));
    rerender();
    expect((store.getState().doc.objects[sys.id] as System).solving?.steps).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "More" }));
    await user.click(screen.getByRole("menuitem", { name: "Take back" }));
    expect(store.getState().doc.objects[sys.id]).not.toHaveProperty("solving");
  });

  it("marks a line that changes the answer with an X and counts a hint", async () => {
    const user = userEvent.setup();
    const { actions, sys, rerender, store } = setupSystem();
    act(() => void actions.addSolveStep(sys.id, "\\begin{cases}y=2x+1\\\\x=9\\end{cases}", "system"));
    rerender();
    const marks = screen.getAllByRole("img").filter((m) => m.hasAttribute("data-mark"));
    expect(marks.map((m) => m.getAttribute("aria-label"))).toEqual(["Not right yet"]);
    await user.click(screen.getByRole("button", { name: /hint/i }));
    expect((store.getState().doc.objects[sys.id] as System).solving?.hintsUsed).toBe(1);
  });
});
