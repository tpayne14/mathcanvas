import type { MathfieldElement } from "mathlive";
import { Check, Hand, Keyboard } from "lucide-react";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import type { CanvasController } from "../canvas";
import {
  DEFAULT_EQUATION_FONT_SIZE,
  DEFAULT_GEOMETRY_SIZE,
  DEFAULT_GRAPH_SIZE,
  DEFAULT_NUMBER_LINE_SIZE,
} from "../doc/factories";
import { plainLetters } from "../math/mathlive-setup";
import { Button } from "./base";
import { focusField } from "./focusField";
import { rememberedTextSize } from "../settings/settings";
import { setEquationDraft } from "./canvasEditing";
import type { InlineEdit, Placed } from "./inlineEdit";
import type { PlacementTool } from "./tools";
import { onVirtualReturn } from "./math/virtualReturn";
import { useKeyboardInset } from "./math/useKeyboardInset";
import { bigKeyboardChosen, showMathKeyboard } from "./math/keyboardPolicy";

/** What the island under a formula inserts (the canvas's Placing a formula). */
const INSERTS = [
  { name: "Fraction", shown: "a⁄b", latex: "\\frac{#@}{#?}" },
  { name: "Power", shown: "x²", latex: "#@^{#?}" },
  { name: "Square root", shown: "√", latex: "\\sqrt{#0}" },
  { name: "Pi", shown: "π", latex: "\\pi" },
  // Cases, for a graph's piecewise function: y = then this, an expression and where it holds on each row.
  {
    name: "Piecewise",
    shown: "{",
    latex: "\\begin{cases}\\placeholder{}&\\placeholder{}\\\\\\placeholder{}&\\placeholder{}\\end{cases}",
    graphOnly: true,
  },
] as const satisfies readonly { name: string; shown: string; latex: string; graphOnly?: boolean }[];

/** A drag shorter than this (screen pixels) is a click: the graph gets its default size. */
const CLICK_SLOP = 8;
/** A press this soon after the field opens is the second click of a double-click, not clicking away. */
const DOUBLE_CLICK_MS = 500;
const MIN_GRAPH = 120;

/**
 * Covers the canvas while the Formula, Graph or Geometry tool is chosen. A click
 * places a formula; a drag draws a graph's or a geometry's box (a click gives the
 * default size). Scrolling still moves the board.
 */
export function PlacementLayer(props: {
  tool: PlacementTool;
  canvas: RefObject<CanvasController | null>;
  onPlace(placed: Placed): void;
}) {
  const { tool, canvas, onPlace } = props;
  const layer = useRef<HTMLDivElement>(null);
  /** The drag in screen pixels; `left`/`top` is where the layer starts on screen. */
  const [drag, setDrag] = useState<{
    x0: number;
    y0: number;
    x1: number;
    y1: number;
    left: number;
    top: number;
  } | null>(null);

  useEffect(() => {
    const el = layer.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      canvas.current?.forwardWheel(e);
    };
    // A touch screen tap sends mouse events after it; keep them from moving focus.
    const onMouseDown = (e: MouseEvent) => e.preventDefault();
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("mousedown", onMouseDown);
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("mousedown", onMouseDown);
    };
  }, [canvas]);

  const down = (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    // Focus stays put, and a touch screen's tap sends no mouse events afterwards:
    // either would land on the board once the field opens and take its focus.
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const { left, top } = e.currentTarget.getBoundingClientRect();
    setDrag({ x0: e.clientX, y0: e.clientY, x1: e.clientX, y1: e.clientY, left, top });
  };
  const move = (e: ReactPointerEvent) => {
    if (drag) setDrag({ ...drag, x1: e.clientX, y1: e.clientY });
  };
  const up = (e: ReactPointerEvent) => {
    const view = canvas.current;
    if (!drag || !view) return;
    setDrag(null);
    const start = view.toScene(drag.x0, drag.y0);
    if (tool === "formula") {
      onPlace({
        kind: "formula",
        position: start,
        latex: "",
        fontSize: rememberedTextSize("equation", DEFAULT_EQUATION_FONT_SIZE),
      });
      return;
    }
    const zoom = view.getZoom();
    const dx = e.clientX - drag.x0;
    const dy = e.clientY - drag.y0;
    // The Graph tool's graphs are on the plane; the Number line tool's are number lines (the owner's request),
    // as long as they're dragged (their height is a row for each line, so only the drag's length counts).
    const line = tool === "numberLine";
    const what =
      tool === "geometry"
        ? ({ kind: "geometry" } as const)
        : ({ kind: "graph", display: line ? "numberLine" : "plane" } as const);
    if (Math.abs(dx) < CLICK_SLOP && Math.abs(dy) < CLICK_SLOP) {
      const size = tool === "geometry" ? DEFAULT_GEOMETRY_SIZE : line ? DEFAULT_NUMBER_LINE_SIZE : DEFAULT_GRAPH_SIZE;
      onPlace({ ...what, position: start, size });
      return;
    }
    const corner = view.toScene(Math.min(drag.x0, e.clientX), Math.min(drag.y0, e.clientY));
    onPlace({
      ...what,
      position: corner,
      size: {
        width: Math.max(MIN_GRAPH, Math.round(Math.abs(dx) / zoom)),
        height: line ? DEFAULT_NUMBER_LINE_SIZE.height : Math.max(MIN_GRAPH, Math.round(Math.abs(dy) / zoom)),
      },
    });
  };

  return (
    <div
      ref={layer}
      data-testid="placement-layer"
      className="absolute inset-0 z-[5] cursor-crosshair touch-none"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={() => setDrag(null)}
    >
      {drag && tool !== "formula" ? (
        <div
          aria-hidden="true"
          className="absolute rounded-sm border-2 border-dashed border-accent"
          style={{
            left: Math.min(drag.x0, drag.x1) - drag.left,
            top: Math.min(drag.y0, drag.y1) - drag.top,
            width: Math.abs(drag.x1 - drag.x0),
            height: Math.abs(drag.y1 - drag.y0),
          }}
        />
      ) : null}
    </div>
  );
}

/**
 * Types math right where it will go, like Excalidraw's text: Enter, Escape or
 * clicking away finishes. For a graph, its box is outlined and the field takes
 * its first function.
 */
export function InlineMathEditor(props: {
  edit: InlineEdit;
  /** Where `edit.position` is on screen, and the canvas zoom, when editing started. */
  at: { x: number; y: number };
  zoom: number;
  /** `byKeyboard`: finished with Enter or Escape, so focus should go back to the canvas. */
  onDone(latex: string, byKeyboard: boolean): void;
  /** A new graph only: finishes it with what's typed and opens it in Interactive graphing. */
  onInteractive?(latex: string): void;
}) {
  const { edit, at, zoom } = props;
  // On a phone the math keyboard is half the screen: the field moves up above it.
  const keyboardInset = useKeyboardInset();
  const field = useRef<MathfieldElement | null>(null);
  const holder = useRef<HTMLDivElement>(null);
  const finished = useRef(false);
  const finishRef = useRef<(byKeyboard: boolean) => void>(() => {});
  const [openedAt] = useState(() => performance.now());
  const shield = useRef<HTMLDivElement>(null);

  // The board stays still under the field while typing (the field doesn't follow it),
  // and Ctrl + scroll mustn't zoom the whole page instead.
  useEffect(() => {
    const el = shield.current;
    if (!el) return;
    const stop = (e: WheelEvent) => e.preventDefault();
    el.addEventListener("wheel", stop, { passive: false });
    return () => el.removeEventListener("wheel", stop);
  }, []);
  const onDone = useRef(props.onDone);
  useEffect(() => {
    onDone.current = props.onDone;
  });

  useEffect(() => {
    const el = field.current;
    if (!el) return;
    el.value = edit.latex ?? "";
    if (edit.kind === "graph") el.placeholder = edit.display === "numberLine" ? "x>" : "y=";
    plainLetters(el);
    el.mathVirtualKeyboardPolicy = bigKeyboardChosen() ? "manual" : "auto";
    const finish = (byKeyboard: boolean) => {
      if (finished.current) return;
      finished.current = true;
      onDone.current(el.value, byKeyboard);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.key === "Enter" && !e.shiftKey) || e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        // A frame later, once the field has taken in every key typed before this one.
        requestAnimationFrame(() => finish(true));
      }
    };
    const onFocusOut = () => {
      // MathLive's on-screen keyboard keeps focus in the field; anything else is
      // "clicking away", except the Interactive graphing button beside it.
      requestAnimationFrame(() => {
        if (!holder.current?.contains(document.activeElement)) finish(false);
      });
    };
    // An equation being edited tells the graph linked to it what's typed, as it's typed.
    const onInput = () => {
      if (edit.kind === "formula" && edit.id) setEquationDraft(edit.id, el.value);
    };
    el.addEventListener("input", onInput);
    el.addEventListener("keydown", onKeyDown, true);
    el.addEventListener("focusout", onFocusOut);
    const stopReturn = onVirtualReturn(el, () => finish(true));
    finishRef.current = finish;
    // If something takes focus as the field opens (the end of the click or tap
    // that placed it, or a busy computer), it's given back until the field has it.
    const stopFocusing = focusField(el, () => finished.current);
    return () => {
      stopFocusing();
      stopReturn();
      el.removeEventListener("input", onInput);
      el.removeEventListener("keydown", onKeyDown, true);
      el.removeEventListener("focusout", onFocusOut);
      if (edit.kind === "formula" && edit.id) setEquationDraft(edit.id, null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one editor per edit
  }, []);

  const isGraph = edit.kind === "graph";
  const interactive = isGraph && props.onInteractive ? props.onInteractive : null;
  const label = isGraph
    ? edit.display === "numberLine"
      ? "Inequality for the new number line, like x > 3. Enter to finish."
      : "Function for the new graph, like y = 2x + 1. Enter to finish."
    : edit.id
      ? "Edit the formula. Enter to finish."
      : "Type a formula. Enter to finish.";
  return (
    <>
      {/* Covers the board while typing. Pressing it is clicking away (back to the
          board), except the second press of a double-click, which would
          otherwise reach the board and open a text box there. */}
      <div
        aria-hidden="true"
        ref={shield}
        data-testid="inline-math-shield"
        className="absolute inset-0 z-[5] touch-none"
        onPointerDown={(e) => {
          e.preventDefault();
          const doubleClick =
            performance.now() - openedAt < DOUBLE_CLICK_MS && Math.hypot(e.clientX - at.x, e.clientY - at.y) < 16;
          if (!doubleClick) finishRef.current(true);
        }}
        onMouseDown={(e) => e.preventDefault()}
      />
      {isGraph ? (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed z-[6] rounded-sm border-2 border-dashed border-accent"
          style={{ left: at.x, top: at.y, width: edit.size.width * zoom, height: edit.size.height * zoom }}
        />
      ) : null}
      {/* Escape is caught here for the island's buttons; the div itself isn't a control. */}
      {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions */}
      <div
        ref={holder}
        className="fixed z-[7] flex flex-col items-start gap-2"
        onKeyDown={(e) => {
          // Escape from the island's buttons finishes too, as it does in the field.
          if (e.key === "Escape" && e.target !== field.current) {
            e.preventDefault();
            finishRef.current(true);
          }
        }}
        style={{ left: at.x, top: keyboardInset ? Math.min(at.y, window.innerHeight - keyboardInset - 96) : at.y }}
      >
        <math-field
          ref={field}
          aria-label={label}
          data-testid="inline-math"
          className="min-w-24 rounded-(--mc-radius) border-0 bg-bg px-2 py-0.5 text-fg shadow-[0_0_0_2px_var(--mc-accent),var(--mc-shadow)]"
          style={{ fontSize: isGraph ? undefined : Math.max(16, edit.fontSize * zoom) }}
        />
        {/* The canvas's Placing a formula: a small island under the field for what's hard to type, and Done. No
            Cancel: clicking away or Escape does that. Pressing these never takes the focus from the field. */}
        <div
          role="toolbar"
          aria-label="Formula"
          className="flex flex-wrap items-center gap-(--mc-size-gap) rounded-(--mc-radius-lg) border border-solid border-line bg-bg p-1 shadow-(--mc-shadow)"
          // On a narrow screen it wraps rather than run off the edge.
          style={{ maxWidth: Math.max(160, window.innerWidth - at.x - 8) }}
          onMouseDown={(e) => e.preventDefault()}
        >
          {INSERTS.filter((item) => isGraph || !("graphOnly" in item)).map((item) => (
            <Button
              key={item.name}
              variant="quiet"
              // The visible symbol is in the name too (WCAG 2.5.3), so someone who says what they see is understood.
              aria-label={
                item.shown.length > 1 && /[a-z]/i.test(item.shown)
                  ? `${item.shown} ${item.name.toLowerCase()}`
                  : item.name
              }
              tooltip={item.name}
              className="px-1.5 font-sans text-[1.0625rem]"
              onClick={() => {
                field.current?.executeCommand(["insert", item.latex]);
                field.current?.focus();
              }}
            >
              <span aria-hidden="true">{item.shown}</span>
            </Button>
          ))}
          <Button
            variant="quiet"
            iconOnly
            icon={<Keyboard size={20} />}
            aria-label="Math keyboard"
            onClick={() => {
              showMathKeyboard(true);
              field.current?.focus();
            }}
          />
          <span aria-hidden="true" className="mx-0.5 w-px self-stretch bg-line" />
          {interactive ? (
            <Button
              variant="quiet"
              icon={<Hand size={18} />}
              title="Place points, lines and shading by dragging them onto a bigger graph"
              data-inline-interactive=""
              onClick={() => {
                if (finished.current) return;
                finished.current = true;
                interactive(field.current?.value ?? "");
              }}
              onBlur={() =>
                requestAnimationFrame(() => {
                  if (!holder.current?.contains(document.activeElement)) finishRef.current(false);
                })
              }
            >
              Interactive graphing
            </Button>
          ) : null}
          <Button variant="primary" icon={<Check size={18} />} onClick={() => finishRef.current(false)}>
            Done
          </Button>
        </div>
      </div>
    </>
  );
}
