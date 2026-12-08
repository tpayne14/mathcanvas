import type { CSSProperties, ReactNode } from "react";
import {
  BUTTON_SIZES,
  GRAPH_SOUND_LENGTHS,
  TEXT_SCALES,
  useSettings,
  type ButtonSize,
  type FontSetting,
  type GeometryMeasurements,
  type MotionSetting,
  type ThemeSetting,
} from "../settings/settings";
import { Mic, Volume2 } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { announce } from "../a11y/announcer";
import { chooseVoice, isOnlineVoice, speak, speechSupported, useVoices, voiceProvider } from "../audio/speech";
import {
  listMicrophones,
  microphoneProblem,
  microphoneSupported,
  openMicrophone,
  QUIET_LEVEL,
  type Microphone,
  type MicrophoneChoice,
  type MicSensitivity,
} from "../voice/microphone";
import { speechInputSupported } from "../voice/recognition";
import { useVoice } from "../voice/voice";
import { Button } from "./Button";
import { MicMeter } from "./MicMeter";
import { Modal } from "./Modal";

function Choice<T extends string | number>(props: {
  legend: string;
  name: string;
  value: T;
  options: readonly { value: T; label: string; hint?: string; style?: CSSProperties }[];
  onChange(value: T): void;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 font-semibold">{props.legend}</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {props.options.map((o) => (
          <label
            key={String(o.value)}
            style={o.style}
            className="flex min-h-(--mc-target) cursor-pointer items-center gap-2 rounded-md border-2 border-border px-3 py-1 has-checked:border-fg has-checked:bg-selected has-checked:font-bold"
          >
            <input
              type="radio"
              name={props.name}
              checked={props.value === o.value}
              onChange={() => props.onChange(o.value)}
              className="size-5 shrink-0"
            />
            <span>
              {o.label}
              {o.hint ? <span className="block text-sm font-normal text-muted">{o.hint}</span> : null}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Toggle(props: { checked: boolean; onChange(checked: boolean): void; label: string; hint?: string }) {
  return (
    <label className="flex min-h-(--mc-target) cursor-pointer items-center gap-2">
      <input
        type="checkbox"
        checked={props.checked}
        onChange={(e) => props.onChange(e.target.checked)}
        className="size-5 shrink-0"
      />
      <span>
        {props.label}
        {props.hint ? <span className="block text-sm text-muted">{props.hint}</span> : null}
      </span>
    </label>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-lg font-bold">{title}</h3>
      {children}
    </section>
  );
}

export function SettingsDialog({ open, onClose }: { open: boolean; onClose(): void }) {
  const settings = useSettings();
  return (
    <Modal
      open={open}
      title="Settings"
      onClose={onClose}
      footer={
        <div className="flex justify-between gap-2">
          <Button onClick={settings.reset}>Reset to defaults</Button>
          <Button variant="primary" onClick={onClose}>
            Done
          </Button>
        </div>
      }
    >
      <p className="text-muted">Changes apply right away and are remembered on this device.</p>
      <Choice<ThemeSetting>
        legend="Colors"
        name="theme"
        value={settings.theme}
        onChange={(theme) => settings.update({ theme })}
        options={[
          { value: "system", label: "Match my device" },
          { value: "light", label: "Light" },
          { value: "dark", label: "Dark" },
          { value: "high-contrast", label: "High contrast", hint: "White and yellow on black" },
        ]}
      />
      <Choice<number>
        legend="Text size"
        name="text-scale"
        value={settings.textScale}
        onChange={(textScale) => settings.update({ textScale })}
        options={TEXT_SCALES.map((s) => ({ value: s, label: `${Math.round(s * 100)}%` }))}
      />
      <Choice<FontSetting>
        legend="Font"
        name="font"
        value={settings.font}
        onChange={(font) => settings.update({ font })}
        options={[
          {
            value: "hyperlegible",
            label: "Atkinson Hyperlegible",
            hint: "Easy to tell letters apart",
            style: { fontFamily: '"Atkinson Hyperlegible", sans-serif' },
          },
          {
            value: "opendyslexic",
            label: "OpenDyslexic",
            hint: "Weighted letters for dyslexia",
            style: { fontFamily: '"OpenDyslexic", sans-serif' },
          },
          { value: "system", label: "My device's font", style: { fontFamily: "system-ui, sans-serif" } },
        ]}
      />
      <Choice<MotionSetting>
        legend="Motion"
        name="motion"
        value={settings.motion}
        onChange={(motion) => settings.update({ motion })}
        options={[
          { value: "system", label: "Match my device" },
          { value: "reduce", label: "Reduce motion", hint: "No animated zooming or scrolling" },
          { value: "full", label: "Allow motion" },
        ]}
      />
      <p className="text-sm text-muted">
        The font setting changes the menus and outline. Text on the canvas uses Nunito.
      </p>

      <ReadingSettings />

      <Section title="Graph sounds">
        <Choice<number>
          legend="How long a graph takes to play"
          name="graph-sound-seconds"
          value={settings.graphSoundSeconds}
          onChange={(graphSoundSeconds) => settings.update({ graphSoundSeconds })}
          options={GRAPH_SOUND_LENGTHS}
        />
        <Toggle
          checked={settings.sayPoints}
          onChange={(sayPoints) => settings.update({ sayPoints })}
          label="Say each point aloud while exploring a graph"
          hint="Uses the reading voice. Turn off if a screen reader already reads them."
        />
        <p className="text-sm text-muted">
          Graph sounds are made on this device and only play when you press Play or explore a graph.
        </p>
      </Section>

      <Section title="Geometry">
        <Choice<GeometryMeasurements>
          legend="Show measurements on new shapes"
          name="geometry-measurements"
          value={settings.geometryMeasurements}
          onChange={(geometryMeasurements) => settings.update({ geometryMeasurements })}
          options={[
            { value: "ready", label: "Ready-made shapes", hint: "Not polygons drawn corner by corner" },
            { value: "all", label: "All new shapes" },
            { value: "none", label: "No new shapes" },
          ]}
        />
        <Toggle
          checked={settings.snapRightAngles}
          onChange={(snapRightAngles) => settings.update({ snapRightAngles })}
          label="Snap angles near 90 degrees to right angles"
          hint="While dragging a corner, an angle within 2 degrees of 90 becomes exactly 90."
        />
      </Section>

      <Section title="Toolbar">
        <Choice<ButtonSize>
          legend="Button size"
          name="button-size"
          value={settings.buttonSize}
          onChange={(buttonSize) => settings.update({ buttonSize })}
          options={BUTTON_SIZES}
        />
        <Toggle
          checked={settings.showToolNames}
          onChange={(showToolNames) => settings.update({ showToolNames })}
          label="Show tool names under the icons"
        />
        <Toggle
          checked={settings.letterShortcuts}
          onChange={(letterShortcuts) => settings.update({ letterShortcuts })}
          label="Single-letter tool shortcuts"
          hint="Press a tool's first letter to pick it, like R for Rectangle. Turn off if you use speech recognition or press letters by accident."
        />
        <Toggle
          checked={settings.keyHints}
          onChange={(keyHints) => settings.update({ keyHints })}
          label="Key hints"
          hint="A quiet line at the top of the board saying how to use the tool or editor you're in. Turn off if you know the keys."
        />
      </Section>

      <Section title="Drawing">
        <Toggle
          checked={settings.stylusOnly}
          onChange={(stylusOnly) => settings.update({ stylusOnly })}
          label="Only a stylus draws"
          hint="After you use a stylus, fingers move and zoom the board instead of drawing, so a hand resting on the screen leaves no marks. When off, fingers always draw."
        />
      </Section>

      <Section title="Voice input">
        <Toggle
          checked={settings.voiceShortcut}
          onChange={(voiceShortcut) => settings.update({ voiceShortcut })}
          label="Hold Shift + Space to talk"
          hint="Talk without reaching for the mic button, even while typing in a box. Turn off if it gets in the way of typing, or if you use speech recognition software."
        />
        <Toggle
          checked={settings.voiceTap}
          onChange={(voiceTap) => settings.update({ voiceTap })}
          label="Tap to start and stop the mic"
          hint="Press the mic (or Shift + Space) once to start listening and again to stop, instead of holding it down."
        />
        <Toggle
          checked={settings.voiceCommands}
          onChange={(voiceCommands) => settings.update({ voiceCommands })}
          label="Voice commands"
          hint="Say “add equation”, “plot y equals x squared”, “undo” or “done”, and more (say “what can I say” for the list). Turn off to have everything you say typed as words or math."
        />
        <MicrophoneSettings open={open} />
        <p className="text-sm text-muted">
          Voice input uses your browser's speech recognition. Chrome and Edge send what you say to Google or Microsoft
          to turn it into words. The microphone is on only while you hold the mic or test it, and nothing is sent during
          a test.
        </p>
      </Section>

      <Section title="Privacy">
        <p>
          MathCanvas has no accounts, no tracking and no ads. Your board is saved only in this browser on this device.
          Use <strong>Save file</strong> to keep a copy or move it to another device.
        </p>
        <p>
          Online voices for reading aloud send the words being read to Google or Microsoft to turn them into speech.
          Choose a voice marked "on this device" to keep everything here.
        </p>
        <p>Voice input sends what you say to Google or Microsoft in Chrome and Edge, only while you hold the mic.</p>
      </Section>
    </Modal>
  );
}

function ReadingSettings() {
  const settings = useSettings();
  const voices = useVoices();
  const speedId = useId();
  const voiceId = useId();
  const voiceNoteId = useId();
  const supported = speechSupported();
  const automatic = chooseVoice(voices, "");
  const current = chooseVoice(voices, settings.voiceURI);
  const online = voices.filter(isOnlineVoice);
  const onDevice = voices.filter((v) => !isOnlineVoice(v));
  const voiceName = (v: SpeechSynthesisVoice) => `${v.name} (${v.lang})`;
  return (
    <Section title="Reading aloud">
      {!supported ? (
        <p className="font-semibold">This browser can't read aloud. Chrome, Edge and Safari can.</p>
      ) : (
        <>
          <div className="flex flex-col gap-1">
            <label htmlFor={speedId} className="font-semibold">
              Speed: {settings.speechRate}×
            </label>
            <input
              id={speedId}
              type="range"
              min={0.5}
              max={2}
              step={0.25}
              value={settings.speechRate}
              aria-valuetext={`${settings.speechRate} times normal speed`}
              onChange={(e) => settings.update({ speechRate: Number(e.target.value) })}
              className="h-(--mc-target) w-full accent-accent"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor={voiceId} className="font-semibold">
              Voice
            </label>
            <select
              id={voiceId}
              value={settings.voiceURI}
              aria-describedby={voiceNoteId}
              onChange={(e) => settings.update({ voiceURI: e.target.value })}
              className="min-h-(--mc-target) w-full rounded-md border-2 border-border bg-bg px-2 text-base text-fg"
            >
              <option value="">{automatic ? `Most natural: ${automatic.name}` : "Most natural voice available"}</option>
              {online.length ? (
                <optgroup label="Online voices">
                  {online.map((v) => (
                    <option key={v.voiceURI} value={v.voiceURI}>
                      {voiceName(v)}, online
                    </option>
                  ))}
                </optgroup>
              ) : null}
              {onDevice.length ? (
                <optgroup label="Voices on this device">
                  {onDevice.map((v) => (
                    <option key={v.voiceURI} value={v.voiceURI}>
                      {voiceName(v)}, on this device
                    </option>
                  ))}
                </optgroup>
              ) : null}
            </select>
            <p id={voiceNoteId} className="text-sm text-muted">
              {current && isOnlineVoice(current)
                ? `${current.name} is an online voice: the words being read are sent to ${voiceProvider(current)} to turn them into speech. Without the internet, a voice on this device reads instead.`
                : "This voice works on this device: nothing is sent anywhere."}
            </p>
          </div>
          <label className="flex min-h-(--mc-target) cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={settings.highlightWords}
              onChange={(e) => settings.update({ highlightWords: e.target.checked })}
              className="size-5"
            />
            Highlight each word as it's read
          </label>
          <div>
            <Button
              icon={<Volume2 size={20} />}
              onClick={() =>
                speak("This is how reading aloud sounds.", {
                  rate: settings.speechRate,
                  voiceURI: settings.voiceURI,
                })
              }
            >
              Try it
            </Button>
          </div>
          <p className="text-sm text-muted">
            Reading aloud uses your browser's voices. Nothing plays until you press a Read button. Some voices don't say
            which word they're on; for those, the highlight follows an estimate of the timing.
          </p>
        </>
      )}
    </Section>
  );
}

const SENSITIVITIES: readonly { value: MicSensitivity; label: string; hint: string }[] = [
  { value: "normal", label: "Normal", hint: "For a headset, or if other voices in the room come through" },
  { value: "high", label: "High", hint: "For speaking close to the computer" },
  { value: "highest", label: "Highest", hint: "The default: hears a quiet voice from your seat at a laptop" },
];

/** The microphones on this device, listed again when one is plugged in or their names become available. */
function useMicrophones(): [MicrophoneChoice[], () => void] {
  const [microphones, setMicrophones] = useState<MicrophoneChoice[]>([]);
  const refresh = useCallback(() => {
    listMicrophones().then(setMicrophones, () => setMicrophones([]));
  }, []);
  useEffect(() => {
    if (!microphoneSupported()) return;
    refresh();
    const devices = navigator.mediaDevices;
    devices.addEventListener("devicechange", refresh);
    return () => devices.removeEventListener("devicechange", refresh);
  }, [refresh]);
  return [microphones, refresh];
}

function MicrophoneSettings({ open }: { open: boolean }) {
  const settings = useSettings();
  const tuned = useVoice((s) => s.tunedMic);
  const [microphones, refresh] = useMicrophones();
  const micId = useId();
  const micNoteId = useId();
  if (!speechInputSupported() || !microphoneSupported()) return null;
  if (tuned === false) {
    return (
      <p className="text-sm text-muted" data-testid="mic-untuned">
        This browser's speech recognition listens to the microphone itself, so MathCanvas can't turn it up. If you have
        to get close for it to hear you, turn the microphone up in your device's sound settings.
      </p>
    );
  }
  const missing =
    settings.micDeviceId !== "" && microphones.length > 0 && !microphones.some((m) => m.id === settings.micDeviceId);
  return (
    <>
      <div className="flex flex-col gap-1">
        <label htmlFor={micId} className="font-semibold">
          Microphone
        </label>
        <select
          id={micId}
          value={settings.micDeviceId}
          aria-describedby={microphones.length ? undefined : micNoteId}
          onChange={(e) => settings.update({ micDeviceId: e.target.value })}
          className="min-h-(--mc-target) w-full rounded-md border-2 border-border bg-bg px-2 text-base text-fg"
        >
          <option value="">The browser's default microphone</option>
          {microphones.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
          {missing ? (
            <option value={settings.micDeviceId}>A microphone that isn't plugged in (using the default)</option>
          ) : null}
        </select>
        {microphones.length ? null : (
          <p id={micNoteId} className="text-sm text-muted">
            Your microphones are listed here once MathCanvas is allowed to use one: hold the mic, or test it below.
          </p>
        )}
      </div>
      <Choice<MicSensitivity>
        legend="Mic sensitivity"
        name="mic-sensitivity"
        value={settings.micSensitivity}
        onChange={(micSensitivity) => settings.update({ micSensitivity })}
        options={SENSITIVITIES}
      />
      <MicTest open={open} onOpened={refresh} />
      <p className="text-sm text-muted">
        MathCanvas turns on your browser's automatic volume and noise reduction for the microphone, and Mic sensitivity
        turns it up further. If it still can't hear you, turn the microphone up in your device's sound settings.
      </p>
    </>
  );
}

type Verdict = "silent" | "quiet" | "loud";

/** What to try when the test can't hear the student well: sensitivity first, until it's as high as it goes. */
function quietTip(sensitivity: MicSensitivity): string {
  return sensitivity === "highest"
    ? "move closer, or choose another microphone."
    : "move closer, or turn Mic sensitivity up.";
}

function verdictText(verdict: Verdict, sensitivity: MicSensitivity): string {
  if (verdict === "silent") return "Say something to see how loud you come through.";
  return verdict === "quiet" ? `Too quiet: ${quietTip(sensitivity)}` : "Loud enough.";
}

/** Below this, the test is waiting for the student to speak. */
const SILENT_LEVEL = 0.15;

/** Opens the microphone as voice input would, and shows how loud the student comes through. */
function MicTest({ open, onOpened }: { open: boolean; onOpened(): void }) {
  const deviceId = useSettings((s) => s.micDeviceId);
  const sensitivity = useSettings((s) => s.micSensitivity);
  const [testing, setTesting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [verdict, setVerdict] = useState<Verdict>("silent");
  const mic = useRef<Microphone | null>(null);
  const active = testing && open;

  // Closing Settings ends the test.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (!open) setTesting(false);
  }

  // Opened again when the microphone or sensitivity changes, so the test hears what voice input would.
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let opened: Microphone | null = null;
    openMicrophone({ deviceId, sensitivity }).then(
      (m) => {
        if (cancelled) return m.close();
        opened = m;
        mic.current = m;
        // Allowed now, so the microphones have names.
        onOpened();
      },
      (error: unknown) => {
        if (cancelled) return;
        setProblem(microphoneProblem(error));
        setTesting(false);
      },
    );
    let recent = 0;
    const timer = window.setInterval(() => {
      recent = Math.max(mic.current?.level() ?? 0, recent * 0.8);
      setVerdict(recent < SILENT_LEVEL ? "silent" : recent < QUIET_LEVEL ? "quiet" : "loud");
    }, 250);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      opened?.close();
      mic.current = null;
      setVerdict("silent");
    };
  }, [active, deviceId, sensitivity, onOpened]);

  const stop = () => {
    const loudest = mic.current?.loudest() ?? 0;
    setTesting(false);
    announce(
      loudest >= QUIET_LEVEL
        ? "Test stopped. You came through loud enough."
        : `Test stopped. You came through too quietly. To fix it, ${quietTip(sensitivity)}`,
    );
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        <Button
          icon={<Mic size={20} />}
          data-testid="mic-test"
          onClick={() => {
            if (testing) return stop();
            setProblem(null);
            setTesting(true);
          }}
        >
          {testing ? "Stop the test" : "Test the microphone"}
        </Button>
        {active ? <MicMeter level={() => mic.current?.level() ?? 0} /> : null}
      </div>
      {active ? (
        <p className="text-sm" data-testid="mic-test-verdict">
          {verdictText(verdict, sensitivity)}
        </p>
      ) : null}
      {problem ? (
        <p className="text-sm font-semibold text-danger" role="alert">
          {problem}
        </p>
      ) : null}
    </div>
  );
}
