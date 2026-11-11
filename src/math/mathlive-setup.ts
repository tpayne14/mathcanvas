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

MathfieldElement.fontsDirectory = null;
MathfieldElement.soundsDirectory = null;
MathfieldElement.plonkSound = null;
MathfieldElement.keypressSound = null;
MathfieldElement.computeEngine = ce;
