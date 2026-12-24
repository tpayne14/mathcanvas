/** A question as it prints (print.ts), for a page of questions: the form an assignment can also be made as. */
import type { Question } from "../../../../shared/questions";
import { Words } from "./parts";
import { printLines } from "./print";

const STEPS = Array.from({ length: 11 }, (_, i) => i * 20);
const GRID = STEPS.map((s) => `M${s} 0V200M0 ${s}H200`).join("");

export function Printed({ question }: { question: Question }) {
  return (
    <div className="flex flex-col gap-(--mc-size-gap) [overflow-wrap:anywhere]">
      {printLines(question).map((line, i) =>
        "grid" in line ? (
          <svg key={i} viewBox="-1 -1 202 202" width={200} height={200} className="max-w-full" role="img">
            <title>A blank grid to plot on</title>
            <path d={GRID} stroke="currentColor" strokeWidth={0.5} fill="none" />
          </svg>
        ) : (
          <p key={i} className={`m-0 whitespace-pre-wrap ${line.bold ? "font-bold" : ""}`}>
            <Words text={line.text} />
          </p>
        ),
      )}
    </div>
  );
}
