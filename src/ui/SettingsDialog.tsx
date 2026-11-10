import type { CSSProperties, ReactNode } from "react";
import {
  TEXT_SCALES,
  useSettings,
  type FontSetting,
  type MotionSetting,
  type ThemeSetting,
} from "../settings/settings";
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
            className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border-2 border-border px-3 py-1 has-checked:border-fg has-checked:bg-selected has-checked:font-bold"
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

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-lg font-bold">{title}</h3>
      {children}
    </section>
  );
}

const SHORTCUTS: [string, string][] = [
  ["Ctrl + Z", "Undo"],
  ["Ctrl + Y or Ctrl + Shift + Z", "Redo"],
  ["F6 / Shift + F6", "Jump between toolbar, canvas, outline and details"],
  ["Arrow keys (outline)", "Move between objects"],
  ["Shift + arrow keys (outline)", "Select more than one object"],
  ["Space (outline)", "Select or unselect the object"],
  ["Enter (outline)", "Edit the object's details"],
  ["F2 (outline)", "Rename the object"],
  ["Delete (outline)", "Delete the selected objects"],
  ["Alt + arrow keys (outline)", "Move the object 10 steps (add Shift for 1 step)"],
];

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
        legend="Colours"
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

      <Section title="Keyboard shortcuts">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          {SHORTCUTS.map(([keys, what]) => (
            <div key={keys} className="contents">
              <dt className="font-semibold">{keys}</dt>
              <dd>{what}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section title="Privacy">
        <p>
          MathCanvas has no accounts, no tracking and no ads. Your board is saved only in this browser on this device.
          Use <strong>Save file</strong> to keep a copy or move it to another device.
        </p>
      </Section>
    </Modal>
  );
}
