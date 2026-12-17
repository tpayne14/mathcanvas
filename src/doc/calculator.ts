/**
 * The scientific calculator on the board (roadmap 2.15, Track F step F2): its size, how it is described aloud, and
 * what it keeps. The sums are done by `src/math/calculate.ts`; the keys (step F3) change `input` and `lines`.
 */
import { calculate, formatResult, speakExpression, speakResult, type Angle } from "../math/calculate";
import type { Calculator, CalculatorLine } from "./types";

export const DEFAULT_CALCULATOR_UNIT = 28;
/** How many finished lines it keeps; the oldest are dropped. */
export const CALCULATOR_MAX_LINES = 30;
/** How many of them the board shows above the line being typed. */
export const CALCULATOR_SHOWN_LINES = 4;

/** Its box on the board, in board units, from its unit (the height of a line of its display). */
export function calculatorSize(unit: number): { width: number; height: number } {
  return { width: unit * 11, height: unit * (CALCULATOR_SHOWN_LINES + 2) };
}

export const ANGLE_NAMES: Record<Angle, string> = { degrees: "degrees", radians: "radians" };

/** One finished line said in words: "3 times 4 equals 12". */
export function speakLine(line: CalculatorLine): string {
  return `${speakExpression(line.expr)} equals ${speakResult(line.result)}`;
}

/** "Calculator, 3 lines, last: 3 times 4 equals 12, in degrees" (what is being typed is said too). */
export function describeCalculator(obj: Calculator): string {
  const count = obj.lines.length;
  const last = obj.lines[count - 1];
  const parts = [
    `Calculator, ${count === 0 ? "no lines yet" : count === 1 ? "1 line" : `${count} lines`}`,
    last ? `last: ${speakLine(last)}` : "",
    obj.input ? `typing: ${speakExpression(obj.input)}` : "",
    `in ${ANGLE_NAMES[obj.angle]}`,
  ];
  return parts.filter(Boolean).join(", ");
}

/** The last result, for `Ans`, as a number (0 before there is one). */
export function lastAnswer(obj: Pick<Calculator, "lines" | "angle">): number {
  const last = obj.lines[obj.lines.length - 1];
  if (!last) return 0;
  const r = calculate(last.result.replace(/e(-?\d+)$/, "*10^($1)"), { angle: obj.angle });
  return r.ok ? r.value : 0;
}

/** What a sum shows as it is typed: its answer, or nothing while it is half written. */
export function previewOf(calc: Pick<Calculator, "angle" | "lines">, text: string): string {
  const typed = text.trim();
  if (!typed) return "";
  const open = [...typed].filter((c) => c === "(").length - [...typed].filter((c) => c === ")").length;
  const r = calculate(open > 0 ? typed + ")".repeat(open) : typed, { angle: calc.angle, ans: lastAnswer(calc) });
  return r.ok ? `= ${formatResult(r.value).replace("-", "−")}` : "";
}
