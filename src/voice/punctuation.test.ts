import { describe, expect, it } from "vitest";
import { wordsToInsert } from "./voice";
import { withSpokenPunctuation } from "./punctuation";

describe("spoken punctuation", () => {
  it.each([
    ["period", "."],
    ["comma", ","],
    ["question mark", "?"],
    ["exclamation mark", "!"],
    ["exclamation point", "!"],
    ["full stop", "."],
    ["new line", "\n"],
    ["newline", "\n"],
    ["new paragraph", "\n\n"],
    ["Question Mark", "?"],
  ])("“%s” alone is %j", (heard, text) => {
    expect(withSpokenPunctuation(heard)).toBe(text);
  });

  it.each([
    ["the slope is 2 period", "the slope is 2."],
    ["first comma then second", "first, then second"],
    ["what is the slope question mark", "what is the slope?"],
    ["x is 2 period so y is 4", "x is 2 period so y is 4"],
    ["x is 4 period new line then y is 5", "x is 4 period\nThen y is 5"],
    ["done period then go", "done period then go"],
    ["it works period", "it works."],
    ["well comma it works exclamation mark", "well, it works!"],
    ["end of that question mark and so on", "end of that? And so on"],
    ["a line new line b line", "a line\nB line"],
    ["first new paragraph second", "first\n\nSecond"],
  ])("“%s” is typed as %j", (heard, text) => {
    expect(withSpokenPunctuation(heard)).toBe(text);
  });

  it("keeps the word period when a noun is meant", () => {
    expect(withSpokenPunctuation("find the period")).toBe("find the period");
    expect(withSpokenPunctuation("the period of the wave is 2")).toBe("the period of the wave is 2");
    expect(withSpokenPunctuation("its period")).toBe("its period");
  });

  it("makes a new line a space in a one-line box", () => {
    expect(withSpokenPunctuation("first new line second", false)).toBe("first Second");
  });

  it("joins a mark to the words already written, and starts a sentence after one", () => {
    expect(wordsToInsert("The slope is 2", ",")).toBe(",");
    expect(wordsToInsert("The slope is 2", ".")).toBe(".");
    expect(wordsToInsert("The slope is 2.", "so y is 4")).toBe(" So y is 4");
    expect(wordsToInsert("The slope is 2\n", "so y is 4")).toBe("So y is 4");
    expect(wordsToInsert("The slope is 2", "\nThen")).toBe("\nThen");
  });
});
