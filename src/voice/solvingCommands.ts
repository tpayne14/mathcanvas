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
import type { QuadraticMove } from "../math/solving";
import { spokenToLatex } from "./spokenMath";

/** "hint" said in the step box: sent to the box as this event, for the solving screen to give one. */
export const SOLVE_HINT_EVENT = "mathcanvas:solve-hint";

export type SolvingCommand =
  | { readonly kind: "done" | "undo" | "redo" | "read" | "stop" | "hint" | "check" | "takeBack" }
  /** A way of solving a quadratic ("factor", "complete the square"): the next line of it goes in the step box. */
  | { readonly kind: "move"; readonly move: QuadraticMove }
  /** "Substitute", on a system: the next line of solving it by substitution goes in the boxes. */
  | { readonly kind: "substitute" }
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
    { kind: "done" },
    ["done", "i'm done", "im done", "all done", "finished", "finish", "close", "exit", "close this", "stop solving"],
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

/** Math with an equals sign (or <, >, ≤, ≥, ≠) in it: a whole step, not part of one. */
export function isWholeStep(latex: string): boolean {
  return /=|<|>|\\(?:le|ge|ne|lt|gt)(?![a-zA-Z])|\\(?:leq|geq|neq)(?![a-zA-Z])/.test(latex);
}

/** What was said while solving step by step, away from the step box. Null if it's nothing it knows. */
export function solvingCommand(alternatives: readonly string[]): Resolved<SolvingCommand> | null {
  for (const heard of alternatives) {
    const command = PHRASES.get(asPhrase(heard));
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
