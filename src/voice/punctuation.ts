/**
 * Spoken punctuation in text (roadmap 2.6, Step M7): "period", "comma", "question mark", "exclamation mark" and
 * "new line" (or "new paragraph") said into a text box become the marks themselves, attached to the word before,
 * with a capital after a full stop, question mark, exclamation mark or new line.
 *
 * "Period" is also a word ("the period of the sine wave"), so it is a full stop only when it is the whole utterance,
 * or the last word and not after "the", "a", "its" and the like. Everything else here is not a word that is
 * written in math class.
 */

const SENTENCE_END = new Set([".", "?", "!", "\n", "\n\n"]);

/** Words a noun follows: "the period", "its period". */
const BEFORE_A_NOUN = new Set([
  "the",
  "a",
  "an",
  "its",
  "their",
  "this",
  "that",
  "each",
  "one",
  "same",
  "of",
  "per",
  "whose",
  "your",
  "my",
  "our",
  "his",
  "her",
  "what",
  "which",
  "find",
  "is",
  "has",
  "have",
  "and",
  "with",
  "no",
  "minimum",
  "maximum",
]);

/** What each spoken mark is, longest first so "new paragraph" is tried before "new". */
const MARKS: readonly [readonly string[], string][] = [
  [["question", "mark"], "?"],
  [["exclamation", "mark"], "!"],
  [["exclamation", "point"], "!"],
  [["new", "paragraph"], "\n\n"],
  [["new", "line"], "\n"],
  [["full", "stop"], "."],
  [["newline"], "\n"],
  [["comma"], ","],
  [["period"], "."],
];

const bare = (word: string) => word.toLowerCase().replace(/[.,!?]+$/, "");

/**
 * The words with each spoken mark replaced by the mark. `multiline` false (a one-line box): a new line becomes a
 * space. The result starts with the mark when the words do, with no space, for the caller to join to what is
 * already written.
 */
export function withSpokenPunctuation(words: string, multiline = true): string {
  const list = words.trim().split(/\s+/).filter(Boolean);
  let out = "";
  let capital = false;
  for (let i = 0; i < list.length;) {
    const mark = MARKS.find(([phrase, symbol]) => {
      if (!phrase.every((p, k) => bare(list[i + k] ?? "") === p)) return false;
      if (phrase[0] !== "period") return true;
      // "period": a full stop only at the very end, and not when a noun is meant.
      return i === list.length - 1 && (i === 0 || !BEFORE_A_NOUN.has(bare(list[i - 1]!))) && symbol === ".";
    });
    if (mark) {
      const [phrase, symbol] = mark;
      i += phrase.length;
      if (symbol.startsWith("\n")) {
        if (multiline) out = out.replace(/ +$/, "") + symbol;
        else out = out.replace(/ +$/, "") + " ";
        capital = true;
      } else {
        out = out.replace(/ +$/, "") + symbol;
        capital = SENTENCE_END.has(symbol);
      }
      continue;
    }
    const word = list[i]!;
    const text = capital ? word.charAt(0).toUpperCase() + word.slice(1) : word;
    capital = false;
    out += out === "" || /[\s\n]$/.test(out) ? text : ` ${text}`;
    i += 1;
  }
  return out;
}
