import type { MathfieldElement } from "mathlive";
import { useEffect, useRef, type CSSProperties } from "react";
import "../../math/mathlive-setup";
import { plainLetters } from "../../math/mathlive-setup";
import { MATH_CLOSE, MATH_OPEN, splitInlineMath } from "../../doc/inlineMath";
import type { ObjectId, Point } from "../../doc/types";
import { LINE_HEIGHT } from "./drawing";

/**
 * Editing text in place on the new board (docs/canvas-plan.md, section 3, step 13): an HTML `textarea` in
 * the board's HTML layer, so it's scaled and moved with the board, in the board's font, over the text it
 * edits (whose own drawing is hidden meanwhile). Enter starts a new line; Escape, Tab or clicking away
 * finishes, as on the Excalidraw board.
 */

export interface TextEdit {
  /** The object being edited, or null for new text. */
  id: ObjectId | null;
  /**
   * "text": a text object, written from its top left; "label": the text in a shape, centered on `at`;
   * "note": the writing on a sticky note, from its top left inside the card, wrapped at `width`;
   * "name": a frame's name, one line, its baseline at `at` (Enter finishes it).
   */
  kind: "text" | "label" | "name" | "note";
  at: Point;
  fontSize: number;
  color: string;
  /** A shape's text, or a text box's, wraps at this width (canvas units). */
  width?: number;
  /** A text object's style (Ctrl + B, I, U). */
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  rotation: number;
  value: string;
  /** What screen readers call the field. */
  name: string;
  /** A text object's formula (by its place among them) to start editing in, as when it was double-clicked. */
  formula?: number;
}

export function TextEditor({
  edit,
  onFinish,
  onStyle,
}: {
  edit: TextEdit;
  onFinish(value: string): void;
  /** Ctrl + B, I or U while typing text. */
  onStyle?(key: "bold" | "italic" | "underline"): void;
}) {
  // A text object's text can hold formulas (Alt + =), so it's edited in a box that can show them.
  if (edit.kind === "text") return <TextWithMathEditor edit={edit} onFinish={onFinish} onStyle={onStyle} />;
  return <PlainTextEditor edit={edit} onFinish={onFinish} />;
}

function PlainTextEditor({ edit, onFinish }: { edit: TextEdit; onFinish(value: string): void }) {
  const field = useRef<HTMLTextAreaElement>(null);
  const done = useRef(false);
  useEffect(() => {
    const el = field.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    // Editing what's there puts the caret at its end.
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);
  const finish = () => {
    if (done.current || !field.current) return;
    done.current = true;
    onFinish(field.current.value);
  };
  const style: CSSProperties = {
    left: edit.at.x,
    top: edit.at.y,
    fontSize: edit.fontSize,
    lineHeight: LINE_HEIGHT,
    color: edit.color,
    ...(edit.kind === "label"
      ? { width: edit.width, textAlign: "center", transform: `translate(-50%, -50%) rotate(${edit.rotation}deg)` }
      : edit.kind === "note"
        ? {
            width: edit.width,
            ...(edit.rotation ? { transform: `rotate(${edit.rotation}deg)`, transformOrigin: "0 0" } : {}),
          }
        : edit.kind === "name"
          ? { transform: "translateY(-100%)", whiteSpace: "nowrap" }
          : edit.rotation
            ? { transform: `rotate(${edit.rotation}deg)`, transformOrigin: "0 0" }
            : {}),
  };
  return (
    <textarea
      ref={field}
      className="mc-text-editor"
      data-kind={edit.kind}
      data-editing-id={edit.id ?? ""}
      aria-label={edit.name}
      defaultValue={edit.value}
      rows={1}
      spellCheck
      style={style}
      onBlur={finish}
      onKeyDown={(e) => {
        if (edit.kind === "name" && e.key === "Enter") {
          e.preventDefault();
          e.stopPropagation();
          finish();
          return;
        }
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          finish();
        }
      }}
    />
  );
}

/**
 * A text object's editor, which can hold formulas as Word's does (the owner's request, 30 November 2026):
 * a `contenteditable` box of plain text, with each formula a MathLive field in the line, on a light blue
 * highlight. Alt + = starts a formula where the caret is; inside it, typing is math; the right arrow at its
 * end, Enter, Escape or Tab goes back to the text after it (as Word does), and an emptied formula goes away.
 * Enter in the text starts a new line; Escape, Tab or clicking away finishes. Pasting puts in plain text.
 * What's typed goes back into the document as text with `\(…\)` around each formula (inlineMath.ts).
 */
/** Ctrl + B, I, U, by the key's place. */
const TEXT_STYLE_KEYS: Record<string, "bold" | "italic" | "underline"> = {
  KeyB: "bold",
  KeyI: "italic",
  KeyU: "underline",
};

function TextWithMathEditor({
  edit,
  onFinish,
  onStyle,
}: {
  edit: TextEdit;
  onFinish(value: string): void;
  onStyle?(key: "bold" | "italic" | "underline"): void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const done = useRef(false);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.replaceChildren(...contentOf(edit.value));
    el.focus({ preventScroll: true });
    // Editing what's there puts the caret at its end.
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    // Or in the formula that was double-clicked, once it's in the page.
    const chip =
      edit.formula === undefined ? null : el.querySelectorAll<HTMLElement>(".mc-inline-math-editor")[edit.formula];
    if (chip) requestAnimationFrame(() => enterFormula(chip, "end"));
    // Set up once: the box's contents are the editor's own from here on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const finish = () => {
    if (done.current || !box.current) return;
    done.current = true;
    onFinish(serialized(box.current));
  };

  const style: CSSProperties = {
    left: edit.at.x,
    top: edit.at.y,
    fontSize: edit.fontSize,
    lineHeight: LINE_HEIGHT,
    color: edit.color,
    fontWeight: edit.bold ? 700 : undefined,
    fontStyle: edit.italic ? "italic" : undefined,
    textDecoration: edit.underline ? "underline" : undefined,
    // A text box wraps at its width, as it's drawn; text without one is as wide as its lines.
    ...(edit.width ? { width: edit.width, whiteSpace: "pre-wrap", overflowWrap: "anywhere" } : {}),
    ...(edit.rotation ? { transform: `rotate(${edit.rotation}deg)`, transformOrigin: "0 0" } : {}),
  };
  return (
    <div
      ref={box}
      className="mc-text-editor mc-rich-text-editor"
      data-kind={edit.kind}
      data-editing-id={edit.id ?? ""}
      role="textbox"
      aria-multiline="true"
      aria-label={`${edit.name} (Alt plus equals starts a formula)`}
      tabIndex={0}
      contentEditable
      suppressContentEditableWarning
      spellCheck
      style={style}
      onBlur={(e) => {
        // Into a formula inside the box isn't leaving it.
        if (e.relatedTarget instanceof Node && box.current?.contains(e.relatedTarget)) return;
        // A formula's own menu or keyboard can take the focus for a moment: finish only if it's gone elsewhere.
        setTimeout(() => {
          if (box.current && !box.current.contains(document.activeElement)) finish();
        });
      }}
      onKeyDown={(e) => {
        const inFormula = e.target instanceof Element && e.target.tagName === "MATH-FIELD";
        if (e.altKey && (e.key === "=" || e.code === "Equal") && !inFormula) {
          e.preventDefault();
          startFormula(box.current!);
          return;
        }
        if (inFormula) return;
        // Ctrl + B, I and U make the whole text bold, italic or underlined (the owner's request).
        const style = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey ? TEXT_STYLE_KEYS[e.code] : undefined;
        if (style) {
          e.preventDefault();
          e.stopPropagation();
          onStyle?.(style);
          return;
        }
        if (e.key === "Escape" || e.key === "Tab") {
          e.preventDefault();
          e.stopPropagation();
          finish();
          return;
        }
        if (e.key === "Enter") {
          e.preventDefault();
          insertAtCaret(box.current!, document.createElement("br"));
          return;
        }
        // An arrow key beside a formula goes into it, to edit it (the owner's request), at its near end.
        if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey) {
          const chip = formulaBeside(box.current!, e.key === "ArrowLeft" ? "before" : "after");
          if (chip) {
            e.preventDefault();
            enterFormula(chip, e.key === "ArrowLeft" ? "end" : "start");
          }
        }
      }}
      onPaste={(e) => {
        if (e.target instanceof Element && e.target.tagName === "MATH-FIELD") return;
        e.preventDefault();
        const text = e.clipboardData.getData("text/plain");
        if (text) insertAtCaret(box.current!, ...contentOf(text));
      }}
    />
  );
}

/** The editor's nodes for some text: its words, a line break for each new line, a field for each formula. */
function contentOf(text: string): Node[] {
  const nodes: Node[] = [];
  text.split(/\r?\n/).forEach((line, i) => {
    if (i) nodes.push(document.createElement("br"));
    for (const piece of splitInlineMath(line)) {
      nodes.push(piece.kind === "text" ? document.createTextNode(piece.value) : formulaChip(piece.latex));
    }
  });
  return nodes;
}

/** A formula in the text: a MathLive field, on its highlight, that the text's caret goes round. */
function formulaChip(latex: string): HTMLElement {
  const chip = document.createElement("span");
  chip.className = "mc-inline-math mc-inline-math-editor";
  chip.contentEditable = "false";
  const field = document.createElement("math-field") as MathfieldElement;
  field.setAttribute("aria-label", "Formula");
  field.mathVirtualKeyboardPolicy = "manual";
  field.value = latex;
  chip.append(field);
  // A press on its highlight, beside the formula itself, edits it too (the owner's request).
  chip.addEventListener("mousedown", (e) => {
    if (e.target === field || field.contains(e.target as Node)) return;
    e.preventDefault();
    enterFormula(chip, "end");
  });
  // Once the field is in the page: letters stay letters, and leaving it goes back to the text beside it.
  queueMicrotask(() => {
    if (field.isConnected) plainLetters(field);
  });
  field.addEventListener("move-out", (e) => {
    e.preventDefault();
    const direction = (e as CustomEvent<{ direction: string }>).detail.direction;
    leaveFormula(chip, direction === "backward" || direction === "upward" ? "before" : "after");
  });
  field.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === "Escape" || e.key === "Tab") {
      e.preventDefault();
      e.stopPropagation();
      leaveFormula(chip, e.shiftKey && e.key === "Tab" ? "before" : "after");
    }
  });
  field.addEventListener("focusout", () => {
    // An emptied formula goes away when the caret leaves it.
    setTimeout(() => {
      if (!field.value.trim() && document.activeElement !== field) chip.remove();
    });
  });
  return chip;
}

/** Puts the caret in a formula, at its start or end, to edit it. */
function enterFormula(chip: HTMLElement, end: "start" | "end") {
  const field = chip.querySelector<MathfieldElement>("math-field");
  if (!field) return;
  field.focus();
  field.executeCommand(end === "start" ? "moveToMathfieldStart" : "moveToMathfieldEnd");
}

/**
 * The formula right beside the caret in the text, before or after it (with nothing but the zero-width
 * spaces the caret stands on between them), if the caret is in the text with nothing selected.
 */
function formulaBeside(box: HTMLElement, side: "before" | "after"): HTMLElement | null {
  const selection = window.getSelection();
  if (!selection?.rangeCount || !selection.isCollapsed) return null;
  const { startContainer: node, startOffset: offset } = selection.getRangeAt(0);
  if (!box.contains(node)) return null;
  const blank = (s: string) => /^\u200b*$/.test(s);
  let next: Node | null;
  if (node instanceof Text) {
    const rest = side === "after" ? node.data.slice(offset) : node.data.slice(0, offset);
    if (!blank(rest)) return null;
    next = side === "after" ? node.nextSibling : node.previousSibling;
  } else {
    next = side === "after" ? (node.childNodes[offset] ?? null) : (node.childNodes[offset - 1] ?? null);
  }
  // Past a zero-width space standing alone between the caret and the formula.
  while (next instanceof Text && blank(next.data)) next = side === "after" ? next.nextSibling : next.previousSibling;
  return next instanceof HTMLElement && next.classList.contains("mc-inline-math-editor") ? next : null;
}

/** Starts a new formula where the caret is (Alt + =), with the caret in it. */
function startFormula(box: HTMLElement) {
  const chip = formulaChip("");
  insertAtCaret(box, chip);
  requestAnimationFrame(() => chip.querySelector<MathfieldElement>("math-field")?.focus());
}

/** Back to the text, the caret just before or after the formula; an empty one goes away. */
function leaveFormula(chip: HTMLElement, side: "before" | "after") {
  const box = chip.closest<HTMLElement>(".mc-rich-text-editor");
  const field = chip.querySelector<MathfieldElement>("math-field");
  if (!box) return;
  const range = document.createRange();
  if (!field?.value.trim()) {
    const prev = chip.previousSibling;
    const next = chip.nextSibling;
    chip.remove();
    if (prev) range.setStartAfter(prev);
    else if (next) range.setStartBefore(next);
    else range.selectNodeContents(box);
  } else {
    // A character to stand on beside the formula, so the caret has somewhere to be.
    const sibling = side === "after" ? chip.nextSibling : chip.previousSibling;
    if (!(sibling instanceof Text)) {
      const space = document.createTextNode("\u200b");
      if (side === "after") chip.after(space);
      else chip.before(space);
    }
    if (side === "after") range.setStartAfter(chip);
    else range.setStartBefore(chip);
  }
  range.collapse(true);
  box.focus({ preventScroll: true });
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

/** Puts nodes where the caret is in `box` (at its end if the caret is elsewhere), the caret after them. */
function insertAtCaret(box: HTMLElement, ...nodes: Node[]) {
  const selection = window.getSelection();
  let range = selection && selection.rangeCount ? selection.getRangeAt(0) : null;
  if (!range || !box.contains(range.commonAncestorContainer)) {
    range = document.createRange();
    range.selectNodeContents(box);
    range.collapse(false);
  }
  range.deleteContents();
  const last = nodes[nodes.length - 1];
  for (const node of [...nodes].reverse()) range.insertNode(node);
  // Inserting inside a text node splits it, which can leave an empty text node after what was put in.
  while (last?.nextSibling instanceof Text && !last.nextSibling.data) last.nextSibling.remove();
  // A line break at the very end needs something after it to show the new line (else Enter seems to need
  // pressing twice: the owner's report).
  if (last instanceof HTMLBRElement && !last.nextSibling) last.after(document.createElement("br"));
  if (last) {
    const after = document.createRange();
    after.setStartAfter(last);
    after.collapse(true);
    selection?.removeAllRanges();
    selection?.addRange(after);
  }
}

/** The editor's text for the document: words, `\n` for each line break, `\(…\)` round each formula. */
function serialized(box: HTMLElement): string {
  let out = "";
  const walk = (node: Node) => {
    if (node instanceof Text) out += (node.textContent ?? "").replace(/\u200b/g, "");
    else if (node instanceof HTMLBRElement) out += "\n";
    else if (node instanceof HTMLElement && node.classList.contains("mc-inline-math-editor")) {
      const latex = node.querySelector<MathfieldElement>("math-field")?.value ?? "";
      if (latex.trim()) out += `${MATH_OPEN}${latex}${MATH_CLOSE}`;
    } else if (node instanceof HTMLElement) {
      // A browser may wrap a new line in a <div>.
      if (node.tagName === "DIV" && out && !out.endsWith("\n")) out += "\n";
      node.childNodes.forEach(walk);
    }
  };
  box.childNodes.forEach(walk);
  // Empty lines at the end (and the break that keeps a last line showing) aren't kept.
  return out.replace(/\n+$/, "");
}
