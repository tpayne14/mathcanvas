import { ListChecks } from "lucide-react";
import { useId, useMemo } from "react";
import type { WorkspaceActions } from "../../doc/actions";
import type { ObjectId, Solving } from "../../doc/types";
import { latexToMathJson } from "../../math/engine";
import { glossaryWordsOf } from "../../math/glossary";
import { describeLikeTerms } from "../../math/likeTerms";
import { useSettings } from "../../settings/settings";
import { cannotSolve, describeSolving } from "../../math/solving";
import { Button } from "../base";
import { openGlossary } from "../glossary/glossaryState";
import { BrailleSection } from "./BrailleSection";

/**
 * What an equation, an expression and a system of equations share in the details panel: Step by step (Start step by
 * step, or Go on with the steps) with its hint and Take away the steps, the like terms, the glossary words, the braille and the LaTeX and MathJSON. `latex` is the
 * line the solver reads (a system's functions joined).
 */
export function SolveSection({
  id,
  latex,
  solving,
  actions,
  onSolve,
}: {
  id: ObjectId;
  latex: string;
  solving: Solving | undefined;
  actions: WorkspaceActions;
  /** Opens it to solve step by step. */
  onSolve?(): void;
}) {
  const solveHintId = useId();
  const colorTermsOn = useSettings((s) => s.colorTerms);
  const like = colorTermsOn ? describeLikeTerms(latex) : "";
  const words = useMemo(() => glossaryWordsOf(latex), [latex]);
  const problem = cannotSolve(latex);
  const steps = solving?.steps.length ?? 0;
  return (
    <>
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
              {steps ? "Go on with the steps" : "Start step by step"}
            </Button>
            {steps ? (
              <Button variant="danger" onClick={() => actions.clearSolveSteps(id)}>
                Take away the steps
              </Button>
            ) : null}
          </div>
          <p id={solveHintId} className="text-sm text-muted">
            {problem ??
              (steps
                ? describeSolving(latex, solving)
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
      <BrailleSection latex={latex} />
      <details className="rounded-(--mc-radius) border-(length:--mc-border-width) border-solid border-border p-2">
        <summary className="min-h-(--mc-size-target) cursor-pointer content-center font-semibold">
          Show LaTeX and MathJSON
        </summary>
        <dl className="mt-2 flex flex-col gap-2">
          <dt className="font-semibold">LaTeX</dt>
          <dd>
            <code className="block overflow-x-auto rounded bg-surface-2 p-2 text-sm" data-testid="latex-source">
              {latex || "(empty)"}
            </code>
          </dd>
          <dt className="font-semibold">MathJSON</dt>
          <dd>
            <code className="block overflow-x-auto rounded bg-surface-2 p-2 text-sm" data-testid="mathjson-source">
              {latexToMathJson(latex)}
            </code>
          </dd>
        </dl>
      </details>
    </>
  );
}
