import type { MathfieldElement } from "mathlive";
import { Check, Lightbulb, MoreHorizontal, Square, Undo2, Volume2, X } from "lucide-react";
import { Fragment, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { announce } from "../../a11y/announcer";
import { GlossaryText } from "../glossary/GlossaryText";
import type { CanvasController } from "../../canvas";
import type { WorkspaceActions } from "../../doc/actions";
import { displayName } from "../../doc/naming";
import { solveLatex } from "../../doc/system";
import type { Equation, System } from "../../doc/types";
import {
  cannotSolve,
  checkStep,
  describeSolving,
  hintFor,
  quadraticStepFor,
  phraseText,
  solvedMessage,
  solvedState,
  solvingVariables,
  splitRelation,
  type Phrase,
} from "../../math/solving";
import { isExpression as isExpressionLine } from "../../math/simplify";
import { speakLatex } from "../../math/speech";
import { SYSTEM_VARIABLE, eliminationStepFor, substituteStepFor } from "../../math/systems";
import { joinRows, rowsOf } from "../../math/systemRows";
import { useSettings } from "../../settings/settings";
import { HINTS_OFF, useHintsAllowed } from "../classRules";
import { setModeCommands, type ModeCommands } from "../../voice/voice";
import {
  SOLVE_CLOSE_EVENT,
  SOLVE_HINT_EVENT,
  SOLVE_STEP_EVENT,
  bothSidesStep,
  solvingCommand,
  type SolveKey,
} from "../../voice/solvingCommands";
import { Button, Menu, type MenuItem } from "../base";
import { ISLAND } from "../base/styles";
import { useCanvasZoom } from "../canvasZoom";
import { focusField } from "../focusField";
import { EquationView } from "../math/EquationView";
import { MathInsertKeys } from "../math/InsertKeys";
import { manageKeyboard } from "../math/keyboardPolicy";
import { onVirtualReturn } from "../math/virtualReturn";
import { useKeyboardInset } from "../math/useKeyboardInset";
import { visibleBoardArea } from "../visibleBoard";
import { plainLetters } from "../../math/mathlive-setup";

export interface SolveStepsProps {
  /** An equation, or a system of equations (its functions are the lines it solves together). */
  equation: Equation | System;
  actions: WorkspaceActions;
  onClose(): void;
  /** The board it's solved on: the equation's box, read each frame, says where the lines go. */
  canvas: RefObject<CanvasController | null>;
  read: { supported: boolean; speaking: boolean; read(text: string): void; stop(): void };
}

/** Size of math inside sentences, in pixels. */
const PHRASE_SIZE = 19;
/** Room between the equation's box and the card's edge. */
const PAD = 12;

/** A sentence with bits of math in it: the math typeset, and said as words to screen readers. */
export function PhraseView({ phrase, glossary = false }: { phrase: Phrase; glossary?: boolean }) {
  return (
    <>
      {phrase.map((part, i) =>
        typeof part === "string" ? (
          <span key={i}>{glossary ? <GlossaryText text={part} /> : part}</span>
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

const RELATIONS: readonly { latex: string; glyph: string; name: string }[] = [
  { latex: "<", glyph: "<", name: "less than" },
  { latex: "\\le", glyph: "≤", name: "less than or equal to" },
  { latex: ">", glyph: ">", name: "greater than" },
  { latex: "\\ge", glyph: "≥", name: "greater than or equal to" },
];

/** A line cut at its relation sign: its two sides and the sign. A line with none is all on the left. */
function partsOf(latex: string) {
  const split = splitRelation(latex);
  return split ? split : { left: latex, relation: "", right: "" };
}

type Mark = "ok" | "wrong" | null;

/**
 * Solving an equation step by step, on the board (docs/modes-plan.md, Step 2; the Solving design): the equation
 * grows downward, one line per step, every line lined up on its sign. The line being written has a field for each
 * side (Tab moves between them); Enter checks it. The only feedback is an optional green check or red X beside the
 * line (a teacher setting), and a hint line, also optional. A wrong line stays, marked, and the next one opens under
 * it. The steps are kept on the equation, one undo step each. Escape, or a press away from it, stops.
 *
 * It lies over the equation's own box (read each frame, so it follows the board) and hides it. The lines are one
 * CSS grid of left side, sign, right side and mark, so every line, the one being written too, is on the same sign.
 */
export function SolveSteps({ equation, actions, onClose, canvas, read }: SolveStepsProps) {
  const latex0 = equation.type === "system" ? solveLatex(equation) : equation.latex;
  const marksOn = useSettings((s) => s.solveMarks);
  const hintsAllowed = useHintsAllowed();
  const hintsOn = useSettings((s) => s.solveHints) && hintsAllowed;
  const zoom = useCanvasZoom((s) => s.zoom);
  const name = displayName(equation);
  // The board's handles and attachment ports are hidden while the steps are open over the equation, as in the
  // Geometry and Algebra tiles editors: they would sit on the step boxes (and, while the view pans to show the
  // steps, cross their buttons).
  useEffect(() => {
    const region = document.getElementById("canvas-region");
    region?.setAttribute("data-object-mode", "");
    return () => region?.removeAttribute("data-object-mode");
  }, []);
  const variables = useMemo(() => solvingVariables(latex0), [latex0]);
  const problem = cannotSolve(latex0);
  const [chosen, setChosen] = useState(equation.solving?.variable ?? variables[0] ?? "x");
  const variable = equation.solving?.variable ?? chosen;
  // A system of two equations: every line has two rows of boxes, and holds one or two equations.
  const isSystem = variable === SYSTEM_VARIABLE;
  // No equals sign: the lines are an expression being simplified, one box each, and nothing is solved for.
  const isExpression = !isSystem && isExpressionLine(latex0);
  const steps = useMemo(() => equation.solving?.steps ?? [], [equation.solving]);
  // A wrong line stays on the board, marked, but the next one goes on from the last line that was not wrong.
  const { lines, last } = useMemo(() => {
    let base = latex0;
    const all = [
      {
        latex: latex0,
        ...partsOf(latex0),
        rows: rowsOf(latex0).map(partsOf),
        mark: null as Mark,
      },
    ];
    for (const step of steps) {
      const check = checkStep(base, step.latex, variable);
      const mark: Mark = check.kind === "same" ? "ok" : check.kind === "different" ? "wrong" : null;
      all.push({ latex: step.latex, ...partsOf(step.latex), rows: rowsOf(step.latex).map(partsOf), mark });
      if (check.kind !== "different") base = step.latex;
    }
    return { lines: all, last: base };
  }, [latex0, steps, variable]);
  const solved = problem ? null : solvedState(last, variable);
  const hint = useMemo(() => (problem ? null : hintFor(last, variable)), [problem, last, variable]);
  const [hints, setHints] = useState({ for: "", level: 0 });
  const hintLevel = hints.for === `${variable} ${last}` ? hints.level : 0;
  const [relationChoice, setRelationChoice] = useState<{ after: string; latex: string } | null>(null);
  const lastRelation = partsOf(last).relation || "=";
  const relation = relationChoice?.after === last ? relationChoice.latex : lastRelation;
  const [unreadable, setUnreadable] = useState(false);
  const [draftEmpty, setDraftEmpty] = useState(true);

  const keyboardInset = useKeyboardInset();
  const inset = useRef(0);
  useEffect(() => {
    inset.current = keyboardInset;
  });
  const root = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const left = useRef<MathfieldElement | null>(null);
  const right = useRef<MathfieldElement | null>(null);
  const left2 = useRef<MathfieldElement | null>(null);
  const right2 = useRef<MathfieldElement | null>(null);
  // The box typed in last: the math keys in the bar put their math there.
  const lastBox = useRef<MathfieldElement | null>(null);

  // The card lies over the equation's box and follows it as the board moves; the bar goes under it.
  useEffect(() => {
    let frame = 0;
    const place = () => {
      const el = root.current;
      const box = canvas.current?.screenBounds(equation.id);
      if (el && box) {
        // Kept on screen: a bar that is wider than the card (on a phone) would otherwise run off the right edge.
        const fits = window.innerWidth - el.offsetWidth - 8;
        el.style.left = `${Math.max(0, Math.min(box.left - PAD, fits))}px`;
        // The on-screen keyboard covers the bottom of the screen: the lines and bar are kept above it.
        const above = window.innerHeight - inset.current - el.offsetHeight - 8;
        const top = inset.current ? Math.max(0, Math.min(box.top - PAD, above)) : Math.max(0, box.top - PAD);
        el.style.top = `${top}px`;
        el.style.minWidth = `${box.width + 2 * PAD}px`;
        el.style.visibility = "visible";
      }
      frame = requestAnimationFrame(place);
    };
    place();
    return () => cancelAnimationFrame(frame);
  }, [canvas, equation.id]);

  const writeInto = (latex: string) => {
    if (isSystem) {
      const rows = rowsOf(latex).map((r) => splitRelation(r) ?? { left: r, relation: "=", right: "" });
      const boxes = [
        [left.current, right.current],
        [left2.current, right2.current],
      ] as const;
      boxes.forEach(([l, r], i) => {
        if (l) l.value = rows[i]?.left ?? "";
        if (r) r.value = rows[i]?.right ?? "";
      });
      setDraftEmpty(!latex.trim());
      setUnreadable(false);
      if (left.current) focusField(right.current ?? left.current);
      return;
    }
    if (isExpression) {
      if (left.current) left.current.value = latex;
      setDraftEmpty(!latex.trim());
      setUnreadable(false);
      if (left.current) focusField(left.current);
      return;
    }
    const parts = splitRelation(latex);
    if (left.current) left.current.value = parts ? parts.left : latex;
    if (right.current) right.current.value = parts ? parts.right : "";
    if (parts) setRelationChoice({ after: last, latex: parts.relation });
    setDraftEmpty(!latex.trim());
    setUnreadable(false);
    if (left.current) focusField(parts && !parts.right ? right.current! : (right.current ?? left.current));
  };

  /** Focus is in a menu (the bar's More): a person chose it on purpose, so a field must not take it back. */
  const inMenu = () => !!document.activeElement?.closest('[role="menu"]');

  const joined = () => {
    const l = (left.current?.value ?? "").trim();
    const r = (right.current?.value ?? "").trim();
    if (isSystem) {
      // One or two equations: a row left empty is left out.
      const rows = [
        [l, r],
        [(left2.current?.value ?? "").trim(), (right2.current?.value ?? "").trim()],
      ]
        .filter(([a, b]) => a || b)
        .map(([a, b]) => `${a} = ${b}`.trim());
      return { l, r, latex: rows.length ? joinRows(rows) : "" };
    }
    if (isExpression) return { l, r, latex: l };
    return { l, r, latex: `${l} ${relation} ${r}`.trim() };
  };

  const check = () => {
    const { latex } = joined();
    if (!latex) {
      announce("Write the next line first.");
      return;
    }
    const result = checkStep(last, latex, variable);
    if (result.kind === "unreadable") {
      setUnreadable(true);
      announce(phraseText(result.message), "assertive");
      return;
    }
    // Right or wrong, the line stays and the next one opens under it ("Keep it anyway" is the default now).
    actions.addSolveStep(equation.id, latex, variable);
    for (const box of [left, right, left2, right2]) if (box.current) box.current.value = "";
    setDraftEmpty(true);
    setUnreadable(false);
    if (left.current) focusField(left.current, inMenu);
    const state = solvedState(latex, variable);
    const said = marksOn
      ? result.kind === "same"
        ? "Correct."
        : result.kind === "different"
          ? "Not right yet."
          : "Added."
      : "Added.";
    const done = state ? ` ${phraseText(solvedMessage(state, variable, latex0))}` : "";
    announce(`${said}${done}`, result.kind === "different" && marksOn ? "assertive" : "polite");
  };

  const takeBack = () => {
    if (!steps.length) return;
    actions.removeSolveStep(equation.id);
    setUnreadable(false);
    if (left.current) focusField(left.current, inMenu);
  };

  /** Back to the very start: every step goes, the hints used so far stay counted. One undo step. */
  const backToStart = () => {
    if (!steps.length) return;
    actions.backToStart(equation.id);
    setUnreadable(false);
    announce("Back to the start.");
    if (left.current) focusField(left.current, inMenu);
  };

  const nextHint = () => {
    if (!hintsOn || !hint) return;
    if (hint.kind !== "hint") {
      announce(phraseText(hint.message));
      if (hint.kind === "done" && hint.next) writeInto(hint.next);
      return;
    }
    const level = Math.min(3, hintLevel + 1);
    setHints({ for: `${variable} ${last}`, level });
    actions.countHint(equation.id, variable);
    if (level === 1) announce(`Hint: ${phraseText(hint.nudge)}`);
    else if (level === 2) announce(`Hint: ${phraseText(hint.move)}`);
    else if (hint.next) {
      writeInto(hint.next);
      announce(`The next line is in the boxes: ${speakLatex(hint.next)}. Press Enter to check it.`);
    }
  };

  const showNextStep = () => {
    if (!hintsOn || hint?.kind !== "hint" || !hint.next) return nextHint();
    setHints({ for: `${variable} ${last}`, level: 3 });
    actions.countHint(equation.id, variable);
    writeInto(hint.next);
    announce(`The next line is in the boxes: ${speakLatex(hint.next)}. Press Enter to check it.`);
  };

  const chooseVariable = (letter: string) => {
    if (equation.solving) actions.setSolveVariable(equation.id, letter);
    else setChosen(letter);
  };

  /** A step key of the big keyboard (Step M6): the number typed in the box is done to both sides of the last line. */
  const stepKey = (key: SolveKey, operand: string) => {
    if (key === "check") return check();
    if (key === "next") return showNextStep();
    const next = bothSidesStep(key, last, operand);
    if (!next) {
      announce("Type the number first, then choose the step.", "assertive");
      return;
    }
    writeInto(next);
    announce(`The next line is in the boxes: ${speakLatex(next)}. Choose Check the line to check it.`);
  };

  // The newest handlers, for the fields' listeners (set up once).
  const handlers = useRef({ check, nextHint, last, stepKey, close: onClose });
  useEffect(() => {
    handlers.current = { check, nextHint, last, stepKey, close: onClose };
  });
  const attachLeft = (el: MathfieldElement | null) => {
    left.current = el;
  };
  const attachRight = (el: MathfieldElement | null) => {
    right.current = el;
  };
  const attachLeft2 = (el: MathfieldElement | null) => {
    left2.current = el;
  };
  const attachRight2 = (el: MathfieldElement | null) => {
    right2.current = el;
  };
  useEffect(() => {
    const cleanups: (() => void)[] = [];
    for (const el of [left.current, right.current, left2.current, right2.current]) {
      if (!el) continue;
      plainLetters(el);
      cleanups.push(manageKeyboard(el));
      // The on-screen keyboard lives in the page, as MathField sets it (otherwise it may not be built at all).
      const onFocusIn = () => {
        if (window.mathVirtualKeyboard) window.mathVirtualKeyboard.container = document.body;
      };
      const onFocusBox = () => {
        lastBox.current = el;
      };
      el.addEventListener("focusin", onFocusIn);
      el.addEventListener("focusin", onFocusBox);
      cleanups.push(() => {
        el.removeEventListener("focusin", onFocusIn);
        el.removeEventListener("focusin", onFocusBox);
      });
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key !== "Enter" || e.shiftKey) return;
        e.preventDefault();
        e.stopPropagation();
        // A frame later, once the math field has taken in every key typed before Enter.
        requestAnimationFrame(() => handlers.current.check());
      };
      const onInput = () => {
        // A sign typed or said in the left field (“x equals 4”) moves the rest to the right side.
        const partner = el === left.current ? right.current : el === left2.current ? right2.current : null;
        if (partner) {
          const parts = splitRelation(el.value);
          if (parts) {
            el.value = parts.left;
            partner.value = parts.right;
            if (el === left.current) setRelationChoice({ after: handlers.current.last, latex: parts.relation });
            focusField(partner);
          }
        }
        setUnreadable(false);
        setDraftEmpty(![left, right, left2, right2].some((box) => box.current?.value.trim()));
      };
      const onHint = () => handlers.current.nextHint();
      const onStep = (e: Event) => {
        const key = (e as CustomEvent<{ op: SolveKey }>).detail?.op;
        if (key) handlers.current.stepKey(key, el.value);
      };
      el.addEventListener(SOLVE_STEP_EVENT, onStep);
      el.addEventListener("keydown", onKeyDown, true);
      el.addEventListener("input", onInput);
      const onCloseSolving = () => handlers.current.close();
      el.addEventListener(SOLVE_CLOSE_EVENT, onCloseSolving);
      el.addEventListener(SOLVE_HINT_EVENT, onHint);
      const stopReturn = onVirtualReturn(el, () => handlers.current.check());
      cleanups.push(() => {
        stopReturn();
        el.removeEventListener("keydown", onKeyDown, true);
        el.removeEventListener("input", onInput);
        el.removeEventListener(SOLVE_HINT_EVENT, onHint);
        el.removeEventListener(SOLVE_CLOSE_EVENT, onCloseSolving);
        el.removeEventListener(SOLVE_STEP_EVENT, onStep);
      });
    }
    return () => cleanups.forEach((c) => c());
  }, [problem, isSystem]);

  // Escape stops (once the math keyboard, if it's up, is put away); so does a press away from the lines and bar.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || window.mathVirtualKeyboard?.visible) return;
      // A menu of the bar's takes its own Escape, and so does a dialog opened from it (the glossary).
      if ((e.target as Element | null)?.closest?.('[role="menu"], dialog[open]')) return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (
        !target ||
        target.closest("[data-solving], .ML__keyboard, [data-big-keyboard], [role='tooltip'], dialog[open]")
      )
        return;
      onClose();
    };
    window.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, [onClose]);

  // Whenever the lines and bar change size (a step added, a hint or the solved message shown, the keyboard up) the
  // whole card is brought into the part of the board that can be seen: nothing is done if it already fits, else the
  // view pans just enough, (the card is the same size at any zoom, so it never zooms). The one shared function
  // (`CanvasController.bringIntoView`), so nothing is ever cut off (owner list 17 December 2026, T11).
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let frame = 0;
    let timer = 0;
    const show = () => {
      frame = 0;
      // The card is no wider than the board that can be seen, so the solved and hint text wraps rather than running
      // under a drawer.
      const wide = visibleBoardArea();
      if (wide) el.style.maxWidth = `${Math.max(240, wide.right - wide.left - 16)}px`;
      const box = el.getBoundingClientRect();
      const shown = { left: box.left, top: box.top, right: box.right, bottom: box.bottom };
      const area = visibleBoardArea();
      if (!area || box.width <= 0 || box.height <= 0) return;
      // The card is as wide as the equation is on screen, so a long equation is zoomed out until it fits; the rest
      // of the card (lines, keys, bar) is the same size at any zoom, so that part is only panned into view.
      const own = canvas.current?.screenBounds(equation.id);
      const moved =
        own && box.width > area.right - area.left - 16
          ? canvas.current?.bringIntoView(
              { left: own.left - PAD, top: shown.top, right: own.left + own.width + PAD, bottom: shown.bottom },
              area,
            )
          : canvas.current?.bringIntoView(shown, area, { zoom: false });
      // While the view is moving the card is moving: look again when it has stopped.
      if (moved) timer = window.setTimeout(soon, 700);
    };
    const soon = () => {
      if (!frame) frame = requestAnimationFrame(show);
    };
    soon();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(soon);
    observer?.observe(el);
    return () => {
      observer?.disconnect();
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [canvas, keyboardInset, equation.id]);

  // Starts in the left field, and gives focus back where it was when it stops.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const stopFocusing = left.current ? focusField(left.current) : () => {};
    announce(
      problem
        ? `Step by step: ${problem}`
        : isSystem
          ? `Step by step on ${name}. Write the next line: the left side of the first equation, Tab, its right side, Tab, then the second equation. Leave the second empty to write one equation. Press Enter to check it.`
          : isExpression
            ? `Step by step on ${name}. Write the next line of the expression, then press Enter to check it.`
            : `Step by step on ${name}. Write the next line: the left side, Tab, the right side, then press Enter to check it.`,
    );
    return () => {
      stopFocusing();
      if (before?.isConnected) before.focus();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when it opens
  }, []);

  const readAloud = () =>
    `${name}: ${speakLatex(latex0) || "empty"}. ${describeSolving(latex0, equation.solving)}`.trim();

  // What's said while it's open, away from the fields: "hint", "check", "take it back", "done", or the next line.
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
        return said(`Stopped solving ${name}`, true);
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
        if (!hintsOn) return { ok: false, message: hintsAllowed ? "Hints are off in Settings." : HINTS_OFF, heard };
        nextHint();
        return said("Hint");
      case "check":
        check();
        return said("Checked the line");
      case "takeBack":
        if (!steps.length) return { ok: false, message: "There are no lines to take back yet.", heard };
        takeBack();
        return said("Went back a step");
      case "toStart":
        if (!steps.length) return { ok: false, message: "You are at the start already.", heard };
        backToStart();
        return said("Went back to the start");
      case "move": {
        const made = quadraticStepFor(last, variable, command.move);
        if (made.kind === "error") return { ok: false, message: phraseText(made.message), heard };
        writeInto(made.latex);
        return said(
          `${phraseText(made.phrase)} The next line is in the boxes: ${speakLatex(made.latex)}. Say “check” or press Enter to check it.`,
          true,
        );
      }
      case "substitute": {
        const made = substituteStepFor(last);
        if (made.kind === "error") return { ok: false, message: phraseText(made.message), heard };
        writeInto(made.latex);
        return said(
          `${phraseText(made.phrase)} The next line is in the boxes: ${speakLatex(made.latex)}. Say “check” or press Enter to check it.`,
          true,
        );
      }
      case "eliminate":
      case "scale":
      case "combine": {
        const made = eliminationStepFor(last, command);
        if (made.kind === "error") return { ok: false, message: phraseText(made.message), heard };
        writeInto(made.latex);
        return said(
          `${phraseText(made.phrase)} The next line is in the boxes: ${speakLatex(made.latex)}. Say “check” or press Enter to check it.`,
          true,
        );
      }
      case "step":
        writeInto(command.latex);
        return said(`Typed ${speakLatex(command.latex)}. Say “check” or press Enter to check it.`, true);
    }
  };
  useEffect(() => {
    voice.current = runVoice;
  });
  useEffect(() => {
    setModeCommands((alternatives) => voice.current(alternatives));
    return () => setModeCommands(null);
  }, []);

  const fontSize = Math.max(14, equation.fontSize * zoom);
  const markFor = (mark: Mark) => (marksOn ? mark : null);
  const more: MenuItem[] = [
    { label: "Take back", disabled: !steps.length, onSelect: takeBack, data: { "data-solve-take-back": "" } },
    { label: "Back to the start", disabled: !steps.length, onSelect: backToStart, data: { "data-solve-start": "" } },
    ...(hintsOn && hint?.kind === "hint" && hint.next
      ? [{ label: "Show me the next step", onSelect: showNextStep, data: { "data-solve-next": "" } } satisfies MenuItem]
      : []),
    ...(lastRelation !== "="
      ? RELATIONS.filter((r) => r.latex !== relation).map(
          (r) =>
            ({
              label: `Use ${r.glyph} (${r.name})`,
              onSelect: () => setRelationChoice({ after: last, latex: r.latex }),
            }) satisfies MenuItem,
        )
      : []),
    ...variables
      .filter((v) => v !== variable)
      .map(
        (v) => ({ label: `Solve for ${v}`, onSelect: () => chooseVariable(v), groupStart: false }) satisfies MenuItem,
      ),
    { label: "Stop step by step", onSelect: onClose, data: { "data-solve-done": "" } },
  ];

  const cell = "py-1";
  // What the math suggestions row offers as the next step (roadmap 2.7): the hint's move, once it has a line to write.
  const suggestMove =
    hintsOn && hint && hint.kind !== "none" && hint.next
      ? phraseText(hint.kind === "hint" ? hint.move : hint.message)
      : null;
  return (
    <div
      ref={root}
      role="group"
      aria-label={`Step by step on ${name}`}
      data-testid="solve-steps"
      data-solving=""
      data-solve-steps=""
      data-solve-variable={variable}
      data-solve-suggest={suggestMove ?? undefined}
      data-keeps-editing=""
      className="pointer-events-none fixed z-(--mc-z-bar) flex flex-col items-start gap-3 text-fg"
      style={{ visibility: "hidden" }}
    >
      <div
        ref={card}
        data-testid="solve-card"
        className="pointer-events-auto rounded-(--mc-radius-lg) border-2 border-accent bg-bg"
        style={{ padding: PAD, fontSize }}
      >
        {problem ? (
          <p className="max-w-80 text-(length:--mc-text-base)" data-testid="solve-problem">
            {problem} Change the equation in the details panel, then try again.
          </p>
        ) : (
          <>
            <div
              role="list"
              aria-label="Steps"
              data-testid="solve-step-list"
              className="grid items-center gap-x-[0.35em]"
              style={{ gridTemplateColumns: isExpression ? "auto 1fr" : "auto auto auto 1fr" }}
            >
              {lines.map((line, i) => (
                <Fragment key={i}>
                  {i ? <Rule /> : null}
                  <div
                    role="listitem"
                    aria-label={`${i === 0 ? "Start" : `Step ${i}`}: ${speakLatex(line.latex) || "empty"}`}
                    data-step={i === 0 ? undefined : i}
                    className="contents"
                  >
                    {line.rows.map((row, r) => (
                      <Fragment key={r}>
                        <span className={`${cell} justify-self-end`} data-side="left">
                          <EquationView latex={row.left} fontSize={fontSize} decorative />
                        </span>
                        {isExpression ? null : (
                          <>
                            <span className={`${cell} px-[0.1em]`} data-side="relation">
                              <EquationView latex={row.relation} fontSize={fontSize} decorative />
                            </span>
                            <span className={cell} data-side="right">
                              <EquationView latex={row.right} fontSize={fontSize} decorative />
                            </span>
                          </>
                        )}
                        <span className="justify-self-end ps-3">
                          {r === 0 ? <MarkView mark={markFor(line.mark)} /> : null}
                        </span>
                      </Fragment>
                    ))}
                  </div>
                </Fragment>
              ))}
              {lines.length ? <Rule /> : null}
              <div role="listitem" aria-label="Next line" className="contents" data-testid="solve-new-line">
                <span className={`${cell} justify-self-end`}>
                  <math-field
                    ref={attachLeft}
                    aria-label={
                      isSystem
                        ? "First equation, left side"
                        : isExpression
                          ? "Next line of the expression"
                          : "Left side"
                    }
                    className="mc-solve-side"
                    data-testid="solve-left"
                  />
                </span>
                {isExpression ? null : (
                  <>
                    <span className={`${cell} px-[0.1em]`} data-side="relation">
                      {lastRelation === "=" ? (
                        <EquationView latex="=" fontSize={fontSize} decorative />
                      ) : (
                        <Menu
                          aria-label={`Relation: ${RELATIONS.find((r) => r.latex === relation)?.name ?? "equal to"}`}
                          variant="quiet"
                          // Tab goes from one side to the other; the sign is changed here with the pointer, or in More.
                          tabIndex={-1}
                          className="px-2 text-[length:inherit]"
                          items={RELATIONS.map((r) => ({
                            label: `${r.glyph} ${r.name}`,
                            onSelect: () => setRelationChoice({ after: last, latex: r.latex }),
                          }))}
                        >
                          <span aria-hidden="true">{RELATIONS.find((r) => r.latex === relation)?.glyph ?? "="}</span>
                        </Menu>
                      )}
                    </span>
                    <span className={cell}>
                      <math-field
                        ref={attachRight}
                        aria-label={isSystem ? "First equation, right side" : "Right side"}
                        className="mc-solve-side"
                        data-testid="solve-right"
                      />
                    </span>
                  </>
                )}
                <span className="justify-self-end ps-3">
                  {unreadable ? <MarkView mark={markFor("wrong")} /> : null}
                </span>
                {isSystem ? (
                  <>
                    <span className={`${cell} justify-self-end`}>
                      <math-field
                        ref={attachLeft2}
                        aria-label="Second equation, left side"
                        className="mc-solve-side"
                        data-testid="solve-left-2"
                      />
                    </span>
                    <span className={`${cell} px-[0.1em]`} data-side="relation">
                      <EquationView latex="=" fontSize={fontSize} decorative />
                    </span>
                    <span className={cell}>
                      <math-field
                        ref={attachRight2}
                        aria-label="Second equation, right side"
                        className="mc-solve-side"
                        data-testid="solve-right-2"
                      />
                    </span>
                    <span />
                  </>
                ) : null}
              </div>
            </div>

            {solved ? (
              <section
                aria-label="Solved"
                data-testid="solve-solved"
                className="mt-2 text-(length:--mc-text-base) font-semibold text-muted"
              >
                <PhraseView phrase={solvedMessage(solved, variable, latex0)} />
              </section>
            ) : null}
            {hintsOn && hint?.kind === "hint" && hintLevel > 0 && !solved ? (
              <p data-testid="solve-hints" className="mt-2 text-(length:--mc-text-base) text-muted">
                <span>Hint: </span>
                <PhraseView phrase={hintLevel === 1 ? hint.nudge : hint.move} glossary />
                {hintLevel > 2 && hint.next ? (
                  <span> The next line is in the boxes. Press Enter to check it.</span>
                ) : null}
              </p>
            ) : null}
            {hintsOn && equation.solving?.hintsUsed ? (
              <p data-testid="hints-used" className="mt-2 text-(length:--mc-text-base) text-muted">
                Hints used: {equation.solving.hintsUsed}
              </p>
            ) : null}
          </>
        )}
      </div>

      {problem ? null : (
        // The same math keys as under a formula being typed, in an island of their own so the bar stays as wide as it was.
        <div
          role="toolbar"
          aria-label="Math keys"
          data-floating-bar=""
          data-testid="solve-math-keys"
          className={`${ISLAND} pointer-events-auto`}
        >
          <MathInsertKeys target={() => lastBox.current ?? left.current} />
        </div>
      )}
      <div
        role="toolbar"
        aria-label="Equation tools"
        data-floating-bar=""
        data-testid="solve-bar"
        className={`${ISLAND} pointer-events-auto`}
      >
        <Button
          variant="primary"
          icon={<Check size={20} />}
          onClick={check}
          disabled={Boolean(problem) || draftEmpty}
          data-solve-check=""
          className="min-h-(--mc-size-target-key)"
        >
          Check
        </Button>
        {hintsOn ? (
          <Button
            iconOnly
            variant="quiet"
            icon={<Lightbulb size={20} />}
            aria-label={hintLevel >= 2 ? "Show me the next step" : hintLevel === 1 ? "Another hint" : "Hint"}
            disabled={Boolean(problem) || !hint}
            onClick={nextHint}
            data-solve-hint=""
          />
        ) : null}
        <Button
          iconOnly
          variant="quiet"
          icon={<Undo2 size={20} />}
          aria-label="Previous step"
          disabled={Boolean(problem) || !steps.length}
          onClick={takeBack}
          data-solve-previous=""
        />
        {read.supported ? (
          read.speaking ? (
            <Button
              iconOnly
              variant="quiet"
              icon={<Square size={18} />}
              aria-label="Stop reading"
              onClick={read.stop}
            />
          ) : (
            <Button
              iconOnly
              variant="quiet"
              icon={<Volume2 size={20} />}
              aria-label="Read the steps aloud"
              onClick={() => read.read(readAloud())}
            />
          )
        ) : null}
        <span aria-hidden="true" className="mx-1 my-1.5 w-px self-stretch bg-line" />
        <Menu iconOnly variant="quiet" icon={<MoreHorizontal size={20} />} aria-label="More" items={more} />
      </div>
    </div>
  );
}

/** The dashed rule between lines. */
function Rule() {
  return <div aria-hidden="true" className="col-span-full border-t border-dashed border-line" />;
}

/** A line's mark: a green check ("Correct") or a red X ("Not right yet") on a 28 px disc. Shapes, so not color alone. */
function MarkView({ mark }: { mark: Mark }) {
  if (!mark) return null;
  const ok = mark === "ok";
  return (
    <span
      role="img"
      aria-label={ok ? "Correct" : "Not right yet"}
      data-mark={mark}
      className={`inline-flex size-7 items-center justify-center rounded-full ${ok ? "bg-ok-bg text-ok" : "bg-surface-2 text-danger"}`}
    >
      {ok ? <Check size={16} strokeWidth={3} aria-hidden="true" /> : <X size={16} strokeWidth={3} aria-hidden="true" />}
    </span>
  );
}
