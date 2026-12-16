import { CircleAlert, Mic, MicOff, X } from "lucide-react";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { useSettings } from "../settings/settings";
import { speechInputSupported } from "../voice/recognition";
import { micLevel, startVoice, stopVoice, toggleVoice, useVoice, type VoiceResult } from "../voice/voice";
import { Button as BaseButton, Tooltip } from "./base";
import { EquationView } from "./math/EquationView";
import { MicMeter } from "./MicMeter";

const ICON = 20;
const HOLD_KEYS = new Set([" ", "Enter"]);

/** What the mic button does: hold it (or tap it on and off, a setting) and say words. */
function useMic() {
  const listening = useVoice((s) => s.status !== "idle");
  const tap = useSettings((s) => s.voiceTap);
  const shortcut = useSettings((s) => s.voiceShortcut);
  const commands = useSettings((s) => s.voiceCommands);
  const supported = speechInputSupported();
  const how = tap ? "Press to talk, press again to stop" : "Hold to talk";
  const title = !supported
    ? "This browser can't take voice input. Use Chrome, Edge or Safari."
    : `${how}${shortcut ? (tap ? " (or Shift + Space)" : " (or hold Shift + Space)") : ""}: say words, math into a math field${commands ? ", or a command like “add equation” (“what can I say” lists them)" : ""}`;

  const onKeyDown = (e: ReactKeyboardEvent) => {
    if (tap || !supported || !HOLD_KEYS.has(e.key)) return;
    e.preventDefault();
    if (!e.repeat) startVoice();
  };
  const onKeyUp = (e: ReactKeyboardEvent) => {
    if (tap || !HOLD_KEYS.has(e.key)) return;
    e.preventDefault();
    stopVoice();
  };
  // Pressing it never takes focus, so the words go to the field the student is in.
  const handlers = {
    onPointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => {
      if (e.button !== 0) return;
      e.preventDefault();
      if (tap || !supported) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      startVoice();
    },
    onPointerUp: () => {
      if (!tap) stopVoice();
    },
    onPointerCancel: () => {
      if (!tap) stopVoice();
    },
    onClick: () => {
      if (tap) toggleVoice();
    },
    onKeyDown,
    onKeyUp,
    onContextMenu: (e: ReactMouseEvent) => e.preventDefault(),
  };
  const word = tap ? "Talk" : "Hold to talk";
  return { listening, supported, title, handlers, word };
}

/** Pressed, the label turns bold. A hidden bold copy keeps the button that wide all along, so what's beside it doesn't jump. */
function MicWord({ word }: { word: string }) {
  return (
    <span className="inline-grid">
      <span className="col-start-1 row-start-1">{word}</span>
      <span aria-hidden="true" className="invisible col-start-1 row-start-1 font-bold">
        {word}
      </span>
    </span>
  );
}

/** The mic in the top bar: a base Button, so its size follows the design system. */
export function VoiceButton({ compact = false }: { compact?: boolean }) {
  const { listening, supported, title, handlers, word } = useMic();
  const icon = supported ? <Mic size={ICON} /> : <MicOff size={ICON} />;
  const shared = {
    disabled: !supported,
    "aria-pressed": listening,
    "data-testid": "mic",
    className: "aria-pressed:border-fg aria-pressed:bg-selected aria-pressed:font-bold",
    ...handlers,
  };
  return (
    <div role="group" aria-label="Voice input" data-keeps-editing="">
      {compact ? (
        <BaseButton iconOnly icon={icon} aria-label={supported ? word : title} tooltip={title} {...shared} />
      ) : (
        <BaseButton icon={icon} title={title} {...shared}>
          <MicWord word={word} />
        </BaseButton>
      )}
    </div>
  );
}

/** How long a result stays on screen, fading away at the end: long enough to read, longer for a problem. */
const RESULT_MS = 5000;
const ERROR_MS = 8000;
/** How long it takes to fade away (at once with reduced motion). */
const FADE_MS = 700;
/** Once the pointer or the focus leaves it, how long it stays before fading. */
const AFTER_HOLD_MS = 1500;

/** While listening, only the latest words heard show, so a long sentence doesn't grow over the board. */
const HEARD_SHOWN = 80;

function latestWords(text: string): string {
  if (text.length <= HEARD_SHOWN) return text;
  const end = text.slice(-HEARD_SHOWN);
  return `…${end.slice(end.indexOf(" ") + 1)}`;
}

/** Fields words and math are spoken into. */
const FIELD = "math-field, textarea, input";

/**
 * The pill itself: small and see-through, floating over the board. The box
 * around it (placed by `className`) takes no room and lets the pointer through.
 */
function VoicePill({
  className,
  kind,
  fading = false,
  onHold,
  field = false,
  children,
}: {
  className: string;
  /** Drawn inside the command field (the Direction C design) rather than as a pill over the board. */
  field?: boolean;
  kind?: string;
  /** Fading away: its time is up. */
  fading?: boolean;
  /** The pointer or the focus came onto it (true) or left it (false): it stays while they're on it. */
  onHold?(held: boolean): void;
  children: ReactNode;
}) {
  const pill = useRef<HTMLElement>(null);
  // Always on screen (very large text can push the toolbars it sits above off the
  // bottom), and never over the field being spoken into: the pill rises just above it.
  // Placed again whenever its size changes (a font loading, words wrapping).
  useLayoutEffect(() => {
    const el = pill.current;
    if (!el || field) return;
    const place = () => {
      el.style.translate = "";
      const p = el.getBoundingClientRect();
      let lift = Math.max(0, p.bottom - (window.innerHeight - 8));
      const field = document.activeElement;
      if (field instanceof HTMLElement && field.matches(FIELD)) {
        const f = field.getBoundingClientRect();
        const [top, bottom] = [p.top - lift, p.bottom - lift];
        const more = bottom - f.top + 8;
        if (p.left < f.right && f.left < p.right && top < f.bottom && f.top < bottom && top - more >= 8) lift += more;
      }
      if (lift) el.style.translate = `0 ${-lift}px`;
    };
    place();
    const resized = new ResizeObserver(place);
    resized.observe(el);
    return () => resized.disconnect();
  });
  // It stays while the pointer is over it or the focus in it (to read it, or reach Dismiss).
  const holdRef = useRef(onHold);
  useLayoutEffect(() => {
    holdRef.current = onHold;
  });
  useEffect(() => {
    const el = pill.current;
    if (!el) return;
    const on = () => holdRef.current?.(true);
    const off = () => holdRef.current?.(false);
    const blur = (e: FocusEvent) => {
      if (!el.contains(e.relatedTarget as Node | null)) off();
    };
    el.addEventListener("pointerenter", on);
    el.addEventListener("pointerleave", off);
    el.addEventListener("focusin", on);
    el.addEventListener("focusout", blur);
    return () => {
      el.removeEventListener("pointerenter", on);
      el.removeEventListener("pointerleave", off);
      el.removeEventListener("focusin", on);
      el.removeEventListener("focusout", blur);
    };
  }, []);
  // A problem with what was said or typed in the command field gets its own panel just under the field, sliding
  // in from the left (no slide with Reduce motion), as wide as the field at most, the words wrapping.
  const panel = field && kind === "error";
  return (
    <div
      className={`pointer-events-none flex ${field ? "" : "justify-center px-2"} ${
        panel ? "absolute start-0 top-full z-(--mc-z-top) mt-2 w-full" : className
      }`}
    >
      <section
        ref={pill}
        aria-label="Voice input"
        data-testid="voice-strip"
        data-keeps-editing=""
        data-kind={kind}
        data-fading={fading ? "" : undefined}
        className={
          panel
            ? "mc-voice-pill mc-slide-in-left pointer-events-auto flex min-h-(--mc-size-target) w-full min-w-0 flex-nowrap items-start gap-2 rounded-[10px] border border-solid border-danger bg-bg py-2 ps-2.5 pe-1 text-(length:--mc-text-base) text-fg shadow-(--mc-shadow)"
            : field
              ? `mc-voice-pill pointer-events-auto flex min-h-(--mc-size-target) w-full min-w-0 flex-nowrap items-center gap-2 overflow-hidden rounded-[10px] bg-bg ps-2.5 pe-1 text-(length:--mc-text-base) text-fg ${
                  kind === "error"
                    ? "shadow-[inset_0_0_0_2px_var(--mc-danger)]"
                    : "shadow-[inset_0_0_0_2px_var(--mc-accent)]"
                } [&_p]:truncate`
              : `mc-voice-pill pointer-events-auto flex max-w-xl min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 rounded-2xl border bg-bg/90 px-3 py-1 text-sm text-fg shadow-md backdrop-blur-sm ${
                  kind === "error" ? "border-danger/60" : "border-border/40"
                }`
        }
        style={{ opacity: fading ? 0 : 1, transition: `opacity ${FADE_MS}ms ease-in` }}
      >
        {children}
      </section>
    </div>
  );
}

/**
 * What the mic is hearing, then what it did with it, in a small pill over the
 * board: it never moves anything. `className` places it (it's absolutely
 * positioned there). Not a live region: the same news is announced once
 * through the app's announcer.
 */
export function VoiceStrip({
  className = "",
  field = false,
  onShown,
}: {
  className?: string;
  /** Inside the command field, in place of what's typed there (the top-left island): no floating pill. */
  field?: boolean;
  /** Told whether it shows, so the command field can widen for it. */
  onShown?(shown: boolean): void;
}) {
  const status = useVoice((s) => s.status);
  const heard = useVoice((s) => s.heard);
  const result = useVoice((s) => s.result);
  const metered = useVoice((s) => s.metered);
  const tap = useSettings((s) => s.voiceTap);
  // The result that was dismissed or timed out, and the one fading away; a new one shows again.
  const [hidden, setHidden] = useState<VoiceResult | null>(null);
  const [fading, setFading] = useState<VoiceResult | null>(null);
  // The pointer or the focus is on it: it stays until they leave, then a moment more.
  const [held, setHeld] = useState(false);
  const [releasedAt, setReleasedAt] = useState(0);
  // A new result starts its own time (the pointer may have been left on the old one).
  const [heldFor, setHeldFor] = useState(result);
  if (heldFor !== result) {
    setHeldFor(result);
    setHeld(false);
  }
  useEffect(() => {
    if (!result || held) return;
    const shownAt = result.at ?? Date.now();
    const end = Math.max(shownAt + (result.kind === "error" ? ERROR_MS : RESULT_MS), releasedAt + AFTER_HOLD_MS);
    const fade = window.setTimeout(() => setFading(result), Math.max(0, end - FADE_MS - Date.now()));
    const gone = window.setTimeout(() => setHidden(result), Math.max(0, end - Date.now()));
    return () => {
      window.clearTimeout(fade);
      window.clearTimeout(gone);
    };
  }, [result, held, releasedAt]);
  const hold = (on: boolean) => {
    setHeld(on);
    if (on) setFading(null);
    else setReleasedAt(Date.now());
  };
  const shownResult = result && hidden !== result ? result : null;
  const shows = status !== "idle" || Boolean(shownResult);
  useEffect(() => onShown?.(shows), [shows, onShown]);

  if (!shows) return null;

  if (status !== "idle") {
    const listening = status === "listening";
    const label =
      status === "starting" ? "Starting the mic…" : status === "finishing" ? "Working it out…" : "Listening…";
    return (
      <VoicePill className={className} field={field}>
        {/* Recording: a red dot that slowly pulses (still, with reduced motion). */}
        <span
          aria-hidden="true"
          data-testid="voice-recording"
          className={`size-2.5 shrink-0 rounded-full ${listening ? "animate-pulse bg-danger ring-4 ring-danger/20" : "bg-muted"}`}
        />
        {/* When the pill is narrow, the meter and the hint go to a second line rather than squeeze the words. */}
        <p className="min-w-[min(8rem,100%)] flex-1">
          <span className="font-semibold">{label}</span>{" "}
          <span data-testid="voice-heard" className={heard ? "" : "text-muted"}>
            {heard ? latestWords(heard) : listening ? "Speak now." : ""}
          </span>
        </p>
        {listening && metered ? <MicMeter level={micLevel} compact /> : null}
        {listening ? (
          <span className={`shrink-0 text-xs text-muted ${field ? "sr-only" : ""}`}>
            {tap ? "Press the mic again to finish" : "Let go to finish"}
          </span>
        ) : null}
      </VoicePill>
    );
  }

  const r = shownResult!;
  return (
    <VoicePill className={className} kind={r.kind} fading={fading === r && !held} onHold={hold} field={field}>
      {r.kind === "error" ? (
        <>
          <CircleAlert size={16} aria-hidden="true" className="shrink-0 text-danger" />
          <p className="min-w-[min(8rem,100%)] flex-1 text-danger">{r.message}</p>
        </>
      ) : (
        <p className="flex min-w-[min(8rem,100%)] flex-1 flex-wrap items-center gap-x-1.5">
          <span className="text-muted">
            Heard “
            <span data-testid="voice-heard" className="text-fg">
              {r.heard}
            </span>
            ”
          </span>
          <span aria-hidden="true" className="text-muted">
            →
          </span>
          {/* Typed math shows as math; a command says what it did (in words, math included). */}
          {r.kind === "math" && r.latex ? (
            <>
              <EquationView latex={r.latex} fontSize={17} decorative />
              <span className="sr-only">{r.message}</span>
            </>
          ) : (
            <span data-testid="voice-message" className="font-semibold">
              {r.message}
            </span>
          )}
        </p>
      )}
      <Tooltip label={"Dismiss"}>
        <button
          type="button"
          onClick={() => setHidden(r)}
          className="-mr-1.5 ml-auto inline-flex size-[calc(var(--mc-size-target)_-_0.5rem)] shrink-0 items-center justify-center rounded-full text-muted hover:bg-surface-2 hover:text-fg"
        >
          <X size={16} aria-hidden="true" />
          <span className="sr-only">Dismiss</span>
        </button>
      </Tooltip>
    </VoicePill>
  );
}
