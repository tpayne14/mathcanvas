/**
 * Voice input: hold the mic (or Shift + Space), speak, let go. What was said
 * goes where the student is working when they start talking:
 * - a math field being edited (a formula, a graph's function, the details
 *   panel): read as spoken math and typed in at the cursor ("x squared plus 3x"
 *   becomes x² + 3x). Nothing is saved until the field is finished, so the field
 *   is where it's checked and fixed.
 * - a text box being edited (on the board or in the sidebar): the words, at
 *   the cursor.
 * - a number box: the number said.
 * - anywhere else: the words go to the selected text, or a new text box.
 * Voice commands ("add equation…", "undo") come in a later round.
 */
import type { MathfieldElement } from "mathlive";
import { useEffect } from "react";
import { create } from "zustand";
import { announce } from "../a11y/announcer";
import { speakLatex } from "../math/speech";
import { useSettings } from "../settings/settings";
import { createListener, recognitionErrorMessage, speechInputSupported, type Listener } from "./recognition";
import { bestSpokenMath, spokenToLatex } from "./spokenMath";

export type VoiceStatus = "idle" | "starting" | "listening" | "finishing";

export interface VoiceResult {
  readonly kind: "math" | "text" | "error";
  /** What was heard, as words. */
  readonly heard: string;
  /** The math typed, for a math result. */
  readonly latex?: string;
  /** What happened, in a sentence. */
  readonly message: string;
}

export interface VoiceState {
  readonly status: VoiceStatus;
  /** Everything heard so far while listening. */
  readonly heard: string;
  /** What the last turn did, shown until the next one. */
  readonly result: VoiceResult | null;
}

export const useVoice = create<VoiceState>(() => ({ status: "idle", heard: "", result: null }));

/** Words said with no field open. Returns what it did, for the voice strip (it announces itself). */
export type BoardDictation = (words: string) => string;
let board: BoardDictation | null = null;

/** The app tells voice input where words go when no field is open. */
export function setBoardDictation(handler: BoardDictation | null) {
  board = handler;
}

type Target =
  | { kind: "math"; el: MathfieldElement }
  | { kind: "text"; el: HTMLTextAreaElement | HTMLInputElement }
  | { kind: "number"; el: HTMLInputElement }
  | { kind: "board" };

const TEXT_INPUTS = new Set(["text", "search", ""]);

function currentTarget(): Target {
  const el = document.activeElement;
  if (el?.tagName === "MATH-FIELD") return { kind: "math", el: el as MathfieldElement };
  if (el instanceof HTMLTextAreaElement && !el.readOnly && !el.disabled) return { kind: "text", el };
  if (el instanceof HTMLInputElement && !el.readOnly && !el.disabled) {
    if (TEXT_INPUTS.has(el.type)) return { kind: "text", el };
    if (el.type === "number") return { kind: "number", el };
  }
  return { kind: "board" };
}

/** Starts a sentence with a capital letter. */
export function capitalize(words: string): string {
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * The words to put in at the cursor of a text box holding `before` (the text
 * up to the cursor): a space if needed, and a capital at the start of a
 * sentence.
 */
export function wordsToInsert(before: string, words: string): string {
  const startsSentence = before.trim() === "" || /[.!?]\s*$/.test(before);
  const text = startsSentence ? capitalize(words) : words;
  return before && !/\s$/.test(before) ? ` ${text}` : text;
}

/** Tells the page a field changed, as typing would (React, Excalidraw and MathCanvas listen for this). */
function signalInput(el: Element) {
  el.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
}

function typeWords(el: HTMLTextAreaElement | HTMLInputElement, words: string) {
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? start;
  el.setRangeText(wordsToInsert(el.value.slice(0, start), words), start, end, "end");
  signalInput(el);
}

function typeMath(el: MathfieldElement, latex: string) {
  el.insert(latex, { insertionMode: "replaceSelection", selectionMode: "after", format: "latex" });
  signalInput(el);
}

interface Session {
  listener: Listener;
  target: Target;
  phrases: (readonly string[])[];
  error: string | null;
  stopped: boolean;
}
let session: Session | null = null;

function show(result: VoiceResult) {
  useVoice.setState({ status: "idle", heard: "", result });
}

function fail(heard: string, message: string) {
  show({ kind: "error", heard, message });
  announce(message, "assertive");
}

/** Puts what was said where the student was working. */
function deliver(target: Target, phrases: readonly (readonly string[])[]) {
  // One phrase keeps the recognizer's other guesses; several are joined best-first.
  const alternatives =
    phrases.length === 1
      ? phrases[0]!
      : [
          phrases
            .map((p) => p[0] ?? "")
            .join(" ")
            .trim(),
        ];
  const words = alternatives[0]?.trim() ?? "";
  if (!words) {
    fail("", "Didn't catch anything. Hold the mic button (or Shift + Space) while you speak.");
    return;
  }
  switch (target.kind) {
    case "math": {
      if (!target.el.isConnected) return fail(words, "The math field closed before you finished speaking.");
      const math = bestSpokenMath(alternatives);
      if (!math.ok)
        return fail(math.heard, `Couldn't read “${math.heard}” as math: ${math.error}. Try again, or type it.`);
      typeMath(target.el, math.latex);
      const message = `Typed ${speakLatex(math.latex)}`;
      show({ kind: "math", heard: math.heard, latex: math.latex, message });
      announce(message);
      return;
    }
    case "text": {
      if (!target.el.isConnected) return fail(words, "The text box closed before you finished speaking.");
      typeWords(target.el, words);
      show({ kind: "text", heard: words, message: "Typed into the text box" });
      announce(`Typed ${words}`);
      return;
    }
    case "number": {
      const math = spokenToLatex(words);
      const value = math.ok && /^-?\d+(\.\d+)?$/.test(math.latex) ? math.latex : null;
      if (value === null) return fail(words, `“${words}” isn't a number.`);
      // The native setter, so React sees the change as typing.
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(target.el, value);
      signalInput(target.el);
      show({ kind: "text", heard: words, message: `Typed ${value}` });
      announce(`Typed ${value}`);
      return;
    }
    case "board": {
      if (!board) return fail(words, "There's nowhere to put the words yet.");
      show({ kind: "text", heard: words, message: board(words) });
      return;
    }
  }
}

/** Starts listening, unless already listening. Where the words go is decided now. */
export function startVoice() {
  if (session || !speechInputSupported()) return;
  const target = currentTarget();
  const current: Session = {
    target,
    phrases: [],
    error: null,
    stopped: false,
    listener: null as unknown as Listener,
  };
  const listener = createListener({
    onStart: () => {
      if (session !== current) return;
      useVoice.setState({ status: current.stopped ? "finishing" : "listening" });
      if (!current.stopped) announce("Listening");
    },
    onHeard: (heard) => {
      if (session === current) useVoice.setState({ heard });
    },
    onPhrase: (alternatives) => {
      if (alternatives.length) current.phrases.push(alternatives);
    },
    onError: (code) => {
      current.error ??= code;
    },
    onEnd: () => {
      if (session !== current) return;
      session = null;
      const message = current.error ? recognitionErrorMessage(current.error) : null;
      if (message && !current.phrases.length) fail("", message);
      else if (current.error === "aborted" && !current.phrases.length) useVoice.setState({ status: "idle", heard: "" });
      else deliver(current.target, current.phrases);
    },
  });
  if (!listener) return;
  current.listener = listener;
  session = current;
  useVoice.setState({ status: "starting", heard: "", result: null });
  try {
    listener.start();
  } catch {
    session = null;
    fail("", "Voice input couldn't start. Try again in a moment.");
  }
}

/** Stops listening; what was said is then put in place. */
export function stopVoice() {
  if (!session || session.stopped) return;
  session.stopped = true;
  useVoice.setState({ status: "finishing" });
  session.listener.stop();
}

export function toggleVoice() {
  if (session) stopVoice();
  else startVoice();
}

export function isListening(): boolean {
  return session !== null && !session.stopped;
}

/**
 * Shift + Space: hold to talk (or press to start and again to stop, with
 * "Tap to start and stop the mic"). It works in text and math fields too, so
 * it never types a space; Settings can turn it off (WCAG 2.1.4).
 */
export function useVoiceShortcut() {
  const enabled = useSettings((s) => s.voiceShortcut);
  const tap = useSettings((s) => s.voiceTap);
  useEffect(() => {
    if (!enabled || !speechInputSupported()) return;
    let byKey = false;
    const isTalkKey = (e: KeyboardEvent) => e.code === "Space" && e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!isTalkKey(e)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat) return;
      if (tap) toggleVoice();
      else {
        byKey = true;
        startVoice();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (!byKey || (e.code !== "Space" && e.key !== "Shift")) return;
      byKey = false;
      if (e.code === "Space") {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
      stopVoice();
    };
    const onBlur = () => {
      if (byKey) {
        byKey = false;
        stopVoice();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
      window.removeEventListener("blur", onBlur);
    };
  }, [enabled, tap]);
}
