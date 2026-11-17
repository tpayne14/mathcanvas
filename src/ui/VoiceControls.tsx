import { Mic, MicOff } from "lucide-react";
import { useEffect, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { useSettings } from "../settings/settings";
import { speechInputSupported } from "../voice/recognition";
import { micLevel, startVoice, stopVoice, toggleVoice, useVoice, type VoiceResult } from "../voice/voice";
import { Button } from "./Button";
import { Island } from "./Island";
import { EquationView } from "./math/EquationView";
import { MicMeter } from "./MicMeter";

const ICON = 20;
const HOLD_KEYS = new Set([" ", "Enter"]);

/**
 * The mic: hold it while speaking (or tap it on and off, a setting). Pressing
 * it never takes focus, so the words go to the field the student is in.
 */
export function VoiceIsland() {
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
    if (tap || !HOLD_KEYS.has(e.key)) return;
    e.preventDefault();
    if (!e.repeat) startVoice();
  };
  const onKeyUp = (e: ReactKeyboardEvent) => {
    if (tap || !HOLD_KEYS.has(e.key)) return;
    e.preventDefault();
    stopVoice();
  };

  return (
    <Island role="group" aria-label="Voice input" data-keeps-editing="">
      <Button
        variant="tool"
        icon={supported ? <Mic size={ICON} /> : <MicOff size={ICON} />}
        disabled={!supported}
        aria-pressed={listening}
        title={title}
        data-testid="mic"
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          // Keep focus in the field being dictated into.
          e.preventDefault();
          if (tap) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          startVoice();
        }}
        onPointerUp={() => {
          if (!tap) stopVoice();
        }}
        onPointerCancel={() => {
          if (!tap) stopVoice();
        }}
        onClick={() => {
          if (tap) toggleVoice();
        }}
        onKeyDown={onKeyDown}
        onKeyUp={onKeyUp}
        onContextMenu={(e) => e.preventDefault()}
      >
        {tap ? "Talk" : "Hold to talk"}
      </Button>
    </Island>
  );
}

/** How long a result stays on screen. */
const RESULT_MS = 8000;

/**
 * What the mic is hearing, then what it did with it. Not a live region: the
 * same news is announced once through the app's announcer.
 */
export function VoiceStrip() {
  const status = useVoice((s) => s.status);
  const heard = useVoice((s) => s.heard);
  const result = useVoice((s) => s.result);
  const metered = useVoice((s) => s.metered);
  const tap = useSettings((s) => s.voiceTap);
  // The result that was dismissed or timed out; a new one shows again.
  const [hidden, setHidden] = useState<VoiceResult | null>(null);
  useEffect(() => {
    if (!result) return;
    const timer = window.setTimeout(() => setHidden(result), RESULT_MS);
    return () => window.clearTimeout(timer);
  }, [result]);
  const shownResult = result && hidden !== result ? result : null;

  if (status === "idle" && !shownResult) return null;
  const box =
    "pointer-events-auto mx-auto flex w-full max-w-3xl items-center gap-3 rounded-md border-2 bg-bg px-3 py-2 text-base shadow-lg";

  if (status !== "idle") {
    const label =
      status === "starting" ? "Starting the mic…" : status === "finishing" ? "Working it out…" : "Listening…";
    return (
      <section
        aria-label="Voice input"
        data-testid="voice-strip"
        data-keeps-editing=""
        className={`${box} border-accent`}
      >
        <Mic size={ICON} aria-hidden="true" className={status === "listening" ? "text-danger" : "text-muted"} />
        <p className="flex-1">
          <span className="font-semibold">{label}</span>{" "}
          <span data-testid="voice-heard">{heard || (status === "listening" ? "Speak now." : "")}</span>
        </p>
        {status === "listening" && metered ? <MicMeter level={micLevel} /> : null}
        {status === "listening" ? (
          <span className="text-sm text-muted">{tap ? "Press the mic again to finish" : "Let go to finish"}</span>
        ) : null}
      </section>
    );
  }

  const r = shownResult!;
  return (
    <section
      aria-label="Voice input"
      data-testid="voice-strip"
      data-keeps-editing=""
      data-kind={r.kind}
      className={`${box} ${r.kind === "error" ? "border-danger" : "border-border"}`}
    >
      {r.kind === "error" ? (
        <p className="flex-1 font-semibold text-danger">{r.message}</p>
      ) : (
        <p className="flex flex-1 flex-wrap items-center gap-x-2">
          <span>
            Heard “<span data-testid="voice-heard">{r.heard}</span>”
          </span>
          <span aria-hidden="true">→</span>
          {/* Typed math shows as math; a command says what it did (in words, math included). */}
          {r.kind === "math" && r.latex ? (
            <>
              <EquationView latex={r.latex} fontSize={20} decorative />
              <span className="sr-only">{r.message}</span>
            </>
          ) : (
            <span data-testid="voice-message">{r.message}</span>
          )}
        </p>
      )}
      <Button variant="ghost" onClick={() => setHidden(r)}>
        Dismiss
      </Button>
    </section>
  );
}
