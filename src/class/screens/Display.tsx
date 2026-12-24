/**
 * The settings that change how the pages look, from the board's own settings store, so what is chosen on the board
 * holds here too and the other way round.
 */
import { Minus, Plus, Type } from "lucide-react";
import { useState } from "react";
import { announce } from "../../a11y/announcer";
import { useSettings, type ButtonSize, type FontSetting, type ThemeSetting } from "../../settings/settings";
import { Button, Dialog, SegmentedControl } from "../../ui/base";
import { ProfileSelect } from "../../ui/shell/ProfileSelect";
import { stepScale } from "../../ui/shell/textScale";

// `seg`: a segmented control's parts touch, one control to the layout check (scripts/check-overlap.mjs).
const CHOICES = "seg w-full grid-flow-row! grid-cols-[repeat(auto-fit,minmax(min-content,1fr))]!";

export function Display() {
  const [open, setOpen] = useState(false);
  const { theme, textScale, buttonSize, font, update } = useSettings();
  const scale = (direction: 1 | -1) => {
    const next = stepScale(textScale, direction);
    if (next === textScale) return;
    update({ textScale: next });
    announce(`Text size ${Math.round(next * 100)}%`);
  };
  return (
    <>
      <Button icon={<Type size={20} />} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        Display settings
      </Button>
      <Dialog
        open={open}
        title="Display settings"
        description="These are the board's settings too."
        onClose={() => setOpen(false)}
      >
        <div className="flex flex-col gap-4">
          {/* A profile turns on switch scanning, dwell and the rest of what goes with them, as on the board. */}
          <ProfileSelect className="flex-wrap justify-between" />
          <SegmentedControl<ThemeSetting>
            label="Theme"
            className={CHOICES}
            options={[
              { value: "system", label: "System" },
              { value: "light", label: "Light" },
              { value: "dark", label: "Dark" },
              { value: "high-contrast", label: "High contrast" },
            ]}
            value={theme}
            onValueChange={(value) => update({ theme: value })}
          />
          <div role="group" aria-label="Text size" className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold">Text size</span>
            <span className="flex items-center gap-2">
              <Button iconOnly icon={<Minus size={20} />} aria-label="Smaller text" onClick={() => scale(-1)} />
              <span className="min-w-12 text-center font-bold">{Math.round(textScale * 100)}%</span>
              <Button iconOnly icon={<Plus size={20} />} aria-label="Bigger text" onClick={() => scale(1)} />
            </span>
          </div>
          <SegmentedControl<ButtonSize>
            label="Button size"
            className={CHOICES}
            options={[
              { value: "compact", label: "Compact" },
              { value: "accessible", label: "Accessible sizes" },
              { value: "largest", label: "Largest" },
            ]}
            value={buttonSize}
            onValueChange={(value) => update({ buttonSize: value })}
          />
          <SegmentedControl<FontSetting>
            label="Font"
            className={CHOICES}
            options={[
              { value: "hyperlegible", label: "Atkinson Hyperlegible" },
              { value: "opendyslexic", label: "OpenDyslexic" },
              { value: "system", label: "Device font" },
            ]}
            value={font}
            onValueChange={(value) => update({ font: value })}
          />
        </div>
      </Dialog>
    </>
  );
}
