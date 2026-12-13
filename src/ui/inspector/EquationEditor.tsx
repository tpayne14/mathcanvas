import { ListChecks } from "lucide-react";
import { useId, useMemo } from "react";
import type { WorkspaceActions } from "../../doc/actions";
import type { Equation } from "../../doc/types";
import { latexToMathJson } from "../../math/engine";
import { glossaryWordsOf } from "../../math/glossary";
import { describeLikeTerms } from "../../math/likeTerms";
import { useSettings } from "../../settings/settings";
import { cannotSolve, describeSolving } from "../../math/solving";
import { joinRows, systemRows } from "../../math/systemRows";
import { Button } from "../base";
import { openGlossary } from "../glossary/glossaryState";
import { MathField } from "../math/MathField";
import { BrailleSection } from "./BrailleSection";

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
  const solveHintId = useId();
  const colorTermsOn = useSettings((s) => s.colorTerms);
  const like = colorTermsOn ? describeLikeTerms(equation.latex) : "";
  const words = useMemo(() => glossaryWordsOf(equation.latex), [equation.latex]);
  const problem = cannotSolve(equation.latex);
  const steps = equation.solving?.steps.length ?? 0;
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
      {onSolve ? (
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap gap-2">
            <Button
              icon={<ListChecks size={20} />}
              onClick={onSolve}
              disabled={Boolean(problem)}
              aria-describedby={solveHintId}
              data-solve-open=""
            >
              {steps ? "Go on solving" : "Solve"}
            </Button>
            {steps ? (
              <Button variant="danger" onClick={() => actions.clearSolveSteps(equation.id)}>
                Take away the steps
              </Button>
            ) : null}
          </div>
          <p id={solveHintId} className="text-sm text-muted">
            {problem ??
              (steps
                ? describeSolving(equation.latex, equation.solving)
                : "Write each step yourself; MathCanvas checks it and gives hints.")}
          </p>
        </div>
      ) : null}
      {like ? (
        <p className="m-0 text-sm" data-testid="like-terms">
          {like}
        </p>
      ) : null}
      {words.length ? (
        <section aria-label="Words in this equation" data-testid="equation-words">
          <p className="m-0 text-sm font-semibold">Words in this equation</p>
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
            {words.map((w) => (
              <li key={w}>
                <Button size="target" data-glossary-word={w} onClick={() => openGlossary(w)}>
                  {w}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <BrailleSection latex={equation.latex} />
      <details className="rounded-(--mc-radius) border-(length:--mc-border-width) border-solid border-border p-2">
        <summary className="min-h-(--mc-size-target) cursor-pointer content-center font-semibold">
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
