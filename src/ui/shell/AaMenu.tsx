import { List, Minus, PanelRight, Plus, Users } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { useSettings, type ThemeSetting } from "../../settings/settings";
import { announce } from "../../a11y/announcer";
import { Button, SegmentedControl, Switch, ToolButton } from "../base";
import { ModeControl } from "./ModeControl";
import { ProfileSelect } from "./ProfileSelect";
import { stepScale } from "./textScale";
import { WorkspaceSelect } from "./WorkspaceSelect";

/** In the panel the choices take a second row when they can't all fit in one, as at the largest sizes on a phone. */
export const WRAPPING_CHOICES = "w-full grid-flow-row! grid-cols-[repeat(auto-fit,minmax(min-content,1fr))]!";

export interface AaMenuProps {
  /** A portrait phone: List, Details and Class are in the panel, not at the top. */
  phone?: boolean;
  listRef?: RefObject<HTMLButtonElement | null>;
  detailsRef?: RefObject<HTMLButtonElement | null>;
  listOpen?: boolean;
  detailsOpen?: boolean;
  onToggleList?(): void;
  onToggleDetails?(): void;
  onClass?(): void;
  /** Teacher mode: the page's locked background is unlocked for editing, and the switch for it. */
  backgroundEditing?: boolean;
  onBackgroundEditing?(on: boolean): void;
}

const THEMES: { value: ThemeSetting; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "high-contrast", label: "High contrast" },
];

/**
 * The Display menu, "Aa" (Compact UI, Step 7; the design's Dock-Display): the theme, text size, Accessible sizes,
 * View, Mode and the course workspace, the settings a student changes while working., button size and high contrast, the settings a student changes while working. A
 * disclosure (a button that shows a panel), since a `role="menu"` can't hold a switch or a choice
 * (the base Menu says so). Settings, in the main menu, keeps the rest (font, motion, voice). Escape, a press
 * outside or tabbing away closes it.
 */
export function AaMenu({
  phone = false,
  listRef,
  detailsRef,
  listOpen,
  detailsOpen,
  onToggleList,
  onToggleDetails,
  onClass,
  backgroundEditing,
  onBackgroundEditing,
}: AaMenuProps) {
  const [open, setOpen] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const textScale = useSettings((s) => s.textScale);
  const buttonSize = useSettings((s) => s.buttonSize);
  const theme = useSettings((s) => s.theme);
  const update = useSettings((s) => s.update);
  const view = useSettings((s) => s.view);
  const mode = useSettings((s) => s.mode);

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

  // The panel hangs from its button's right edge, which on a phone (where the button is at the left) sent it off
  // the screen, and bigger buttons or text widen it (the owner's report from an iPhone: with Largest the panel
  // went off screen and couldn't be reached to set it back). Whenever it changes it's moved back inside.
  useLayoutEffect(() => {
    const el = panel.current;
    if (!open || !el) return;
    const place = () => {
      el.style.translate = "";
      // However tall the top bar has grown, the panel gets the room below it and scrolls inside that.
      el.style.maxHeight = "";
      const top = el.getBoundingClientRect().top;
      el.style.maxHeight = `${Math.max(160, window.innerHeight - top - 8)}px`;
      const box = el.getBoundingClientRect();
      const margin = 8;
      let dx = 0;
      if (box.right > window.innerWidth - margin) dx = window.innerWidth - margin - box.right;
      if (box.left + dx < margin) dx = margin - box.left;
      if (dx) el.style.translate = `${dx}px 0`;
    };
    place();
    // Bigger text or buttons change the layout after this render, so it's placed again when anything moves.
    const watcher = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
    watcher?.observe(el);
    watcher?.observe(document.documentElement);
    if (wrapper.current) watcher?.observe(wrapper.current);
    window.addEventListener("resize", place);
    return () => {
      watcher?.disconnect();
      window.removeEventListener("resize", place);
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
      <ToolButton
        ref={(el) => {
          button.current = el;
          // On a phone List and Details are inside this panel, so closing a drawer returns focus to this button.
          if (phone) {
            if (listRef) listRef.current = el;
            if (detailsRef) detailsRef.current = el;
          }
        }}
        nameBySize
        label="Display"
        icon={
          <span aria-hidden="true" className="text-(length:--mc-text-base) leading-none font-bold">
            Aa
          </span>
        }
        pressed={null}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-haspopup="true"
        onSelect={() => setOpen((o) => !o)}
        className="shrink-0 aria-expanded:border-accent aria-expanded:bg-selected aria-expanded:font-bold"
      />
      {open ? (
        <div
          id={panelId}
          ref={panel}
          role="group"
          aria-label="Text, buttons and view"
          className="absolute end-0 top-full z-40 mt-2 flex w-[min(24rem,calc(100vw-1rem))] flex-col overflow-y-auto gap-3 rounded-(--mc-radius) border-(length:--mc-border-width) border-solid border-border bg-bg p-3 shadow-lg"
        >
          <ProfileSelect className="flex-wrap justify-between" />
          <SegmentedControl<ThemeSetting>
            label="Theme"
            className={WRAPPING_CHOICES}
            options={THEMES}
            value={theme}
            onValueChange={(value) => update({ theme: value })}
          />
          <div role="group" aria-label="Text size" className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold">Text size</span>
            <span className="flex items-center gap-2">
              <Button iconOnly icon={<Minus size={20} />} aria-label="Smaller text" onClick={() => setScale(-1)} />
              <span aria-live="off" className="min-w-12 text-center font-semibold">
                {Math.round(textScale * 100)}%
              </span>
              <Button iconOnly icon={<Plus size={20} />} aria-label="Bigger text" onClick={() => setScale(1)} />
            </span>
          </div>
          <Switch
            label="Accessible sizes"
            description="Buttons 56 px and 8 px apart, with names under every tool"
            checked={buttonSize !== "compact"}
            onCheckedChange={(on) => update({ buttonSize: on ? "accessible" : "compact" })}
          />
          {buttonSize !== "compact" ? (
            <label className="flex min-h-(--mc-size-target) items-center gap-3 ps-3">
              <input
                type="checkbox"
                className="size-5 accent-(--mc-accent)"
                checked={buttonSize === "largest"}
                onChange={(e) => update({ buttonSize: e.target.checked ? "largest" : "accessible" })}
              />
              <span>Largest (64 px)</span>
            </label>
          ) : null}
          <SegmentedControl<"simple" | "advanced">
            label="View"
            className={WRAPPING_CHOICES}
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
          <ModeControl className={WRAPPING_CHOICES} />
          {mode === "teacher" && onBackgroundEditing ? (
            <Switch
              label="Edit the background"
              description="Unlock the worksheet or template behind this page, to select, move or delete it"
              checked={Boolean(backgroundEditing)}
              onCheckedChange={(on) => {
                onBackgroundEditing(on);
                announce(on ? "Background unlocked" : "Background locked");
              }}
            />
          ) : null}
          <WorkspaceSelect className="flex-wrap" />
          {phone ? (
            <div role="group" aria-label="Panels" className="flex flex-wrap gap-(--mc-size-gap)">
              <Button
                icon={<List size={20} />}
                aria-expanded={listOpen}
                aria-controls="list-drawer"
                onClick={() => {
                  setOpen(false);
                  onToggleList?.();
                }}
              >
                List
              </Button>
              <Button
                icon={<PanelRight size={20} />}
                aria-expanded={detailsOpen}
                aria-controls="details-drawer"
                onClick={() => {
                  setOpen(false);
                  onToggleDetails?.();
                }}
              >
                Details
              </Button>
              {mode === "teacher" ? (
                <Button
                  icon={<Users size={20} />}
                  aria-haspopup="dialog"
                  onClick={() => {
                    setOpen(false);
                    onClass?.();
                  }}
                >
                  Class
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
