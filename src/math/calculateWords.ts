/**
 * A sum said aloud as text the calculator reads (roadmap 2.15, Track F step F3): "3 times 4" is "3×4", "the sine of
 * 30 degrees" is "sin 30", "5 factorial" is "5!". Says which angle was named, if one was.
 */
import type { Angle } from "./calculate";

const NUMBER_WORDS: Record<string, string> = Object.fromEntries(
  "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty"
    .split(" ")
    .map((w, i) => [w, String(i)]),
);

const PHRASES: readonly (readonly [RegExp, string])[] = [
  [/\b(?:the\s+)?square\s+root\s+of\b/g, "√"],
  [/\b(?:the\s+)?(?:sine|sign)\s+of\b/g, "sin"],
  [/\b(?:the\s+)?(?:cosine|co-sine)\s+of\b/g, "cos"],
  [/\b(?:the\s+)?tangent\s+of\b/g, "tan"],
  [/\b(?:the\s+)?(?:arc\s*sine|inverse\s+sine)\s+of\b/g, "asin"],
  [/\b(?:the\s+)?(?:arc\s*cosine|inverse\s+cosine)\s+of\b/g, "acos"],
  [/\b(?:the\s+)?(?:arc\s*tangent|inverse\s+tangent)\s+of\b/g, "atan"],
  [/\b(?:the\s+)?(?:natural\s+log|natural\s+logarithm|ln)\s+of\b/g, "ln"],
  [/\b(?:the\s+)?(?:log|logarithm)\s+of\b/g, "log"],
  [/\b(?:the\s+)?absolute\s+value\s+of\b/g, "abs"],
  [/\bto\s+the\s+power\s+of\b|\braised\s+to\s+the\b|\bto\s+the\b/g, "^"],
  [/\bsquared\b/g, "^2"],
  [/\bcubed\b/g, "^3"],
  [/\bfactorial\b/g, "!"],
  [/\bpercent\b/g, "%"],
  [/\bplus\b/g, "+"],
  [/\b(?:minus|negative|less)\b/g, "-"],
  [/\b(?:times|multiplied\s+by|x)\b/g, "×"],
  [/\b(?:divided\s+by|over)\b/g, "÷"],
  [/\bpoint\b/g, "."],
  [/\bpie?\b/g, "π"],
  [/\b(?:open|left)\s+(?:parenthesis|bracket)\b/g, "("],
  [/\b(?:close|right)\s+(?:parenthesis|bracket)\b/g, ")"],
  [/\b(?:the\s+)?last\s+answer\b|\banswer\b/g, "Ans"],
];

export function wordsToExpression(words: string): { expr: string; angle?: Angle } {
  let text = ` ${words.toLowerCase()} `.replace(/[?,]/g, " ");
  let angle: Angle | undefined;
  if (/\bradians?\b/.test(text)) angle = "radians";
  else if (/\bdegrees?\b/.test(text)) angle = "degrees";
  text = text.replace(/\b(?:in\s+)?(?:degrees?|radians?)\b/g, " ");
  for (const [pattern, to] of PHRASES) text = text.replace(pattern, ` ${to} `);
  text = text.replace(/%\s*of\b/g, "% ×");
  // "sine of pi over 2" is the sine of (pi over 2): a function takes everything up to a plus or a minus.
  text = text.replace(
    /(asin|acos|atan|sin|cos|tan|ln|log|abs|√)\s+([^+\-()]+)/g,
    (_all, fn: string, rest: string) => `${fn}(${rest.trim()}) `,
  );
  text = text.replace(/\b[a-z]+\b/g, (w) => NUMBER_WORDS[w] ?? w);
  // "3 point 5" came out as "3 . 5": close the gaps around the point and between digits said apart.
  text = text.replace(/(\d)\s*\.\s*(\d)/g, "$1.$2").replace(/(\d)\s+(?=\d)/g, "$1");
  return { expr: text.replace(/\s+/g, " ").trim(), ...(angle ? { angle } : {}) };
}
