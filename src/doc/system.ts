import { workedLatex } from "../math/solving";
import { joinRows } from "../math/systemRows";
import { newId } from "./factories";
import { SYSTEM_FUNCTIONS_MAX, type System } from "./types";

/**
 * A system's functions as one piece of LaTeX, for drawing it: the functions stacked under a left brace, one row
 * each (an empty one an empty box, which MathLive keeps). A system of one still has its brace.
 */
export function systemLatex(system: Pick<System, "rows">): string {
  const rows = system.rows.map((f) => f.latex.trim() || "\\placeholder{}");
  return `\\begin{cases}${rows.join("\\\\")}\\end{cases}`;
}

/** The functions with something written in them. */
export const filledFunctions = (system: Pick<System, "rows">) => system.rows.filter((f) => f.latex.trim());

/** The system with a new empty function added at `index` (last by default); the same system when it is full. */
export function withFunctionAdded(system: System, index = system.rows.length, id = newId()): System {
  if (system.rows.length >= SYSTEM_FUNCTIONS_MAX) return system;
  const at = Math.max(0, Math.min(index, system.rows.length));
  const rows = [...system.rows];
  rows.splice(at, 0, { id, latex: "" });
  return { ...system, rows };
}

/** Whether a function can be taken away: a system keeps at least one. */
export const canRemoveFunction = (system: Pick<System, "rows">) => system.rows.length > 1;

/**
 * The system as drawn on the board: its functions under a brace, or, once it is being solved step by step, the
 * worked lines (each step on a line of its own under the one before) as an equation's are.
 */
export function systemDrawnLatex(system: Pick<System, "rows" | "solving">): string {
  return system.solving?.steps.length ? workedLatex(solveLatex(system), system.solving) : systemLatex(system);
}

/**
 * The system as one line of math for the solver: its functions joined (a system of one is that one equation), the
 * same line the cases-equation it replaced held, so checks, hints and the steps work as they did.
 */
export const solveLatex = (system: Pick<System, "rows">): string => joinRows(system.rows.map((f) => f.latex));
