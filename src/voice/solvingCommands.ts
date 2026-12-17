/**
 * Voice commands while solving an equation step by step: "hint", "check it",
 * "take it back", "undo", "read the steps", "done", or a step itself ("2x
 * equals 4"), which goes in the step box to be checked. Like the board's
 * commands, each is a whole utterance.
 *
 * In the step box itself, what's said is typed as math, as in any math field;
 * only "hint" (and the math field's own commands, like "done") are commands there.
 */
import { cleanUtterance, type Resolved } from "./commands";
import { splitRelation, type QuadraticMove } from "../math/solving";
import { spokenToLatex } from "./spokenMath";

/** "hint" said in the step box: sent to the box as this event, for the solving screen to give one. */
export const SOLVE_HINT_EVENT = "mathcanvas:solve-hint";

export type SolvingCommand =
  | { readonly kind: "done" | "undo" | "redo" | "read" | "stop" | "hint" | "check" | "takeBack" | "toStart" }
  /** A way of solving a quadratic ("factor", "complete the square"): the next line of it goes in the step box. */
  | { readonly kind: "move"; readonly move: QuadraticMove }
  /** "Substitute", on a system: the next line of solving it by substitution goes in the boxes. */
  | { readonly kind: "substitute" }
  /** "Eliminate": the next line of solving a system by elimination. */
  | { readonly kind: "eliminate" }
  /** "Multiply the first equation by 2": the system with that equation multiplied. */
  | { readonly kind: "scale"; readonly row: 0 | 1; readonly factor: number }
  /** "Add the equations" or "subtract the equations": the sum or difference written in place of the second. */
  | { readonly kind: "combine"; readonly how: "add" | "subtract" }
  /** A step said aloud, to put in the step box. */
  | { readonly kind: "step"; readonly latex: string };

const HINT_PHRASES = [
  "hint",
  "a hint",
  "give me a hint",
  "i need a hint",
  "can i have a hint",
  "can i get a hint",
  "another hint",
  "next hint",
  "more hint",
  "help",
  "help me",
  "i'm stuck",
  "im stuck",
  "show me",
  "show me the next step",
  "show me the step",
  "what's next",
  "whats next",
  "what do i do",
  "what do i do next",
];

const FIXED: [SolvingCommand, string[]][] = [
  [
    { kind: "move", move: "factor" },
    ["factor", "factor it", "factor this", "factor the equation", "factor the left side", "use factoring"],
  ],
  [
    { kind: "move", move: "completeSquare" },
    [
      "complete the square",
      "complete the square on this",
      "completing the square",
      "use completing the square",
      "complete it",
    ],
  ],
  [
    { kind: "move", move: "formula" },
    [
      "use the quadratic formula",
      "quadratic formula",
      "the quadratic formula",
      "use the formula",
      "apply the quadratic formula",
    ],
  ],
  [
    { kind: "move", move: "squareRoot" },
    [
      "square root both sides",
      "square root of both sides",
      "take the square root",
      "take the square root of both sides",
      "square root",
    ],
  ],
  [
    { kind: "substitute" },
    [
      "substitute",
      "substitute it",
      "substitution",
      "use substitution",
      "use substitution method",
      "substitute it in",
      "substitute into the other equation",
      "substitute into the second equation",
      "substitute into the first equation",
      "put it in the other equation",
    ],
  ],
  [
    { kind: "eliminate" },
    ["eliminate", "eliminate it", "elimination", "use elimination", "use the elimination method", "eliminate a letter"],
  ],
  [
    { kind: "combine", how: "add" },
    [
      "add the equations",
      "add equations",
      "add the two equations",
      "add the equations together",
      "add them",
      "add the equations up",
    ],
  ],
  [
    { kind: "combine", how: "subtract" },
    ["subtract the equations", "subtract equations", "subtract the two equations", "subtract them"],
  ],
  [
    { kind: "done" },
    [
      "done",
      "i'm done",
      "im done",
      "all done",
      "finished",
      "finish",
      "close",
      "exit",
      "close this",
      "stop solving",
      "stop step by step",
    ],
  ],
  [
    { kind: "check" },
    ["check", "check it", "check this", "check the step", "check my step", "is it right", "is that right"],
  ],
  [{ kind: "hint" }, HINT_PHRASES],
  [
    { kind: "takeBack" },
    [
      "take it back",
      "take back",
      "take back the last step",
      "take that back",
      "remove the last step",
      "delete the last step",
      "previous step",
      "the previous step",
      "go back a step",
      "go back one step",
      "back a step",
      "step back",
    ],
  ],
  [
    { kind: "toStart" },
    [
      "back to the start",
      "go back to the start",
      "go to the start",
      "start again",
      "start over",
      "take back all the steps",
    ],
  ],
  [{ kind: "undo" }, ["undo", "undo that", "undo it", "scratch that", "un do"]],
  [{ kind: "redo" }, ["redo", "redo that", "re do"]],
  [{ kind: "read" }, ["read", "read it", "read this", "read the steps", "read steps", "read it aloud", "read aloud"]],
  [{ kind: "stop" }, ["stop", "stop reading", "stop talking", "be quiet"]],
];

const PHRASES = new Map<string, SolvingCommand>();
for (const [command, phrases] of FIXED) for (const p of phrases) PHRASES.set(p, command);

function asPhrase(text: string): string {
  return cleanUtterance(text).toLowerCase().replace(/[’']/g, "'").replace(/[,;:]/g, "").replace(/\s+/g, " ").trim();
}

/** Whether what was said is asking for a hint (said in the step box, where anything else is math). */
export function isHintRequest(alternatives: readonly string[]): string | null {
  for (const heard of alternatives) if (HINT_PHRASES.includes(asPhrase(heard))) return heard;
  return null;
}

/** "Stop solving" said in the step box: sent to the box as this event, for the solving screen to close. */
export const SOLVE_CLOSE_EVENT = "mathcanvas:solve-close";

const CLOSE_PHRASES = ["stop solving", "close solving", "exit solving", "leave solving", "finish solving"];

/** Whether what was said asks to leave solving, said in the step box ("done" there checks the line, so it is not one). */
export function isCloseRequest(alternatives: readonly string[]): string | null {
  for (const heard of alternatives) if (CLOSE_PHRASES.includes(asPhrase(heard))) return heard;
  return null;
}

/** Math with an equals sign (or <, >, ≤, ≥, ≠) in it: a whole step, not part of one. */
export function isWholeStep(latex: string): boolean {
  return /=|<|>|\\(?:le|ge|ne|lt|gt)(?![a-zA-Z])|\\(?:leq|geq|neq)(?![a-zA-Z])/.test(latex);
}

const NUMBER_WORDS: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  half: 0.5,
  "a half": 0.5,
  "one half": 0.5,
};

/** A number said or typed: "2", "-3", "negative three", "minus 2", "a half". Null if it isn't one. */
function spokenNumber(text: string): number | null {
  const words = text.trim();
  const negative = /^(?:negative|minus)\s+/.test(words);
  const rest = words.replace(/^(?:negative|minus)\s+/, "").replace(/^[-−]/, "");
  const sign = negative || /^[-−]/.test(words) ? -1 : 1;
  if (/^\d+(?:\.\d+)?$/.test(rest)) return sign * Number(rest);
  const fraction = /^(\d+)\s*\/\s*(\d+)$/.exec(rest);
  if (fraction && Number(fraction[2]) !== 0) return (sign * Number(fraction[1])) / Number(fraction[2]);
  const word = NUMBER_WORDS[rest];
  return word === undefined ? null : sign * word;
}

const ROWS: Record<string, 0 | 1> = { first: 0, "1st": 0, one: 0, top: 0, second: 1, "2nd": 1, two: 1, bottom: 1 };

/** "Multiply the first equation by 2", "times equation two by negative 3". */
function scaleCommand(phrase: string): SolvingCommand | null {
  const m =
    /^(?:multiply|times)\s+(?:the\s+)?(first|second|1st|2nd|top|bottom|equation (?:one|two))(?:\s+equation)?\s+by\s+(.+)$/.exec(
      phrase,
    );
  if (!m) return null;
  const row = ROWS[m[1]!.replace(/^equation /, "")];
  const factor = spokenNumber(m[2]!);
  return row === undefined || factor === null ? null : { kind: "scale", row, factor };
}

/** What was said while solving step by step, away from the step box. Null if it's nothing it knows. */
export function solvingCommand(alternatives: readonly string[]): Resolved<SolvingCommand> | null {
  for (const heard of alternatives) {
    const command = PHRASES.get(asPhrase(heard)) ?? scaleCommand(asPhrase(heard));
    if (command) return { kind: "command", command, heard };
  }
  // Anything else that's math with an equals sign (or <, >) is a step.
  let failed: Resolved<SolvingCommand> | null = null;
  for (const heard of alternatives) {
    const math = spokenToLatex(cleanUtterance(heard));
    if (math.ok && isWholeStep(math.latex))
      return { kind: "command", command: { kind: "step", latex: math.latex }, heard };
    failed ??= {
      kind: "error",
      heard,
      message: "Say the next step, like “2x equals 4”, or “hint”, “check it”, “take it back” or “done”.",
    };
  }
  return failed;
}

/** What the big keyboard's step keys send to the solving field (Step M6): `detail.op` is a `SolveKey`. */
export const SOLVE_STEP_EVENT = "mathcanvas:solve-step";

export type BothSides = "add" | "subtract" | "multiply" | "divide";
/** A step key: do something to both sides with the number typed in the box, check the line, or (a suggestion) write the solver's next step. */
export type SolveKey = BothSides | "check" | "next";

export const BOTH_SIDES: readonly { op: BothSides; label: string; name: string }[] = [
  { op: "add", label: "Add to both sides", name: "Add to both sides" },
  { op: "subtract", label: "Subtract from both sides", name: "Subtract from both sides" },
  { op: "multiply", label: "Multiply both sides", name: "Multiply both sides" },
  { op: "divide", label: "Divide both sides", name: "Divide both sides" },
];

/** Whether a `+` or `-` stands outside every bracket, so the expression needs brackets before it is multiplied. */
function hasLooseSign(latex: string): boolean {
  let depth = 0;
  for (const ch of latex) {
    if (ch === "{" || ch === "(" || ch === "[") depth += 1;
    else if (ch === "}" || ch === ")" || ch === "]") depth -= 1;
    else if (depth === 0 && (ch === "+" || ch === "-")) return true;
  }
  return false;
}

const grouped = (latex: string) => (hasLooseSign(latex) ? String.raw`\left(${latex}\right)` : latex);

/**
 * The next line when the same thing is done to both sides of the last line: "x/2 = 3" with 2 and Multiply is
 * "(x/2) · 2 = 3 · 2". The student still checks it as any line. Null when the line has no relation or no number was given.
 */
export function bothSidesStep(op: BothSides, line: string, operand: string): string | null {
  const parts = splitRelation(line);
  const n = operand.trim();
  if (!parts || !n || !parts.left || !parts.right) return null;
  const apply = (side: string): string => {
    switch (op) {
      case "add":
        return `${side}+${grouped(n)}`;
      case "subtract":
        return `${side}-${grouped(n)}`;
      case "multiply":
        return String.raw`${grouped(side)}\cdot ${grouped(n)}`;
      case "divide":
        return String.raw`\frac{${side}}{${n}}`;
    }
  };
  return `${apply(parts.left)} ${parts.relation} ${apply(parts.right)}`;
}
