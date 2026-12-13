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
  field.inlineShortcuts = Object.fromEntries(
    Object.entries(field.inlineShortcuts).filter(([keys]) => !DIFFERENTIALS.has(keys)),
  );
}
