import { Copy, ListChecks } from "lucide-react";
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
import { announce } from "../../a11y/announcer";

/**
 * What an equation, an expression and a system of equations share in the details panel (the first section): Step by step (Start step by
 * step, or Go on with the steps) with its hint and Take away the steps, and the like terms. `latex` is the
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
  const problem = cannotSolve(latex);
  const steps = solving?.steps.length ?? 0;
  return (
    <>
      {onSolve ? (
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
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
    </>
  );
}

/** The glossary words in an equation, as chips that open their entries: Details' Words section. */
export function EquationWords({ latex }: { latex: string }) {
  const words = useMemo(() => glossaryWordsOf(latex), [latex]);
  return (
    <section aria-label="Words in this equation" data-testid="equation-words">
      <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
        {words.map((w) => (
          <li key={w}>
            <button
              type="button"
              data-glossary-word={w}
              onClick={() => openGlossary(w)}
              className="inline-flex min-h-(--mc-size-target) cursor-pointer items-center rounded-(--mc-radius-full) border-(length:--mc-border-width) border-solid border-line bg-surface px-4 font-sans text-(length:--mc-text-base) text-fg hover:bg-surface-2 focus-visible:outline-(length:--mc-focus-width) focus-visible:outline-offset-(--mc-focus-offset) focus-visible:outline-focus focus-visible:outline-solid"
            >
              {w}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Whether an equation has glossary words. */
export function equationHasWords(latex: string): boolean {
  return glossaryWordsOf(latex).length > 0;
}

/** The braille, and the LaTeX and MathJSON as plain rows with a Copy button each: Details' Listen and read section. */
export function EquationListen({ latex }: { latex: string }) {
  const copy = (text: string, what: string) => {
    void navigator.clipboard?.writeText(text);
    announce(`Copied the ${what}`, "polite");
  };
  const rows = [
    { name: "LaTeX", testId: "latex-source", text: latex || "(empty)", copy: latex },
    { name: "MathJSON", testId: "mathjson-source", text: latexToMathJson(latex), copy: latexToMathJson(latex) },
  ];
  return (
    <>
      <BrailleSection latex={latex} />
      {rows.map((row) => (
        <div key={row.name} className="flex min-w-0 items-center gap-2">
          <div className="min-w-0 flex-1">
            <p className="m-0 text-(length:--mc-text-sm) font-bold text-muted">{row.name}</p>
            <code
              className="block overflow-x-auto rounded-(--mc-radius-sm) bg-surface-2 p-2 text-(length:--mc-text-sm)"
              data-testid={row.testId}
            >
              {row.text}
            </code>
          </div>
          <Button
            iconOnly
            icon={<Copy size={20} />}
            aria-label={`Copy the ${row.name}`}
            onClick={() => copy(row.copy, row.name)}
          />
        </div>
      ))}
    </>
  );
}
