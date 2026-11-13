import type { CSSProperties, ReactNode } from "react";
import {
  TEXT_SCALES,
  useSettings,
  type FontSetting,
  type MotionSetting,
  type ThemeSetting,
} from "../settings/settings";
import { Volume2 } from "lucide-react";
import { useId } from "react";
import { chooseVoice, isOnlineVoice, speak, speechSupported, useVoices, voiceProvider } from "../audio/speech";
import { Button } from "./Button";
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

      <Section title="Toolbar">
        <Toggle
          checked={settings.largeTargets}
          onChange={(largeTargets) => settings.update({ largeTargets })}
          label="Larger buttons"
          hint="Makes every button and field bigger and easier to hit, for touch screens or shaky hands."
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
        <p className="text-sm text-muted">
          Voice input uses your browser's speech recognition. Chrome and Edge send what you say to Google or Microsoft
          to turn it into words. Nothing is heard or sent unless you are holding the mic.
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
