import { describe, expect, it } from "vitest";
import { createActions } from "./actions";
import { describe as describeObject, readAloudText } from "./describe";
import { createWorkspaceStore } from "./store";
import { solveLatex, systemDrawnLatex, systemLatex } from "./system";
import type { System } from "./types";
import { validateObject } from "./validate";
import { checkStep, workedLatex } from "../math/solving";
import { SYSTEM_VARIABLE, eliminationStepFor, substituteStepFor } from "../math/systems";

const at = { x: 0, y: 0 };

function setup(functions = ["y=2x+1", "x+y=7"]) {
  const store = createWorkspaceStore();
  const actions = createActions(store);
  const sys = actions.addSystem({ functions, position: at }) as System;
  const system = () => store.getState().doc.objects[sys.id] as System;
  return { store, actions, sys, system };
}

/** What the cases-equation this object replaced did when solved step by step (roadmap 2.8), on the system object. */
describe("a system of equations solved step by step (P12)", () => {
  it("joins its functions into the line the solver reads, as the cases-equation held it", () => {
    const { system } = setup();
    expect(solveLatex(system())).toBe("\\begin{cases}y=2x+1\\\\x+y=7\\end{cases}");
  });

  it("keeps its steps, one undo step each, and takes them back", () => {
    const { actions, system, store } = setup();
    expect(actions.addSolveStep(system().id, "\\begin{cases}y=2x+1\\\\x+2x+1=7\\end{cases}", SYSTEM_VARIABLE)).toBe(
      true,
    );
    expect(store.getState().lastEvent?.label).toMatch(/^Added step 1, .* to System of equations 1$/);
    actions.addSolveStep(system().id, "\\begin{cases}y=2x+1\\\\x=2\\end{cases}", SYSTEM_VARIABLE);
    expect(system().solving?.steps).toHaveLength(2);
    expect(system().solving?.variable).toBe(SYSTEM_VARIABLE);
    actions.undo();
    expect(system().solving?.steps).toHaveLength(1);
    expect(actions.removeSolveStep(system().id)).toBe(true);
    expect(system()).not.toHaveProperty("solving");
    expect(actions.removeSolveStep(system().id)).toBe(false);
    actions.undo();
    expect(system().solving?.steps).toHaveLength(1);
    expect(actions.clearSolveSteps(system().id)).toBe(true);
    expect(system()).not.toHaveProperty("solving");
    // An empty step isn't one.
    expect(actions.addSolveStep(system().id, "  ", SYSTEM_VARIABLE)).toBe(false);
  });

  it("counts hints, keeps the count with the steps, caps it and resets it with the steps", () => {
    const { actions, system } = setup();
    expect(actions.countHint(system().id, SYSTEM_VARIABLE)).toBe(true);
    expect(actions.countHint(system().id, SYSTEM_VARIABLE)).toBe(true);
    expect(system().solving?.hintsUsed).toBe(2);
    actions.addSolveStep(system().id, "\\begin{cases}y=2x+1\\\\x+2x+1=7\\end{cases}", SYSTEM_VARIABLE);
    actions.removeSolveStep(system().id);
    expect(system().solving?.hintsUsed).toBe(2);
    actions.clearSolveSteps(system().id);
    expect(system()).not.toHaveProperty("solving");
    for (let i = 0; i < 1100; i++) actions.countHint(system().id, SYSTEM_VARIABLE);
    expect(system().solving?.hintsUsed).toBe(999);
  });

  it("is checked, hinted and solved by substitution and by elimination with the same solver", () => {
    const { system } = setup();
    const start = solveLatex(system());
    const substituted = "\\begin{cases}y=2x+1\\\\x+2x+1=7\\end{cases}";
    expect(checkStep(start, substituted, SYSTEM_VARIABLE).kind).not.toBe("different");
    expect(checkStep(start, "\\begin{cases}y=2x+1\\\\x=9\\end{cases}", SYSTEM_VARIABLE).kind).toBe("different");
    const substitution = substituteStepFor(start);
    expect(substitution.kind).toBe("next");
    const elimination = setup(["x+y=7", "2x-y=2"]);
    const added = eliminationStepFor(solveLatex(elimination.system()), { kind: "combine", how: "add" });
    expect(added.kind).toBe("next");
    expect(substituteStepFor("2x=4").kind).toBe("error");
  });

  it("is drawn as its worked lines once solved, and as its functions under a brace before", () => {
    const { actions, system } = setup();
    expect(systemDrawnLatex(system())).toBe(systemLatex(system()));
    actions.addSolveStep(system().id, "\\begin{cases}y=2x+1\\\\x+2x+1=7\\end{cases}", SYSTEM_VARIABLE);
    expect(systemDrawnLatex(system())).toBe(workedLatex(solveLatex(system()), system().solving));
    expect(systemDrawnLatex(system())).toContain("\\begin{aligned}");
  });

  it("says its steps in words, and a screen reader hears them", () => {
    const { actions, system } = setup();
    actions.addSolveStep(system().id, "\\begin{cases}y=2x+1\\\\x+2x+1=7\\end{cases}", SYSTEM_VARIABLE);
    expect(describeObject(system())).toMatch(/Solving the system in 1 step\. Step 1: /);
    expect(readAloudText(system())).toMatch(/^System of 2 equations: .*\. Solving the system in 1 step/);
  });

  it("is saved and loaded with its steps and hint count", () => {
    const { actions, system } = setup();
    actions.countHint(system().id, SYSTEM_VARIABLE);
    actions.addSolveStep(system().id, "\\begin{cases}y=2x+1\\\\x+2x+1=7\\end{cases}", SYSTEM_VARIABLE);
    const loaded = validateObject(JSON.parse(JSON.stringify(system())), system().id);
    expect(loaded).toEqual(system());
    expect(() => validateObject({ ...system(), solving: { variable: "x", steps: "no" } }, system().id)).toThrow();
  });

  it("only a system or an equation has steps", () => {
    const { actions } = setup();
    const text = actions.addText({ text: "hi", position: at });
    expect(actions.addSolveStep(text.id, "x=1", "x")).toBe(false);
    expect(actions.countHint(text.id, "x")).toBe(false);
  });
});
