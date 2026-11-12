import type { WorkspaceActions } from "../../doc/actions";
import type { Equation } from "../../doc/types";
import { latexToMathJson } from "../../math/engine";
import { MathField } from "../math/MathField";

export function EquationEditor({
  equation,
  actions,
  registerFirstField,
}: {
  equation: Equation;
  actions: WorkspaceActions;
  registerFirstField(el: HTMLElement | null): void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <MathField
        label="Equation"
        value={equation.latex}
        onCommit={(latex) => actions.setLatex(equation.id, latex)}
        hint="Type math, like x^2 or sqrt, or use the math keyboard. Enter or leaving the box applies it."
        fieldRef={registerFirstField}
      />
      <details className="rounded-md border-2 border-border p-2">
        <summary className="min-h-(--mc-target) cursor-pointer content-center font-semibold">
          Show LaTeX and MathJSON
        </summary>
        <dl className="mt-2 flex flex-col gap-2">
          <dt className="font-semibold">LaTeX</dt>
          <dd>
            <code className="block overflow-x-auto rounded bg-surface-2 p-2 text-sm" data-testid="latex-source">
              {equation.latex || "(empty)"}
            </code>
          </dd>
          <dt className="font-semibold">MathJSON</dt>
          <dd>
            <code className="block overflow-x-auto rounded bg-surface-2 p-2 text-sm" data-testid="mathjson-source">
              {latexToMathJson(equation.latex)}
            </code>
          </dd>
        </dl>
      </details>
    </div>
  );
}
