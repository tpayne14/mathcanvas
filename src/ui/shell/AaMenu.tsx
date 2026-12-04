import { ALargeSmall, Minus, Plus } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { BUTTON_SIZES, useSettings, type ButtonSize } from "../../settings/settings";
import { announce } from "../../a11y/announcer";
import { Button, SegmentedControl, Switch } from "../base";
import { ModeControl } from "./ModeControl";
import { stepScale } from "./textScale";
import { WorkspaceSelect } from "./WorkspaceSelect";

/** The new interface never goes below Standard (docs/design-system.md), so Compact isn't offered. */
const SIZE_OPTIONS = BUTTON_SIZES.filter((s) => s.value !== "compact").map((s) => ({
  value: s.value,
  label: s.label,
}));

/**
 * "Aa": text size, button size and high contrast, the settings a student changes while working. A
 * disclosure (a button that shows a panel), since a `role="menu"` can't hold a switch or a choice
 * (the base Menu says so). Settings, in the main menu, keeps the rest. Escape, a press outside or tabbing
 * away closes it.
 */
export function AaMenu({ compact = false }: { compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const textScale = useSettings((s) => s.textScale);
  const buttonSize = useSettings((s) => s.buttonSize);
  const theme = useSettings((s) => s.theme);
  const update = useSettings((s) => s.update);
  const view = useSettings((s) => s.view);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!wrapper.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setOpen(false);
      button.current?.focus();
    };
    const onFocusOut = (e: FocusEvent) => {
      const next = e.relatedTarget as Node | null;
      if (next && !wrapper.current?.contains(next)) setOpen(false);
    };
    const el = wrapper.current;
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    el?.addEventListener("focusout", onFocusOut);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown, true);
      el?.removeEventListener("focusout", onFocusOut);
    };
  }, [open]);

  const setScale = (direction: 1 | -1) => {
    const next = stepScale(textScale, direction);
    if (next === textScale) return;
    update({ textScale: next });
    announce(`Text size ${Math.round(next * 100)}%`);
  };

  return (
    <div ref={wrapper} className="relative">
      {compact ? (
        <Button
          ref={button}
          iconOnly
          icon={<ALargeSmall size={20} />}
          aria-label="Aa"
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          aria-haspopup="true"
          onClick={() => setOpen((o) => !o)}
          title="Text size, button size and high contrast"
        />
      ) : (
        <Button
          ref={button}
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          aria-haspopup="true"
          onClick={() => setOpen((o) => !o)}
          title="Text size, button size and high contrast"
        >
          Aa
        </Button>
      )}
      {open ? (
        <div
          id={panelId}
          role="group"
          aria-label="Text, buttons and view"
          className="absolute end-0 top-full z-40 mt-2 flex w-72 max-w-[calc(100vw-1rem)] flex-col gap-3 rounded-lg border-2 border-border bg-bg p-3 shadow-lg"
        >
          <div role="group" aria-label="Text size" className="flex items-center justify-between gap-2">
            <span className="font-semibold">Text size</span>
            <span className="flex items-center gap-2">
              <Button iconOnly icon={<Minus size={20} />} aria-label="Smaller text" onClick={() => setScale(-1)} />
              <span aria-live="off" className="min-w-12 text-center font-semibold">
                {Math.round(textScale * 100)}%
              </span>
              <Button iconOnly icon={<Plus size={20} />} aria-label="Bigger text" onClick={() => setScale(1)} />
            </span>
          </div>
          <SegmentedControl<ButtonSize>
            label="Button size"
            options={SIZE_OPTIONS}
            value={buttonSize === "compact" ? "standard" : buttonSize}
            onValueChange={(value) => update({ buttonSize: value })}
          />
          <SegmentedControl<"simple" | "advanced">
            label="View"
            options={[
              { value: "simple", label: "Simple" },
              { value: "advanced", label: "Advanced" },
            ]}
            value={view}
            onValueChange={(value) => {
              update({ view: value });
              announce(`${value === "simple" ? "Simple" : "Advanced"} view`);
            }}
          />
          <ModeControl />
          {compact ? <WorkspaceSelect className="flex-wrap" /> : null}
          <Switch
            label="High contrast"
            checked={theme === "high-contrast"}
            onCheckedChange={(on) => update({ theme: on ? "high-contrast" : "system" })}
          />
        </div>
      ) : null}
    </div>
  );
}
