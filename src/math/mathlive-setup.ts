/**
 * One-time MathLive configuration. Import this before using <math-field> or
 * rendering static math.
 *
 * - Fonts come from mathlive/fonts.css, bundled by Vite and served by this app,
 *   so MathLive is told not to fetch its own (fontsDirectory = null).
 * - No keypress sounds: SPEC section 7 says the app never starts audio by itself.
 * - MathLive gets our Compute Engine, so it never looks for one on a CDN.
 */
import { MathfieldElement } from "mathlive";
import "mathlive/fonts.css";
import "mathlive/static.css";
import { ce } from "./engine";
import { cleanAnnouncements } from "../ui/math/speech";
import { whereAmIKey } from "../ui/math/whereAmI";

MathfieldElement.fontsDirectory = null;
MathfieldElement.soundsDirectory = null;
MathfieldElement.plonkSound = null;
MathfieldElement.keypressSound = null;
MathfieldElement.computeEngine = ce;

const DIFFERENTIALS = new Set(["dx", "dy", "dt"]);

/**
 * Letters stay letters: MathLive turns a typed "dx", "dy" or "dt" into a
 * calculus differential, but in school algebra (y = dx + c) it's d times x.
 */
export function plainLetters(field: MathfieldElement): void {
  // Every math field is set up here, so each also gets plain words for what it says as the cursor moves (2.16).
  cleanAnnouncements(field);
  whereAmIKey(field);
  joinRelationSigns(field);
  plainBars(field);
  field.inlineShortcuts = Object.fromEntries(
    Object.entries(field.inlineShortcuts).filter(([keys]) => !DIFFERENTIALS.has(keys)),
  );
}

const PAIR = /([<>])=/g;
const signOf = (_: string, wedge: string) => (wedge === "<" ? "\\le " : "\\ge ");

/**
 * "<=" and ">=" become ≤ and ≥ however they arrive. MathLive's own shortcut only fires for key presses; a phone's
 * keyboard, a voice keyboard or a paste sends the characters as text, which would show as both signs, "<" and "=".
 * After any input the two characters are replaced by the one sign, and the cursor keeps its place.
 */
export function joinRelationSigns(field: MathfieldElement): void {
  field.addEventListener("input", () => {
    const latex = field.getValue("latex");
    if (!PAIR.test(latex)) return;
    PAIR.lastIndex = 0;
    const position = field.position;
    const joinedBefore = (field.getValue(0, position, "latex").match(PAIR) ?? []).length;
    field.setValue(latex.replace(PAIR, signOf), { silenceNotifications: true });
    field.position = position - joinedBefore;
  });
}

/**
 * The "|" key types one plain bar. MathLive's smart fence would make a pair with a child box between them, which is
 * hard to read; the student types both bars, and the pair is read as an absolute value when the function is parsed.
 */
export function plainBars(field: MathfieldElement): void {
  field.addEventListener(
    "keydown",
    (event) => {
      if (event.key !== "|" || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      field.insert("|", { format: "latex" });
    },
    true,
  );
}
