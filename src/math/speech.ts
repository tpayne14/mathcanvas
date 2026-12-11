import { convertLatexToSpeakableText } from "mathlive";
import { systemRows } from "./systemRows";

/**
 * MathLive's speech rules read their settings from `globalThis.MathfieldElement`,
 * which the browser build defines when it loads. Outside a browser (tests, SSR)
 * there is none, so provide the defaults it would have had.
 */
function ensureSpeechSettings() {
  const g = globalThis as { MathfieldElement?: unknown };
  if (g.MathfieldElement) return;
  g.MathfieldElement = {
    textToSpeechRules: "mathlive",
    textToSpeechMarkup: "",
    textToSpeechRulesOptions: {},
    speechEngineRate: "100%",
  };
}

/**
 * MathLive's output is meant for a speech engine: SSML-style tags, letters in
 * quotes (a lowercase x comes out as 'X', a capital as 'capital A') and "pie"
 * for π. Turn it into plain words that read well on screen and aloud. A gap
 * before a full stop or comma is closed up, but not before a number like .5:
 * "equals.5" would be read as the end of a sentence, then "5".
 */
export function cleanSpeech(raw: string): string {
  return raw
    .replace(/<[^>]*>/g, " ")
    .replace(/'capital ([A-Z])'/g, "capital $1")
    .replace(/'([A-Za-z])'/g, (_, letter: string) => letter.toLowerCase())
    .replace(/'/g, "")
    .replace(/\bpie\b/g, "pi")
    .replace(/\s+([.,])(?!\d)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

const cache = new Map<string, string>();

/** How a piece of math is said out loud, e.g. "y=2x+1" becomes "y equals 2 x plus 1". */
export function speakLatex(latex: string): string {
  const key = latex.trim();
  if (!key) return "";
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  ensureSpeechSettings();
  let spoken: string;
  const rows = systemRows(key);
  if (rows && rows.length >= 2) {
    // A system: "system of 2 equations. First equation: …. Second equation: …."
    const ordinals = ["First", "Second", "Third", "Fourth"];
    const parts = rows.map(
      (row, i) => `${ordinals[i] ? `${ordinals[i]} equation` : `Equation ${i + 1}`}: ${speakLatex(row) || "empty"}`,
    );
    spoken = `system of ${rows.length} equations. ${parts.join(". ")}`;
    cache.set(key, spoken);
    return spoken;
  }
  try {
    // MathLive says nothing at all for ≠, and "vertical bar" for each side of an
    // absolute value. Said the way a student would say them (and can say them back to type them).
    const said = key.replace(/\\(?:neq?(?![a-zA-Z])|not\s*=)/g, "\\text{ is not equal to }");
    spoken = cleanSpeech(convertLatexToSpeakableText(said)).replace(
      /\b(?:left )?vertical bar (.+?) (?:right )?vertical bar\b/gi,
      "absolute value of $1 end absolute value",
    );
  } catch {
    spoken = key;
  }
  if (cache.size > 1000) cache.clear();
  cache.set(key, spoken);
  return spoken;
}
