import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { createActions } from "../../doc/actions";
import { createWorkspaceStore } from "../../doc/store";
import type { Equation } from "../../doc/types";
import { axeViolations } from "../../test/axe";
import { SolveSteps } from "./SolveSteps";

// MathLive's math field needs a real browser (the e2e suite drives it there); here it's a plain box.
vi.mock("../../math/mathlive-setup", () => ({ plainLetters: () => {} }));
vi.mock("../math/MathField", () => ({
  MathField: ({ label, value }: { label: string; value: string }) => (
    <label>
      {label}
      <input defaultValue={value} />
    </label>
  ),
}));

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
      read={{ supported: false, speaking: false, read: () => {}, stop: () => {} }}
      history={{ canUndo: false, canRedo: false }}
    />
  );
  const result = render(view());
  const rerender = () => result.rerender(view());
  return { ...result, store, actions, eq, onClose, rerender };
}

describe("SolveSteps", () => {
  it("shows the equation and its steps, and passes axe", async () => {
    const { actions, eq, rerender, container } = setup();
    act(() => {
      actions.addSolveStep(eq.id, "2x=4", "x");
      actions.addSolveStep(eq.id, "x=2", "x");
    });
    rerender();
    const items = screen.getByRole("list", { name: "Steps" }).querySelectorAll("li");
    expect(items).toHaveLength(3);
    expect(items[1]).toHaveTextContent("Step 1");
    // Math in a sentence is typeset for the eye and spelled out for screen readers.
    expect(items[1]).toHaveTextContent(/Keeps the same answer\. Subtract .*3 from both sides\./);
    expect(items[2]).toHaveTextContent(/Divide both sides by .*2\./);
    expect(screen.getByRole("region", { name: "Solved" })).toHaveTextContent(/^Solved: .*x equals 2\./);
    expect(await axeViolations(container)).toEqual([]);
  });

  it("marks a step kept that changes the answer", () => {
    const { actions, eq, rerender } = setup();
    act(() => void actions.addSolveStep(eq.id, "2x=10", "x"));
    rerender();
    expect(screen.getByRole("list", { name: "Steps" }).querySelectorAll("li")[1]).toHaveTextContent(
      "Not the same answer as the step before",
    );
  });

  it("takes back the last step and closes", async () => {
    const user = userEvent.setup();
    const { actions, eq, rerender, store, onClose } = setup();
    act(() => void actions.addSolveStep(eq.id, "2x=4", "x"));
    rerender();
    await user.click(screen.getByRole("button", { name: "Take back the last step" }));
    expect(store.getState().doc.objects[eq.id]).not.toHaveProperty("solving");
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("says why an equation can't be solved", () => {
    setup("2x+3");
    expect(screen.getByTestId("solve-problem")).toHaveTextContent(/needs an equation or inequality/);
  });
});
