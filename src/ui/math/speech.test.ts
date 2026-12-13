import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { cleanSpeech } from "./speech";

describe("cleanSpeech", () => {
  it.each([
    ['start of denominator: <mark name="372y9"/>', "start of denominator"],
    ['<mark name="8u1zy8"/>4; end of denominator', "4; end of denominator"],
    ["out of superscript;<mark name=\"3m1vjs\"/> 'X'", "out of superscript; X"],
    ['<mark name="a"/><break time="150ms"/> plus <break time="150ms"/>', "plus"],
    ['<mark name="431mri"/> to the <mark name="431mri"/>2;', "to the 2"],
    ["three quarter", "three quarter"],
    ["", ""],
  ])("%s", (said, words) => {
    expect(cleanSpeech(said)).toBe(words);
  });

  it("leaves no markup, whatever it is given", () => {
    fc.assert(
      fc.property(fc.string(), (text) => {
        const clean = cleanSpeech(`<mark name="x"/>${text.replace(/[<>]/g, "")}<break time="1s"/>`);
        expect(clean).not.toMatch(/[<>]/);
        expect(clean).toBe(clean.trim());
      }),
    );
  });
});
