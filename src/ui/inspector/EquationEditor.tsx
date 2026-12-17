import type { WorkspaceActions } from "../../doc/actions";
import type { Equation } from "../../doc/types";
import { joinRows, systemRows } from "../../math/systemRows";
import { Button } from "../base";
import { MathField } from "../math/MathField";
import { SolveSection } from "./SolveSection";

export function EquationEditor({
  equation,
  actions,
  registerFirstField,
  onSolve,
}: {
  equation: Equation;
  actions: WorkspaceActions;
  registerFirstField(el: HTMLElement | null): void;
  /** Opens it to solve step by step. */
  onSolve?(): void;
}) {
  // A system of equations is two equations, one above the other, each in a box of its own.
  const rows = systemRows(equation.latex);
  const system = rows !== null && rows.length >= 2;
  const withRow = (i: number, latex: string) =>
    actions.setLatex(equation.id, joinRows((rows ?? []).map((r, j) => (j === i ? latex : r))));
  return (
    <div className="flex flex-col gap-3">
      {system ? (
        <>
          <MathField
            label="First equation"
            value={rows[0] ?? ""}
            onCommit={(latex) => withRow(0, latex)}
            hint="Type math, like y = 2x + 1. Enter or leaving the box applies it."
            fieldRef={registerFirstField}
          />
          <MathField
            label="Second equation"
            value={rows[1] ?? ""}
            onCommit={(latex) => withRow(1, latex)}
            hint="Like x + y = 7."
          />
          <div>
            <Button onClick={() => actions.setLatex(equation.id, rows[0] ?? "")} data-make-single="">
              Make it one equation
            </Button>
          </div>
        </>
      ) : (
        <>
          <MathField
            label="Equation"
            value={equation.latex}
            onCommit={(latex) => actions.setLatex(equation.id, latex)}
            hint="Type math, like x^2 or sqrt, or use the math keyboard. Enter or leaving the box applies it."
            fieldRef={registerFirstField}
          />
          <div>
            <Button onClick={() => actions.setLatex(equation.id, joinRows([equation.latex, ""]))} data-make-system="">
              Add a second equation
            </Button>
          </div>
        </>
      )}
      <SolveSection
        id={equation.id}
        latex={equation.latex}
        solving={equation.solving}
        actions={actions}
        onSolve={onSolve}
      />
    </div>
  );
}
