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
 * A voice command ("add equation", "undo", "done") is a whole utterance that
 * fits one of the patterns in commands.ts; it's checked for first, unless
 * Settings turns voice commands off.
 */
import type { MathfieldElement, Selector } from "mathlive";
import { useEffect } from "react";
import { create } from "zustand";
import { announce } from "../a11y/announcer";
import { speak, stopSpeaking } from "../audio/speech";
import { speakLatex } from "../math/speech";
import { chooseSuggestion } from "../ui/math/prediction";
import { useSettings } from "../settings/settings";
import type { BoardOutcome } from "./boardCommands";
import {
  boardCommand,
  fieldCommand,
  withoutMathVerb,
  type BoardCommand,
  type CursorMove,
  type FieldCommand,
} from "./commands";
import { nextTermStop, previousTermStop } from "./cursor";
import { whereAmI } from "../ui/math/whereAmI";
import { withSpokenPunctuation } from "./punctuation";
import { microphoneSupported, openMicrophone, QUIET_LEVEL, quietAdvice, type Microphone } from "./microphone";
import {
  createRecognizer,
  recognitionErrorMessage,
  recognizerTakesTrack,
  speechInputSupported,
  stopHandingTrack,
  type SpeechRecognizer,
} from "./recognition";
import { isCloseRequest, isHintRequest, isWholeStep, SOLVE_CLOSE_EVENT, SOLVE_HINT_EVENT } from "./solvingCommands";
import { bestSpokenMath, spokenToLatex } from "./spokenMath";
import { runGridVoice } from "./gridVoice";

export type VoiceStatus = "idle" | "starting" | "listening" | "finishing";

export interface VoiceResult {
  readonly kind: "math" | "text" | "command" | "error";
  /** What was heard, as words. */
  readonly heard: string;
  /** The math typed, for a math result. */
  readonly latex?: string;
  /** What happened, in a sentence. */
  readonly message: string;
  /** When it was shown (Date.now()), so it fades away on time however often the strip showing it is drawn. */
  readonly at?: number;
}

export interface VoiceState {
  readonly status: VoiceStatus;
  /** Everything heard so far while listening. */
  readonly heard: string;
  /** What the last turn did, shown until the next one. */
  readonly result: VoiceResult | null;
  /** MathCanvas opened the microphone itself, so how loud it is can be shown (`micLevel`). */
  readonly metered: boolean;
  /**
   * Whether the browser takes the microphone MathCanvas opens, so Settings'
   * microphone and sensitivity apply. Null until the mic is first used.
   */
  readonly tunedMic: boolean | null;
}

export const useVoice = create<VoiceState>(() => ({
  status: "idle",
  heard: "",
  result: null,
  metered: false,
  tunedMic: null,
}));

/** Words said with no field open. Returns what it did, for the voice strip (it announces itself). */
export type BoardDictation = (words: string) => string;
let board: BoardDictation | null = null;

/** The app tells voice input where words go when no field is open. */
export function setBoardDictation(handler: BoardDictation | null) {
  board = handler;
}

/** Carries out a command said with no field open. */
export type BoardCommands = (command: BoardCommand) => BoardOutcome;
let boardCommands: BoardCommands | null = null;

/** The app tells voice input how to carry out commands on the board. */
export function setBoardCommands(handler: BoardCommands | null) {
  boardCommands = handler;
}

/**
 * Runs a command the student typed (the command box) through the same path as one said aloud: the same
 * parser, the same runner and the same announcement (no "Heard" strip, since nothing was heard). `command` is given
 * when the box already chose one (a suggestion); otherwise `text` is read as a command. Returns whether it ran.
 */
export function runTypedCommand(text: string, command?: BoardCommand): boolean {
  if (!boardCommands) return false;
  let chosen = command;
  // Something covers the board (solving a line at a time): what's typed is its command first, as when said. A
  // board command typed meanwhile still works, so its failure is only told when the board has no such command.
  const modeOutcome = !chosen && modeCommands ? modeCommands([text]) : null;
  if (modeOutcome?.ok) {
    if (modeOutcome.announce) announce(modeOutcome.message);
    return true;
  }
  if (!chosen) {
    // Grid math's own phrases ("swap 2x and 7", "new line" while writing in a block) before the board's.
    const grid = runGridVoice([text], "typed");
    if (grid) {
      if (!grid.ok) fail(grid.heard ?? text, grid.message);
      else announce(grid.message);
      return true;
    }
    const parsed = boardCommand([text]);
    if (!parsed) {
      if (!modeOutcome) return false;
      fail(text, modeOutcome.message);
      return true;
    }
    if (parsed.kind === "error") {
      fail(parsed.heard, parsed.message);
      return true;
    }
    chosen = parsed.command;
  }
  const outcome = boardCommands(chosen);
  if (!outcome.ok) {
    fail(text, outcome.message);
    return true;
  }
  lastCommandMath = outcome.latex ?? null;
  // Typed, or chosen with a button: nothing was heard, so no "Heard …" strip. A failure still says why (above).
  if (outcome.announce) announce(outcome.message);
  return true;
}

/**
 * Carries out what was said while something covers the board (Interactive
 * graphing): its own commands instead of the board's. Null: it wasn't one.
 */
export type ModeCommands = (alternatives: readonly string[]) => (BoardOutcome & { heard?: string }) | null;
let modeCommands: ModeCommands | null = null;
let modeFallsBack = false;

/**
 * Interactive graphing takes what's said while it's open, and gives it back when it closes. With `fallsBack`, what
 * the mode doesn't know goes to the board's commands, as typed commands do (the tile mode: its tile commands, and
 * "select equation 1" to leave it).
 */
export function setModeCommands(handler: ModeCommands | null, fallsBack = false) {
  modeCommands = handler;
  modeFallsBack = Boolean(handler) && fallsBack;
}

type Target =
  | { kind: "math"; el: MathfieldElement }
  | { kind: "text"; el: HTMLTextAreaElement | HTMLInputElement }
  | { kind: "number"; el: HTMLInputElement }
  | { kind: "board" };

const TEXT_INPUTS = new Set(["text", "search", ""]);

/**
 * Where the words go. The command box is not a place for words: it is the other way of giving a command, so
 * said from inside it they are run as commands, the same as with the voice shortcut from the board.
 */
export function currentTarget(): Target {
  const el = document.activeElement;
  if (el instanceof HTMLElement && el.closest("[data-command-input]")) return { kind: "board" };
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
  const startsSentence = before.trim() === "" || /[.!?]\s*$/.test(before) || /\n\s*$/.test(before);
  const text = startsSentence ? capitalize(words) : words;
  // A spoken mark ("comma") is joined to the word before it.
  return before && !/\s$/.test(before) && !/^[.,?!\n]/.test(text) ? ` ${text}` : text;
}

/** Tells the page a field changed, as typing would (React, Excalidraw and MathCanvas listen for this). */
function signalInput(el: Element) {
  el.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
}

/**
 * Graph editors listen for this to add a function as a new row (detail: its
 * LaTeX), for "plot …" said while one is open.
 */
export const ADD_FUNCTION_EVENT = "mathcanvas:add-function";

/**
 * Math a voice command put in a field as it opened ("plot y equals x squared"),
 * which the field's own undo doesn't know about, so "scratch that" can clear it.
 */
let lastCommandMath: string | null = null;
/** The field whose command math "scratch that" cleared. */
let clearedCommandMath: MathfieldElement | null = null;

/** The words voice input last typed into a text box, so "scratch that" can take them back. */
let lastTyped: { el: HTMLTextAreaElement | HTMLInputElement; start: number; text: string } | null = null;

function typeWords(el: HTMLTextAreaElement | HTMLInputElement, words: string) {
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? start;
  const text = wordsToInsert(el.value.slice(0, start), words);
  el.setRangeText(text, start, end, "end");
  lastTyped = { el, start, text };
  signalInput(el);
}

function typeMath(el: MathfieldElement, latex: string) {
  el.insert(latex, { insertionMode: "replaceSelection", selectionMode: "after", format: "latex" });
  signalInput(el);
}

function readAloud(text: string) {
  const { speechRate, voiceURI } = useSettings.getState();
  speak(text, { rate: speechRate, voiceURI });
}

/** A command said in a math field. Returns what it did, or an error. */
function runMathFieldCommand(el: MathfieldElement, command: FieldCommand): { ok: boolean; message: string } {
  switch (command.kind) {
    case "done": {
      // As if Enter were pressed: each kind of math field finishes its own way on Enter.
      const enter = new KeyboardEvent("keydown", {
        key: "Enter",
        code: "Enter",
        bubbles: true,
        cancelable: true,
        composed: true,
      });
      // A field that doesn't take Enter itself (the details panel's) finishes on "change".
      if (el.dispatchEvent(enter)) el.dispatchEvent(new Event("change", { bubbles: true }));
      return { ok: true, message: "Finished" };
    }
    case "undo": {
      const before = el.value;
      // Once a command's math is taken back, the field's own history would only bring it back again.
      if (!before && clearedCommandMath === el) return { ok: false, message: "Nothing to take back in this field." };
      el.executeCommand("undo");
      // Math a command opened the field with isn't in the field's own history.
      if (el.value === before && before && before === lastCommandMath) {
        el.executeCommand("deleteAll");
        clearedCommandMath = el;
      }
      if (el.value === before) return { ok: false, message: "Nothing to take back in this field." };
      lastCommandMath = null;
      signalInput(el);
      return { ok: true, message: el.value ? `Took it back: now ${speakLatex(el.value)}` : "Took it back: empty" };
    }
    case "redo": {
      const before = el.value;
      el.executeCommand("redo");
      if (el.value === before) return { ok: false, message: "Nothing to redo in this field." };
      signalInput(el);
      return { ok: true, message: `Put it back: ${speakLatex(el.value)}` };
    }
    case "clear":
      el.executeCommand("deleteAll");
      signalInput(el);
      return { ok: true, message: "Cleared the field" };
    case "backspace":
      el.executeCommand("deleteBackward");
      signalInput(el);
      return { ok: true, message: "Deleted one" };
    case "read": {
      const spoken = speakLatex(el.value);
      readAloud(spoken || "The field is empty.");
      return { ok: true, message: spoken ? `Reading ${spoken}` : "The field is empty" };
    }
    case "stopReading":
      stopSpeaking();
      return { ok: true, message: "Stopped reading" };
    case "whereAmI": {
      const where = whereAmI(el);
      readAloud(where);
      return { ok: true, message: where };
    }
    case "move":
      return moveCursor(el, command.how);
    case "choose": {
      const done = chooseSuggestion(command.n, el);
      if (done.ok) signalInput(el);
      return done;
    }
  }
}

/** What each way of moving the cursor does in MathLive, and what it says. */
const CURSOR_MOVES: Record<CursorMove, { command?: Selector; message: string }> = {
  left: { command: "moveToPreviousChar", message: "Moved left" },
  right: { command: "moveToNextChar", message: "Moved right" },
  nextTerm: { message: "Moved to the next term" },
  previousTerm: { message: "Moved to the previous term" },
  outOfParent: { command: "moveAfterParent", message: "Moved out" },
  start: { command: "moveToMathfieldStart", message: "Moved to the start" },
  end: { command: "moveToMathfieldEnd", message: "Moved to the end" },
};

/** Moves the cursor in a math field. The cursor only moves, so nothing is changed or typed. */
function moveCursor(el: MathfieldElement, how: CursorMove): { ok: boolean; message: string } {
  if (how === "nextTerm" || how === "previousTerm") {
    const atoms = Array.from({ length: el.lastOffset + 1 }, (_, i) => (i === 0 ? "" : el.getValue(i - 1, i, "latex")));
    const stop = (how === "nextTerm" ? nextTermStop : previousTermStop)(atoms, el.position);
    if (stop === null) {
      return { ok: false, message: how === "nextTerm" ? "The cursor is at the end." : "The cursor is at the start." };
    }
    el.position = stop;
    return { ok: true, message: CURSOR_MOVES[how].message };
  }
  const { command, message } = CURSOR_MOVES[how];
  const before = `${el.position}|${el.selection.ranges.map((r) => r.join(",")).join(";")}`;
  el.executeCommand(command!);
  const after = `${el.position}|${el.selection.ranges.map((r) => r.join(",")).join(";")}`;
  if (before === after) {
    return {
      ok: false,
      message:
        how === "outOfParent"
          ? "The cursor isn't inside a fraction, exponent or root."
          : "The cursor can't go further.",
    };
  }
  return { ok: true, message };
}

/** A command said in a text box: take back the words just said, or stop reading. */
function runTextFieldCommand(
  el: HTMLTextAreaElement | HTMLInputElement,
  command: FieldCommand,
): { ok: boolean; message: string } {
  if (command.kind === "stopReading") {
    stopSpeaking();
    return { ok: true, message: "Stopped reading" };
  }
  const last = lastTyped;
  if (!last || last.el !== el || el.value.slice(last.start, last.start + last.text.length) !== last.text) {
    return { ok: false, message: "There are no words just said here to take back." };
  }
  el.setRangeText("", last.start, last.start + last.text.length, "end");
  lastTyped = null;
  signalInput(el);
  return { ok: true, message: `Took back “${last.text.trim()}”` };
}

interface Session {
  listener: SpeechRecognizer;
  target: Target;
  phrases: (readonly string[])[];
  error: string | null;
  stopped: boolean;
  /** The recognizer has been started (it may still be waiting for the microphone). */
  started: boolean;
  /** The microphone MathCanvas opened and handed to the recognizer, if any. */
  mic: Microphone | null;
  /** When the recognizer said to speak. */
  listeningSince: number | null;
  /** How long the student held the mic after that, once they let go. */
  listenedFor: number | null;
}
let session: Session | null = null;

function show(result: VoiceResult) {
  useVoice.setState({ status: "idle", heard: "", result: { ...result, at: Date.now() } });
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
  const commands = useSettings.getState().voiceCommands;
  switch (target.kind) {
    case "math": {
      if (!target.el.isConnected) return fail(words, "The math field closed before you finished speaking.");
      // Solving step by step, "hint" in the step box asks for one.
      const hint = commands && target.el.closest("[data-solve-steps]") ? isHintRequest(alternatives) : null;
      if (hint) {
        target.el.dispatchEvent(new CustomEvent(SOLVE_HINT_EVENT));
        show({ kind: "command", heard: hint, message: "Hint" });
        return;
      }
      const close = commands && target.el.closest("[data-solve-steps]") ? isCloseRequest(alternatives) : null;
      if (close) {
        target.el.dispatchEvent(new CustomEvent(SOLVE_CLOSE_EVENT));
        show({ kind: "command", heard: close, message: "Stopped solving" });
        return;
      }
      // Writing in a block of grid math: its own commands ("new line", "move 3 to the end") first.
      const grid = commands && target.el.closest(".mc-grid-editor") ? runGridVoice(alternatives, "math") : null;
      if (grid) {
        if (!grid.ok) return fail(grid.heard ?? words, grid.message);
        show({ kind: "command", heard: grid.heard ?? words, message: grid.message });
        announce(grid.message);
        return;
      }
      const command = commands ? fieldCommand(alternatives, "math") : null;
      if (command?.kind === "command") {
        const done = runMathFieldCommand(target.el, command.command);
        if (!done.ok) return fail(command.heard, done.message);
        show({ kind: "command", heard: command.heard, message: done.message });
        // "done" is followed by the change itself being announced.
        if (command.command.kind !== "done" && command.command.kind !== "read") announce(done.message);
        return;
      }
      let math = bestSpokenMath(alternatives);
      // "plot y equals x squared" in a math field: the math is what's wanted.
      let plotted = false;
      if (!math.ok && commands) {
        const bare = alternatives.map(withoutMathVerb).filter((a): a is string => a !== null);
        const retry = bare.length ? bestSpokenMath(bare) : null;
        if (retry?.ok) [math, plotted] = [retry, true];
      }
      if (!math.ok)
        return fail(math.heard, `Couldn't read “${math.heard}” as math: ${math.error}. Try again, or type it.`);
      // In a graph's editor, "plot …" with this function already written adds another.
      const editor = plotted && target.el.value.trim() ? target.el.closest("[data-graph-edit]") : null;
      if (editor) {
        editor.dispatchEvent(new CustomEvent(ADD_FUNCTION_EVENT, { detail: math.latex }));
        lastCommandMath = math.latex;
        const message = `Added ${speakLatex(math.latex)} as a new function. Check it, then say “done” or press Enter.`;
        show({ kind: "command", heard: math.heard, message });
        announce(message);
        return;
      }
      // Solving step by step, a whole step said aloud takes the place of the one in the box.
      if (target.el.closest("[data-solve-steps]") && isWholeStep(math.latex)) target.el.executeCommand("deleteAll");
      typeMath(target.el, math.latex);
      const message = `Typed ${speakLatex(math.latex)}`;
      show({ kind: "math", heard: math.heard, latex: math.latex, message });
      announce(message);
      return;
    }
    case "text": {
      if (!target.el.isConnected) return fail(words, "The text box closed before you finished speaking.");
      const command = commands ? fieldCommand(alternatives, "text") : null;
      if (command?.kind === "command") {
        const done = runTextFieldCommand(target.el, command.command);
        if (!done.ok) return fail(command.heard, done.message);
        show({ kind: "command", heard: command.heard, message: done.message });
        announce(done.message);
        return;
      }
      // "comma", "period", "question mark" and "new line" are typed as the marks (one-line boxes get a space for a new line).
      const typed = commands ? withSpokenPunctuation(words, target.el instanceof HTMLTextAreaElement) : words;
      typeWords(target.el, typed);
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
      // A mode that lets the board's commands through (the tile mode) is tried first, then the board.
      const modeOutcome = modeCommands && commands ? modeCommands(alternatives) : null;
      if (modeCommands && !(modeFallsBack && !modeOutcome)) {
        if (!commands)
          return fail(words, "Voice commands are turned off in Settings, so there's nowhere to put words.");
        const outcome = modeOutcome;
        if (!outcome)
          return fail(
            words,
            "Say something like “add a closed point at 2, 3”, “add a line through 0, 2 and 2, 4”, “shade above the line” or “done”.",
          );
        const heard = outcome.heard ?? words;
        if (!outcome.ok) return fail(heard, outcome.message);
        lastCommandMath = null;
        show({ kind: "command", heard, message: outcome.message });
        if (outcome.announce) announce(outcome.message);
        return;
      }
      // A block of grid math being written in, picked up from or selected, or the Grid math tool: it takes its own
      // commands and a dictated sum (and opens or continues its block), as the tile mode takes its own.
      const grid = commands ? runGridVoice(alternatives, "board") : null;
      if (grid) {
        if (!grid.ok) return fail(grid.heard ?? words, grid.message);
        show({ kind: "command", heard: grid.heard ?? words, message: grid.message });
        announce(grid.message);
        return;
      }
      const command = commands && boardCommands ? boardCommand(alternatives) : null;
      if (command?.kind === "error") return fail(command.heard, command.message);
      if (command && boardCommands) {
        const outcome = boardCommands(command.command);
        if (!outcome.ok) return fail(command.heard, outcome.message);
        lastCommandMath = outcome.latex ?? null;
        show({ kind: "command", heard: command.heard, latex: outcome.latex, message: outcome.message });
        if (outcome.announce) announce(outcome.message);
        return;
      }
      // Words can't go on the board while a dialog covers it.
      if (document.querySelector("dialog[open]"))
        return fail(words, "Close the open dialog first, or click into one of its boxes to type there.");
      if (!board) return fail(words, "There's nowhere to put the words yet.");
      // Spoken marks ("comma", "period", "new line") are typed as the marks, in the selected text or a new one.
      show({ kind: "text", heard: words, message: board(commands ? withSpokenPunctuation(words) : words) });
      return;
    }
  }
}

/**
 * Errors that say nothing about the microphone the recognizer was handed.
 * After any other, with nothing heard, the browser's own microphone is used.
 */
const NOT_THE_MICROPHONE = new Set(["aborted", "no-speech", "not-allowed", "network", "language-not-supported"]);

/** Held for less than this, a silent turn was a slip, not a quiet voice. */
const QUIET_AFTER_MS = 1000;

/** Starts listening, unless already listening. Where the words go is decided now. */
export function startVoice() {
  if (session || !speechInputSupported()) return;
  const target = currentTarget();
  const current: Session = {
    target,
    phrases: [],
    error: null,
    stopped: false,
    started: false,
    mic: null,
    listeningSince: null,
    listenedFor: null,
    listener: null as unknown as SpeechRecognizer,
  };
  const listener = createRecognizer({
    onStart: () => {
      if (session !== current) return;
      current.listeningSince = performance.now();
      useVoice.setState({ status: current.stopped ? "finishing" : "listening" });
      if (!current.stopped) announce("Listening");
    },
    onHeard: (heard) => {
      if (session === current) useVoice.setState({ heard });
    },
    onResult: (alternatives) => {
      if (alternatives.length) current.phrases.push(alternatives.map((a) => a.transcript));
    },
    onError: (code) => {
      current.error ??= code;
    },
    onEnd: () => {
      const mic = current.mic;
      mic?.close();
      if (session !== current) return;
      session = null;
      useVoice.setState({ metered: false });
      const said = current.phrases.length > 0;
      if (mic && !said && current.error && !NOT_THE_MICROPHONE.has(current.error)) {
        // The recognizer couldn't listen to the microphone it was handed.
        stopHandingTrack();
        useVoice.setState({ tunedMic: false });
        return fail(
          "",
          "Voice input had trouble with the microphone. Try again: it will use the browser's own microphone.",
        );
      }
      const listened = current.listenedFor ?? (current.listeningSince ? performance.now() - current.listeningSince : 0);
      if (mic && !said && (!current.error || current.error === "no-speech") && listened >= QUIET_AFTER_MS) {
        if (mic.loudest() < QUIET_LEVEL) return fail("", quietAdvice(useSettings.getState().micSensitivity));
      }
      const message = current.error ? recognitionErrorMessage(current.error) : null;
      if (message && !said) fail("", message);
      else if (current.error === "aborted" && !said) useVoice.setState({ status: "idle", heard: "" });
      else deliver(current.target, current.phrases);
    },
  });
  if (!listener) return;
  current.listener = listener;
  session = current;
  useVoice.setState({ status: "starting", heard: "", result: null, metered: false });
  let handOver = false;
  try {
    if (!microphoneSupported()) listener.start();
    else handOver = !listener.startUnlessTakesTrack();
  } catch {
    session = null;
    fail("", "Voice input couldn't start. Try again in a moment.");
    return;
  }
  useVoice.setState({ tunedMic: recognizerTakesTrack() });
  if (!handOver) {
    current.started = true;
    return;
  }
  const { micDeviceId, micSensitivity } = useSettings.getState();
  openMicrophone({ deviceId: micDeviceId, sensitivity: micSensitivity }).then(
    (mic) => begin(current, mic),
    // The recognizer tries the browser's own microphone, and says what's wrong if that fails too.
    () => begin(current, null),
  );
}

/** Starts the recognizer on `mic`, or on the browser's own microphone. */
function begin(current: Session, mic: Microphone | null) {
  if (session !== current) {
    mic?.close();
    return;
  }
  if (current.stopped) {
    // Let go before the microphone was ready: nothing was said.
    mic?.close();
    session = null;
    useVoice.setState({ status: "idle", heard: "" });
    return;
  }
  current.mic = mic;
  current.started = true;
  useVoice.setState({ metered: mic !== null });
  try {
    current.listener.start(mic?.track);
  } catch {
    mic?.close();
    session = null;
    useVoice.setState({ metered: false });
    fail("", "Voice input couldn't start. Try again in a moment.");
  }
}

/** Stops listening; what was said is then put in place. */
export function stopVoice() {
  if (!session || session.stopped) return;
  session.stopped = true;
  if (session.listeningSince !== null) session.listenedFor = performance.now() - session.listeningSince;
  useVoice.setState({ status: "finishing" });
  // Still opening the microphone: `begin` sees it was let go.
  if (session.started) session.listener.stop();
}

/** How loud the student is coming through, 0 to 1 (0 unless MathCanvas opened the microphone). */
export function micLevel(): number {
  return session?.mic?.level() ?? 0;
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
