/** Small pieces the question screens share. */
import type { ReactNode } from "react";
import type { Checked, Part } from "../../../../shared/checking";
import { splitInlineMath } from "../../../doc/inlineMath";
import { EquationView } from "../../../ui/math/EquationView";
import { PARTS, VERDICTS } from "./words";

/**
 * The mark in front of a choice, so a picked one is told by shape as well as color. Drawn by CSS, so that it is in
 * no name: not the screen reader's, and not the one switch scanning says.
 */
export function Sign({ mark }: { mark: string }) {
  return <span aria-hidden="true" data-sign={mark} className="me-1 before:content-[attr(data-sign)]" />;
}

/** Words with formulas written between \( and \), typeset. */
export function Words({ text }: { text: string }) {
  return (
    <span className="whitespace-pre-wrap [overflow-wrap:anywhere]">
      {splitInlineMath(text).map((piece, i) =>
        piece.kind === "text" ? (
          <span key={i}>{piece.value}</span>
        ) : (
          <EquationView key={i} latex={piece.latex} fontSize={18} />
        ),
      )}
    </span>
  );
}

/** Math as typed or as a math field gives it, typeset; wraps in its own scroll when long. */
export function MathText({ latex }: { latex: string }) {
  return (
    <span className="inline-block max-w-full overflow-x-auto align-middle">
      <EquationView latex={latex} fontSize={20} />
    </span>
  );
}

const TONE = {
  right: "bg-ok-bg text-ok",
  wrong: "bg-warn-bg text-warn",
  partly: "bg-warn-bg text-warn",
  look: "bg-surface text-fg",
  none: "bg-surface text-fg",
  form: "bg-warn-bg text-warn",
} as const;

function Chip({ tone, sign, children }: { tone: keyof typeof TONE; sign: string; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-2 self-start rounded-(--mc-radius) px-2 py-1 ${TONE[tone]}`}>
      <span aria-hidden="true">{sign}</span>
      <span>{children}</span>
    </span>
  );
}

/** The computer's verdict, in words and a sign as well as a color. */
export function Verdict({ result }: { result: Checked | undefined }) {
  if (!result) return null;
  const { sign, words } = VERDICTS[result.verdict];
  return (
    <p className="m-0" data-verdict={result.verdict}>
      <Chip tone={result.verdict} sign={sign}>
        {words}
        {result.form ? ". Right value, but not written the way asked" : ""}
      </Chip>
    </p>
  );
}

/** One line, cell, item or point, right or not. */
export function PartMark({ part, of }: { part: Part | undefined; of: string }) {
  if (!part) return null;
  const { sign, words } = PARTS[part];
  return (
    <Chip tone={part} sign={sign}>
      <span className="sr-only">{of}: </span>
      {words}
    </Chip>
  );
}
