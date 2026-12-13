/**
 * "Where am I?" in a math field (roadmap 2.16, Track G step G2): says the part the cursor is in and the whole formula.
 * MathLive's own `speak` command makes the words; they are caught before it would speak them itself, made plain, and
 * given back to the caller to say through the app's own voice and live region.
 */
import { MathfieldElement } from "mathlive";
import type { MathfieldElement as Field } from "mathlive";
import { announce } from "../../a11y/announcer";
import { speak } from "../../audio/speech";
import { useSettings } from "../../settings/settings";
import { cleanSpeech } from "./speech";

type Scope = "group" | "parent" | "all" | "selection";

/** What MathLive says for one scope, as plain words ("" when it has nothing to say). */
export function speakScope(field: Field, scope: Scope): string {
  const hook = MathfieldElement.speakHook;
  const markup = MathfieldElement.textToSpeechMarkup;
  let caught = "";
  MathfieldElement.speakHook = (text: string) => {
    caught = text;
  };
  MathfieldElement.textToSpeechMarkup = "";
  try {
    field.executeCommand(["speak", scope, { withHighlighting: false }]);
  } finally {
    MathfieldElement.speakHook = hook;
    MathfieldElement.textToSpeechMarkup = markup;
  }
  return cleanSpeech(caught);
}

/** The sentence for where the cursor is: its part, then the whole formula. */
export function whereAmI(field: Field): string {
  const whole = speakScope(field, "all");
  if (!whole) return "The formula is empty";
  const group = speakScope(field, "group");
  const parent = speakScope(field, "parent");
  const part = [
    group && group !== whole && `You are in ${group}`,
    parent && parent !== group && parent !== whole && `inside ${parent}`,
  ]
    .filter(Boolean)
    .join(", ");
  return `${part ? `${part}. ` : ""}The whole formula: ${whole}`;
}

/** Says where the cursor is, through the live region and, as with a spoken command, the read-aloud voice. */
export function sayWhereAmI(field: Field): string {
  const where = whereAmI(field);
  announce(where, "assertive");
  const { speechRate, voiceURI } = useSettings.getState();
  speak(where, { rate: speechRate, voiceURI });
  return where;
}

const keyed = new WeakSet<Field>();

/** Alt + W in a math field asks where the cursor is. Safe to call more than once for the same field. */
export function whereAmIKey(field: Field): void {
  if (keyed.has(field)) return;
  keyed.add(field);
  field.addEventListener(
    "keydown",
    (e) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.code === "KeyW") {
        e.preventDefault();
        e.stopPropagation();
        sayWhereAmI(field);
      }
    },
    true,
  );
}
