import type { MathfieldElement } from "mathlive";
import { Check, CircleHelp, Lightbulb, Redo2, Square, Undo2, Volume2, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type RefObject } from "react";
import { announce } from "../../a11y/announcer";
import type { CanvasController } from "../../canvas";
import type { WorkspaceActions } from "../../doc/actions";
import { displayName } from "../../doc/naming";
import type { Equation } from "../../doc/types";
import {
  cannotSolve,
  checkStep,
  hintFor,
  phraseText,
  solvedMessage,
  solvedState,
  solvingVariables,
  stepNote,
  type Phrase,
} from "../../math/solving";
import { speakLatex } from "../../math/speech";
import { setModeCommands, type ModeCommands } from "../../voice/voice";
import { SOLVE_HINT_EVENT, solvingCommand } from "../../voice/solvingCommands";
import { Button } from "../Button";
import { SelectField } from "../fields";
import { Island } from "../Island";
import { focusField } from "../focusField";
import { EquationView } from "../math/EquationView";
import { MathField } from "../math/MathField";
import { ReadingStrip } from "../ReadingStrip";
import { FocusFrame } from "../shell/FocusFrame";
import { VoiceIsland, VoiceStrip } from "../VoiceControls";
import { onVirtualReturn } from "../math/virtualReturn";
import { useKeyboardInset } from "../math/useKeyboardInset";

export interface SolveStepsProps {
  equation: Equation;
  actions: WorkspaceActions;
  onClose(): void;
  /** The board it's open over: it zooms to the equation (above the steps), dims the rest and goes back when closed. */
  canvas?: RefObject<CanvasController | null>;
  read: { supported: boolean; speaking: boolean; read(text: string): void; stop(): void };
  history: { canUndo: boolean; canRedo: boolean; undoLabel?: string; redoLabel?: string };
}

/** What the last check or hint said, for the step that was in the field. */
interface Feedback {
  readonly tone: "right" | "wrong" | "note";
  readonly phrase: Phrase;
  /** Said by the announcer, when it says more than is shown here (the answer, shown in its own box). */
  readonly spoken?: Phrase;
  /** The step it's about. */
  readonly latex: string;
  /** It wasn't kept, but could be anyway (it changes the answer, or couldn't be checked). */
  readonly canKeep: boolean;
}

/** Size of the steps' math, in pixels: big enough to read at a glance. */
const STEP_SIZE = 30;
/** Size of math inside sentences, in pixels. */
const PHRASE_SIZE = 19;

/** A sentence with bits of math in it: the math typeset, and said as words to screen readers. */
export function PhraseView({ phrase }: { phrase: Phrase }) {
  return (
    <>
      {phrase.map((part, i) =>
        typeof part === "string" ? (
          <span key={i}>{part}</span>
        ) : (
          <span key={i}>
            <span aria-hidden="true">
              <EquationView latex={part.math} fontSize={PHRASE_SIZE} decorative className="align-middle" />
            </span>
            <span className="sr-only">{speakLatex(part.math) || part.math}</span>
          </span>
        ),
      )}
    </>
  );
}

/**
 * Solving an equation step by step (SPEC Phase 4, item 13): the steps so far,
 * one under another, and a field holding the last one for the student to
 * change into the next. Each step is checked when Enter is pressed: a right one
 * is kept, with what it did ("subtract 3 from both sides"); a wrong one isn't,
 * and the student is told what went wrong. Hints go a step further each time:
 * where to look, the move to make, then the next step itself, put in the field
 * to check. Covers the board like Interactive graphing; steps are kept on the
 * equation, one undo step each.
 */
export function SolveSteps({ equation, actions, onClose, canvas, read, history }: SolveStepsProps) {
  const equationArea = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const name = displayName(equation);
  const variables = useMemo(() => solvingVariables(equation.latex), [equation.latex]);
  const problem = cannotSolve(equation.latex);
  const [chosen, setChosen] = useState(equation.solving?.variable ?? variables[0] ?? "x");
  const variable = equation.solving?.variable ?? chosen;
  const steps = useMemo(() => equation.solving?.steps ?? [], [equation.solving]);
  const last = steps.at(-1)?.latex ?? equation.latex;
  const solved = problem ? null : solvedState(last, variable);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [hints, setHints] = useState({ for: "", level: 0 });
  const hintLevel = hints.for === `${variable} ${last}` ? hints.level : 0;
  const hint = useMemo(() => (problem ? null : hintFor(last, variable)), [problem, last, variable]);
  const field = useRef<MathfieldElement | null>(null);
  const [draft, setDraft] = useState(last);

  // Whatever changes the last step (a step kept, taken back, undone) puts it in the field to change next.
  const shown = useRef(last);
  useEffect(() => {
    if (shown.current === last) return;
    shown.current = last;
    if (field.current && field.current.value !== last) field.current.value = last;
    setDraft(last);
  }, [last]);

  const say = (next: Feedback | null, priority: "polite" | "assertive" = "polite") => {
    setFeedback(next);
    if (next) announce(phraseText(next.spoken ?? next.phrase), priority);
  };

  const keep = (latex: string, said: Phrase) => {
    actions.addSolveStep(equation.id, latex, variable);
    shown.current = latex;
    setDraft(latex);
    const state = solvedState(latex, variable);
    const done = state ? solvedMessage(state, variable, equation.latex) : [];
    const spoken = done.length ? [...said, " ", ...done] : said;
    say({ tone: "right", phrase: said, spoken, latex, canKeep: false });
  };

  const check = () => {
    const latex = (field.current?.value ?? draft).trim();
    const result = checkStep(last, latex, variable);
    switch (result.kind) {
      case "same":
        keep(latex, result.message);
        return;
      case "different":
        say({ tone: "wrong", phrase: result.message, latex, canKeep: true }, "assertive");
        return;
      case "unchecked":
        say({ tone: "note", phrase: result.message, latex, canKeep: true });
        return;
      default:
        say({ tone: "note", phrase: result.message, latex, canKeep: false });
    }
  };

  const keepAnyway = () => {
    if (!feedback?.canKeep) return;
    keep(feedback.latex, ["Kept it as it is."]);
  };

  const takeBack = () => {
    if (!steps.length) return;
    actions.removeSolveStep(equation.id);
    setFeedback(null);
    if (field.current) focusField(field.current);
  };

  const nextHint = () => {
    if (!hint) return;
    if (hint.kind !== "hint") {
      say({ tone: "note", phrase: hint.message, latex: last, canKeep: false });
      if (hint.kind === "done" && hint.next) putInField(hint.next);
      return;
    }
    const level = Math.min(3, hintLevel + 1);
    setHints({ for: `${variable} ${last}`, level });
    setFeedback(null);
    if (level === 1) announce(phraseText(hint.nudge));
    else if (level === 2) announce(phraseText(hint.move));
    else if (hint.next) {
      putInField(hint.next);
      announce(`The next step is in the box: ${speakLatex(hint.next)}. Press Enter to check it.`);
    }
  };

  const putInField = (latex: string) => {
    const el = field.current;
    if (!el) return;
    el.value = latex;
    setDraft(latex);
    focusField(el);
  };

  const chooseVariable = (letter: string) => {
    if (equation.solving) actions.setSolveVariable(equation.id, letter);
    else setChosen(letter);
    setFeedback(null);
  };

  // Enter in the field checks the step; "hint" said in it gives a hint.
  const handlers = useRef({ check, nextHint });
  useEffect(() => {
    handlers.current = { check, nextHint };
  });
  const attachField = (el: MathfieldElement | null) => {
    field.current = el;
  };
  useEffect(() => {
    const el = field.current;
    if (!el) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.shiftKey) return;
      e.preventDefault();
      e.stopPropagation();
      // A frame later, once the math field has taken in every key typed before Enter.
      requestAnimationFrame(() => handlers.current.check());
    };
    const onInput = () => setDraft(el.value);
    const onHint = () => handlers.current.nextHint();
    el.addEventListener("keydown", onKeyDown, true);
    el.addEventListener("input", onInput);
    el.addEventListener(SOLVE_HINT_EVENT, onHint);
    const stopReturn = onVirtualReturn(el, () => handlers.current.check());
    return () => {
      stopReturn();
      el.removeEventListener("keydown", onKeyDown, true);
      el.removeEventListener("input", onInput);
      el.removeEventListener(SOLVE_HINT_EVENT, onHint);
    };
  }, [problem]);

  // Escape leaves (once the math keyboard, if it's up, is put away).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || window.mathVirtualKeyboard?.visible) return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onClose]);

  // Starts in the field, and gives focus back where it was when it closes.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const stopFocusing = field.current ? focusField(field.current) : () => {};
    announce(
      problem
        ? `Solve step by step: ${problem}`
        : `Solving ${name} step by step. The last step is in the box: change it into the next step, then press Enter to check it. Ask for a hint if you're stuck.`,
    );
    return () => {
      stopFocusing();
      if (before?.isConnected) before.focus();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when it opens
  }, []);

  const readAloud = () => {
    const lines = [`${name}: ${speakLatex(equation.latex) || "empty"}.`];
    let previous = equation.latex;
    steps.forEach((step, i) => {
      const note = phraseText(stepNote(previous, step.latex, variable).spoken);
      lines.push(`Step ${i + 1}: ${speakLatex(step.latex)}. ${note}`);
      previous = step.latex;
    });
    if (solved) lines.push(phraseText(solvedMessage(solved, variable, equation.latex)));
    return lines.join(" ");
  };

  // What's said while it's open, away from the field: "hint", "check", "take it back", "done", or the next step.
  const voice = useRef<ModeCommands>(() => null);
  const runVoice: ModeCommands = (alternatives) => {
    const resolved = solvingCommand(alternatives);
    if (!resolved) return null;
    const { heard } = resolved;
    if (resolved.kind === "error") return { ok: false, message: resolved.message, heard };
    const said = (message: string, announced = false) => ({ ok: true as const, message, announce: announced, heard });
    const command = resolved.command;
    switch (command.kind) {
      case "done":
        onClose();
        return said(`Closed solving ${name}`, true);
      case "undo":
        return actions.undo() ? said("Undid the last change") : { ok: false, message: "Nothing to undo", heard };
      case "redo":
        return actions.redo() ? said("Redid the last change") : { ok: false, message: "Nothing to redo", heard };
      case "read":
        if (!read.supported) return { ok: false, message: "This browser can't read aloud.", heard };
        read.read(readAloud());
        return said("Reading the steps");
      case "stop":
        read.stop();
        return said("Stopped");
      case "hint":
        nextHint();
        return said("Hint");
      case "check":
        check();
        return said("Checked the step");
      case "takeBack":
        if (!steps.length) return { ok: false, message: "There are no steps to take back yet.", heard };
        takeBack();
        return said("Took back the last step");
      case "step":
        putInField(command.latex);
        return said(`Typed ${speakLatex(command.latex)}. Say “done” or press Enter to check it.`, true);
    }
  };
  useEffect(() => {
    voice.current = runVoice;
  });
  useEffect(() => {
    setModeCommands((alternatives) => voice.current(alternatives));
    return () => setModeCommands(null);
  }, []);

  // The board zooms to this equation, in the room above the steps, and goes back when this closes.
  useEffect(() => {
    const board = document.getElementById("canvas-region")?.getBoundingClientRect();
    const area = equationArea.current?.getBoundingClientRect();
    if (!canvas || !board || !area || !area.height) return;
    canvas.current?.zoomToObject(equation.id, {
      margin: {
        left: area.left - board.left + 32,
        right: board.right - area.right + 32,
        top: area.top - board.top + 16,
        bottom: board.bottom - area.bottom + 16,
      },
      maxZoom: 1.5,
    });
  }, [canvas, equation.id]);
  useEffect(
    () => () => {
      canvas?.current?.restoreView();
    },
    [canvas],
  );

  const hintLabel =
    hint?.kind === "hint"
      ? hintLevel === 0
        ? "Hint"
        : hintLevel === 1
          ? "Another hint"
          : "Show me the next step"
      : "Hint";
  const showKeep = feedback?.canKeep && feedback.latex === draft.trim();
  const keyboardInset = useKeyboardInset();
  // When the keyboard opens, the box being typed in is brought into view above it.
  useEffect(() => {
    if (keyboardInset) field.current?.scrollIntoView({ block: "nearest" });
  }, [keyboardInset]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-testid="solve-steps"
      data-keeps-editing=""
      className="absolute inset-0 z-(--mc-z-dialog) flex flex-col text-fg"
      // The keyboard covers the bottom of the screen: the steps and the box are kept above it.
      style={{ paddingBottom: keyboardInset }}
    >
      {canvas ? <FocusFrame id={equation.id} canvas={canvas} onDone={onClose} catchPresses={false} /> : null}
      <header className="relative z-[1] flex flex-wrap items-center gap-2 border-b-2 border-border bg-bg p-2">
        <Button variant="primary" icon={<Check size={20} />} onClick={onClose} data-solve-done="">
          Done
        </Button>
        <h2 id={titleId} className="mr-auto min-w-0 flex-1 px-1 text-lg font-bold">
          Solve step by step: {name}
          <span className="sr-only"> (Escape also goes back)</span>
        </h2>
        {/* On a narrow screen the tools are one row that scrolls sideways, not three rows of the screen. */}
        <div className="flex max-w-full min-w-0 items-center gap-2 overflow-x-auto">
          <Island role="group" aria-label="History" className="shrink-0 shadow-none">
            <Button
              variant="ghost"
              iconOnly
              icon={<Undo2 size={22} />}
              disabled={!history.canUndo}
              title={history.undoLabel ? `Undo: ${history.undoLabel}` : "Undo"}
              onClick={() => actions.undo()}
            >
              Undo
            </Button>
            <Button
              variant="ghost"
              iconOnly
              icon={<Redo2 size={22} />}
              disabled={!history.canRedo}
              title={history.redoLabel ? `Redo: ${history.redoLabel}` : "Redo"}
              onClick={() => actions.redo()}
            >
              Redo
            </Button>
          </Island>
          <VoiceIsland />
          {read.supported ? (
            <Island role="group" aria-label="Read aloud" className="shadow-none">
              {read.speaking ? (
                <Button variant="ghost" icon={<Square size={18} />} onClick={read.stop}>
                  Stop
                </Button>
              ) : (
                <Button variant="ghost" icon={<Volume2 size={20} />} onClick={() => read.read(readAloud())}>
                  Read steps
                </Button>
              )}
            </Island>
          ) : null}
        </div>
      </header>
      <div className="relative z-[1] flex flex-col gap-1 empty:hidden">
        <ReadingStrip />
      </div>
      {/* Where the equation is on the board: the board zooms to put it here, with the steps below it. */}
      <div
        ref={equationArea}
        aria-hidden="true"
        className="h-40 shrink-0 max-sm:h-28"
        data-testid="solve-equation-area"
      />

      <div className="relative z-[1] min-h-0 flex-1 overflow-y-auto border-t-4 border-fg bg-bg">
        <div className="mx-auto flex max-w-3xl flex-col gap-4 p-4 pb-24" data-solve-steps="">
          {problem ? (
            <p className="rounded-md border-2 border-border bg-bg p-3" data-testid="solve-problem">
              {problem} Change the equation in the details panel, then try again.
            </p>
          ) : (
            <>
              {variables.length > 1 ? (
                <div className="max-w-60">
                  <SelectField
                    label="Solve for"
                    value={variable}
                    options={variables.map((v) => ({ value: v, label: v }))}
                    onChange={chooseVariable}
                  />
                </div>
              ) : (
                <p className="text-muted">
                  Solving for <PhraseView phrase={[{ math: variable }]} />
                </p>
              )}

              <ol aria-label="Steps" className="flex flex-col gap-2" data-testid="solve-step-list">
                <li className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md border-2 border-border bg-bg px-3 py-2">
                  <span className="w-16 shrink-0 text-sm font-semibold text-muted">Start</span>
                  <EquationView latex={equation.latex} fontSize={STEP_SIZE} />
                </li>
                {steps.map((step, i) => (
                  <StepItem
                    key={step.id}
                    number={i + 1}
                    previous={i === 0 ? equation.latex : steps[i - 1]!.latex}
                    latex={step.latex}
                    variable={variable}
                  />
                ))}
              </ol>

              {solved ? (
                <section
                  aria-label="Solved"
                  data-testid="solve-solved"
                  className="rounded-md border-2 border-fg bg-bg p-3 font-semibold"
                >
                  <PhraseView phrase={solvedMessage(solved, variable, equation.latex)} />
                </section>
              ) : null}

              <section
                aria-label="Next step"
                className="flex flex-col gap-2 rounded-md border-2 border-border bg-bg p-3"
              >
                <div className="mc-solve-field">
                  <MathField
                    label={
                      solved?.kind === "answer" || solved?.kind === "all" || solved?.kind === "none"
                        ? "Another step (optional)"
                        : "Next step"
                    }
                    value={last}
                    fieldRef={attachField}
                    hint="Change the last step into the next one, then press Enter to check it."
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="primary" icon={<Check size={20} />} onClick={check} data-solve-check="">
                    Check
                  </Button>
                  <Button icon={<Lightbulb size={20} />} onClick={nextHint} data-solve-hint="">
                    {hintLabel}
                  </Button>
                  {showKeep ? (
                    <Button onClick={keepAnyway} data-solve-keep="">
                      Keep it anyway
                    </Button>
                  ) : null}
                  <Button
                    icon={<Undo2 size={20} />}
                    disabled={!steps.length}
                    onClick={takeBack}
                    data-solve-take-back=""
                  >
                    Take back the last step
                  </Button>
                </div>

                {feedback ? (
                  <p
                    data-testid="solve-feedback"
                    data-tone={feedback.tone}
                    className={`flex items-start gap-2 rounded-md border-2 p-2 ${
                      feedback.tone === "wrong"
                        ? "border-danger"
                        : feedback.tone === "right"
                          ? "border-fg"
                          : "border-border"
                    }`}
                  >
                    <span aria-hidden="true" className="mt-1 shrink-0">
                      {feedback.tone === "right" ? (
                        <Check size={20} />
                      ) : feedback.tone === "wrong" ? (
                        <X size={20} className="text-danger" />
                      ) : (
                        <CircleHelp size={20} />
                      )}
                    </span>
                    <span>
                      <PhraseView phrase={feedback.phrase} />
                    </span>
                  </p>
                ) : null}

                {hint?.kind === "hint" && hintLevel > 0 ? (
                  <div
                    data-testid="solve-hints"
                    className="flex flex-col gap-1 rounded-md border-2 border-dashed border-border p-2"
                  >
                    <p className="flex items-start gap-2">
                      <Lightbulb size={20} aria-hidden="true" className="mt-1 shrink-0" />
                      <span>
                        <span className="sr-only">Hint: </span>
                        <PhraseView phrase={hint.nudge} />
                      </span>
                    </p>
                    {hintLevel > 1 ? (
                      <p className="pl-7">
                        <PhraseView phrase={hint.move} />
                      </p>
                    ) : null}
                    {hintLevel > 2 && hint.next ? (
                      <p className="pl-7 text-muted">The next step is in the box. Press Enter to check it.</p>
                    ) : null}
                  </div>
                ) : null}
              </section>
            </>
          )}
        </div>
        {/* Voice input's pill floats at the bottom, so nothing moves for it. */}
        <VoiceStrip className="sticky inset-x-0 bottom-0 z-10 pb-2" />
      </div>
    </div>
  );
}

/** One kept step: its number, the step, and what it did (or that it changes the answer). */
function StepItem({
  number,
  previous,
  latex,
  variable,
}: {
  number: number;
  previous: string;
  latex: string;
  variable: string;
}) {
  const check = checkStep(previous, latex, variable);
  const note = stepNote(previous, latex, variable);
  const wrong = check.kind === "different";
  const unchecked = check.kind === "unchecked" || check.kind === "unreadable";
  return (
    <li
      className={`flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md border-2 bg-bg px-3 py-2 ${wrong ? "border-danger" : "border-border"}`}
      data-step={number}
    >
      <span className="w-16 shrink-0 text-sm font-semibold text-muted">Step {number}</span>
      <EquationView latex={latex} fontSize={STEP_SIZE} />
      <span className="flex items-center gap-1 text-muted">
        <span aria-hidden="true">
          {wrong ? <X size={18} className="text-danger" /> : unchecked ? <CircleHelp size={18} /> : <Check size={18} />}
        </span>
        {wrong ? (
          <span className="font-semibold text-danger">Not the same answer as the step before</span>
        ) : unchecked ? (
          <span>Not checked</span>
        ) : (
          <span>
            <span className="sr-only">Keeps the same answer. </span>
            <PhraseView phrase={note.spoken} />
          </span>
        )}
      </span>
    </li>
  );
}
