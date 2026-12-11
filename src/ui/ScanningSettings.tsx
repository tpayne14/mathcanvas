import { useEffect, useState } from "react";
import { announce } from "../a11y/announcer";
import { holdScanKeys } from "../access/scanState";
import { keyName } from "../access/scanning";
import { useSettings } from "../settings/settings";
import { Button, SegmentedControl } from "./base";
import { useId } from "react";

const INTERVALS = [
  { value: 1000, label: "1 second" },
  { value: 1500, label: "1.5 seconds" },
  { value: 2000, label: "2 seconds" },
  { value: 3000, label: "3 seconds" },
  { value: 5000, label: "5 seconds" },
] as const;

const MODES = [
  { value: "off", label: "Off" },
  { value: "one", label: "One switch" },
  { value: "two", label: "Two switches" },
] as const;

const TYPING_KEYS = [
  { value: "scan", label: "Keep scanning" },
  { value: "type", label: "Type" },
] as const;

/**
 * A key to choose: press Change, then the key. It can't be the other key, and Escape leaves it as it was. While it
 * listens, scanning lets every key through.
 */
function KeyChoice({
  label,
  value,
  other,
  onChange,
}: {
  label: string;
  value: string;
  other: string;
  onChange(key: string): void;
}) {
  const [listening, setListening] = useState(false);
  const [problem, setProblem] = useState("");
  useEffect(() => {
    if (!listening) return;
    const release = holdScanKeys();
    const onKey = (e: KeyboardEvent) => {
      if (["Shift", "Control", "Alt", "Meta", "Tab"].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") {
        setListening(false);
        return;
      }
      if (e.key === other) {
        setProblem(`${keyName(e.key)} is the other switch's key. Press a different key.`);
        return;
      }
      onChange(e.key);
      setListening(false);
      announce(`${label} is now ${keyName(e.key)}`);
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      release();
    };
  }, [listening, other, onChange, label]);
  return (
    <div className="flex flex-col gap-1">
      <span className="text-(length:--mc-text-sm) text-muted">{label}</span>
      <div className="flex flex-wrap items-center gap-3">
        <span className="min-w-24 rounded-(--mc-radius-sm) border border-solid border-border px-3 py-1 text-center font-mono font-semibold">
          {listening ? "Press a key" : keyName(value)}
        </span>
        <Button
          aria-label={listening ? `Cancel changing ${label}` : `Change ${label}`}
          onClick={() => {
            setProblem("");
            setListening((on) => !on);
          }}
        >
          {listening ? "Cancel" : "Change"}
        </Button>
      </div>
      {problem ? (
        <p role="alert" className="m-0 text-(length:--mc-text-sm) font-semibold text-danger">
          {problem}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Settings → Switch scanning (roadmap 2.2): off, one switch (the ring moves by itself) or two (one switch moves it,
 * the other chooses), how fast it moves, and the keys the switches send.
 */
export function ScanningSettings() {
  const { scanning, scanIntervalMs, scanKeyNext, scanKeySelect, typingKeys, update } = useSettings();
  const modeId = useId();
  const typingId = useId();
  const intervalId = useId();
  return (
    <div className="flex flex-col gap-5">
      <p className="m-0">
        Switch scanning moves a ring over the screen and a switch chooses what it is on, for someone who works the
        device with one or two switches. A switch is any button that sends a key, such as Space or Enter. While it is
        on, the two keys are used for scanning (in a box being typed in, as you choose below). It scans the board
        objects, the bar over the one chosen, and the List and Details drawers.
      </p>
      <div className="flex flex-col gap-1.5">
        <span id={modeId} className="text-(length:--mc-text-sm) text-muted">
          Switch scanning
        </span>
        <SegmentedControl
          aria-labelledby={modeId}
          className="self-start"
          options={MODES.map((m) => ({ value: m.value, label: m.label }))}
          value={scanning}
          onValueChange={(v) => update({ scanning: v as "off" | "one" | "two" })}
        />
        <span className="text-(length:--mc-text-sm) text-muted">
          {scanning === "off"
            ? "Off: nothing is scanned."
            : scanning === "one"
              ? "One switch: the ring moves by itself, and the switch chooses."
              : "Two switches: one moves the ring on, the other chooses."}
        </span>
      </div>
      {scanning === "one" ? (
        <div className="flex flex-col gap-1.5">
          <span id={intervalId} className="text-(length:--mc-text-sm) text-muted">
            How long the ring stays on each item
          </span>
          <SegmentedControl
            aria-labelledby={intervalId}
            className="self-start"
            options={INTERVALS.map((i) => ({ value: String(i.value), label: i.label }))}
            value={String(scanIntervalMs)}
            onValueChange={(v) => update({ scanIntervalMs: Number(v) })}
          />
        </div>
      ) : null}
      {scanning !== "off" ? (
        <>
          {scanning === "two" ? (
            <KeyChoice
              label="Key that moves on"
              value={scanKeyNext}
              other={scanKeySelect}
              onChange={(scanKeyNext) => update({ scanKeyNext })}
            />
          ) : null}
          <KeyChoice
            label="Key that chooses"
            value={scanKeySelect}
            other={scanKeyNext}
            onChange={(scanKeySelect) => update({ scanKeySelect })}
          />
          <div className="flex flex-col gap-1.5">
            <span id={typingId} className="text-(length:--mc-text-sm) text-muted">
              While typing, switch keys
            </span>
            <SegmentedControl
              aria-labelledby={typingId}
              className="self-start"
              options={TYPING_KEYS.map((t) => ({ value: t.value, label: t.label }))}
              value={typingKeys}
              onValueChange={(v) => update({ typingKeys: v as "scan" | "type" })}
            />
            <span className="text-(length:--mc-text-sm) text-muted">
              {typingKeys === "scan"
                ? "Keep scanning: in a text or math box the switch keys still move and choose, so one switch is enough. The ring goes over Done typing and Keyboard, and over the on-screen keyboard once it is open."
                : "Type: in a text or math box the switch keys type as usual. Hold Alt with the key that chooses (or, with two switches, the key that moves on) to reach Done typing and Keyboard."}
            </span>
          </div>
          <p className="m-0 text-(length:--mc-text-sm) text-muted">
            Every level ends with Back and Exit scanning. After Exit scanning, press the key that chooses to start
            again. Esc is Done typing and Alt + K is Keyboard, typed.
          </p>
        </>
      ) : null}
    </div>
  );
}
