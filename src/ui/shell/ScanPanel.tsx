import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, Check, Keyboard, X } from "lucide-react";
import { useScan } from "../../access/scanState";
import { isTypingTarget, keyName } from "../../access/scanning";
import { doneTyping, showKeyboard } from "../../access/typing";
import { useSettings } from "../../settings/settings";
import { keyboardTarget, useBigKeyboard } from "../math/bigKeyboard";
import { Button } from "../base";
import { ISLAND } from "../base/styles";
import { placeClear } from "./panelPlacement";

/**
 * The scanning panel (roadmap 2.2): shown while switch scanning is on. It says where the ring is, and holds the
 * two items every level ends with: Back (one level up, not at the top) and Exit scanning. They are real buttons, so
 * a mouse or a finger can press them too; the scanner finds them by `data-scan-back` and `data-scan-exit`.
 */
export function ScanPanel() {
  const mode = useSettings((s) => s.scanning);
  if (mode === "off") return null;
  return (
    <>
      <TopPanel />
      <TypingPanel />
    </>
  );
}

/** Where the ring is, with Back and Exit scanning. */
function TopPanel() {
  const { state, controls } = useScan();
  return (
    <div
      role="group"
      aria-label="Switch scanning"
      data-scan-skip=""
      data-testid="scan-panel"
      className={`${ISLAND} pointer-events-auto fixed top-20 left-1/2 z-(--mc-z-top) -translate-x-1/2 items-center`}
    >
      <span className="px-2 font-semibold" data-testid="scan-label">
        {state.active ? state.label : "Scanning is stopped"}
      </span>
      {state.depth > 0 ? (
        <Button data-scan-back="" icon={<ArrowLeft size={20} />} onClick={() => controls.back?.()}>
          Back
        </Button>
      ) : null}
      <Button data-scan-exit="" icon={<X size={20} />} onClick={() => controls.exit?.()}>
        Exit scanning
      </Button>
    </div>
  );
}

/** A press on the panel leaves the focus in the box. */
const keepFocus = (e: { preventDefault(): void }) => e.preventDefault();

/**
 * The panel beside a text or math box being typed in (Step M5), so a switch user is never stuck in it: Done typing
 * (Escape) and Keyboard (Alt + K). The ring moves over them, and the switch chooses with Alt held, since the plain
 * keys type; the panel says which keys. Clicking it doesn't take the focus out of the box.
 */
function TypingPanel() {
  const { state, field } = useScan();
  const scanning = useSettings((s) => s.scanning);
  const next = useSettings((s) => s.scanKeyNext);
  const select = useSettings((s) => s.scanKeySelect);
  const typingKeys = useSettings((s) => s.typingKeys);
  const keyboardHeight = useBigKeyboard((s) => s.height);
  if (!state.typing || !field) return null;
  const below = field.top + field.height + 8 + 140 < window.innerHeight - keyboardHeight;
  const alt = typingKeys === "type" ? "Hold Alt and press " : "Press ";
  const how =
    scanning === "two"
      ? `${alt}${keyName(next)} to move, ${keyName(select)} to choose.`
      : `${alt}${keyName(select)} to choose.`;
  return (
    <div
      role="group"
      aria-label="Typing"

      data-scan-typing=""
      data-testid="typing-panel"
      className={`${ISLAND} pointer-events-auto fixed z-(--mc-z-top) max-w-[min(26rem,calc(100vw-1rem))] flex-wrap items-center`}
      style={{
        left: Math.max(8, Math.min(field.left, window.innerWidth - 8 - 416)),
        ...(below ? { top: field.top + field.height + 8 } : { bottom: window.innerHeight - field.top + 8 }),
      }}
    >
      <Button icon={<Check size={20} />} onMouseDown={keepFocus} onClick={doneTyping}>
        Done typing
      </Button>
      <Button icon={<Keyboard size={20} />} onMouseDown={keepFocus} onClick={showKeyboard}>
        Keyboard
      </Button>
      <p className="m-0 basis-full px-1 text-(length:--mc-text-sm) text-muted">
        {how} Typed: Esc is Done typing, Alt + K is Keyboard.
      </p>
    </div>
  );
}

/** The box being typed in, as a whole (its math field or text editor), as a place for a panel to sit beside. */
function boxOf(el: Element | null) {
  const box = el?.closest("math-field,.mc-text-editor,textarea,input") ?? el;
  const r = box?.getBoundingClientRect();
  if (!r || r.width <= 0) return null;
  // While solving step by step, the bar of Check and Hint sits right under the box: the panel goes around it.
  const s = el?.closest("[data-solving]")?.getBoundingClientRect();
  const around = s && s.width > 0 ? { left: s.left, top: s.top, width: s.width, height: s.height } : null;
  return { left: r.left, top: r.top, width: r.width, height: r.height, around };
}

/**
 * The same small panel for someone who uses dwell and not scanning: while a text or math box is being typed in, a
 * Keyboard button beside it opens the big-key keyboard (or MathLive's), pressed by resting the pointer on it. With
 * scanning on, the typing panel is shown instead.
 */
export function DwellKeyboardPanel() {
  const dwell = useSettings((s) => s.dwell);
  const scanning = useSettings((s) => s.scanning);
  const keyboardHeight = useBigKeyboard((s) => s.height);
  const [field, setField] = useState<ReturnType<typeof boxOf>>(null);
  const on = dwell && scanning === "off";
  useEffect(() => {
    if (!on) return;
    const read = () => {
      const el = document.activeElement;
      setField(el && isTypingTarget(el) && keyboardTarget(el) ? boxOf(el) : null);
    };
    const later = () => setTimeout(read);
    read();
    document.addEventListener("focusin", read);
    document.addEventListener("focusout", later);
    window.addEventListener("resize", read);
    return () => {
      document.removeEventListener("focusin", read);
      document.removeEventListener("focusout", later);
      window.removeEventListener("resize", read);
      setField(null);
    };
  }, [on]);
  const panel = useRef<HTMLDivElement>(null);
  const [clear, setClear] = useState<{ left: number; top: number } | null>(null);
  // Clear of every floating bar (the formula's edit menu, the dock, the context bar) and of the keyboard: measured
  // after it is drawn, and again while it is up, since the bars come and go.
  useLayoutEffect(() => {
    const el = panel.current;
    if (!on || !field || !el) return;
    const place = () => {
      const size = { width: el.offsetWidth, height: el.offsetHeight };
      const avoid = [...document.querySelectorAll<HTMLElement>("[data-floating-bar], [data-typing-island]")]
        .filter(
          (bar) =>
            bar !== el && !el.contains(bar) && !bar.contains(el) && getComputedStyle(bar).visibility !== "hidden",
        )
        .map((bar) => bar.getBoundingClientRect())
        .filter((r) => r.width > 0 && r.height > 0)
        .map((r) => ({ left: r.left, top: r.top, width: r.width, height: r.height }));
      // The object being edited (its equation hides under the field) is not covered either (T48).
      for (const object of document.querySelectorAll(
        ".mc-objects > [data-editing], .mc-board-html > .mc-text-math[data-editing]",
      )) {
        const r = object.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) avoid.push({ left: r.left, top: r.top, width: r.width, height: r.height });
      }
      // The box may have moved since it took the focus (the editor lifts above the keyboard): read it again.
      const active = document.activeElement;
      const now = active && isTypingTarget(active) && keyboardTarget(active) ? (boxOf(active) ?? field) : field;
      const next = placeClear(
        size,
        now.around ? { ...now.around } : now,
        avoid,
        { width: window.innerWidth, height: window.innerHeight },
        window.innerHeight - keyboardHeight - 8,
      );
      setClear((was) => (was && was.left === next.left && was.top === next.top ? was : next));
    };
    place();
    const timer = setInterval(place, 300);
    return () => clearInterval(timer);
  }, [on, field, keyboardHeight]);
  if (!on || !field) return null;
  const below = !field.around && field.top + field.height + 8 + 72 < window.innerHeight - keyboardHeight;
  // Beside the solving card when it is too near the top to go above it.
  const beside = field.around !== null && field.around.top < 72;
  const place = field.around
    ? beside
      ? { left: Math.min(field.around.left + field.around.width + 8, window.innerWidth - 8 - 200), top: field.top }
      : {
          left: Math.max(8, Math.min(field.around.left, window.innerWidth - 8 - 200)),
          bottom: window.innerHeight - field.around.top + 8,
        }
    : null;
  return (
    <div
      role="group"
      aria-label="Typing"
      data-testid="dwell-typing-panel"
      ref={panel}
      className={`${ISLAND} pointer-events-auto fixed z-(--mc-z-top) items-center`}
      style={
        clear ??
        place ?? {
          left: Math.max(8, Math.min(field.left, window.innerWidth - 8 - 200)),
          ...(below ? { top: field.top + field.height + 8 } : { bottom: window.innerHeight - field.top + 8 }),
        }
      }
    >
      <Button icon={<Keyboard size={20} />} onMouseDown={keepFocus} onClick={showKeyboard}>
        Keyboard
      </Button>
    </div>
  );
}
