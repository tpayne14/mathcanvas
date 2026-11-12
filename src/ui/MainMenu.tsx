import { Menu } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Button } from "./Button";
import { Island } from "./Island";

export interface MenuItem {
  label: string;
  icon: ReactNode;
  onSelect(): void;
  disabled?: boolean;
  /** Opens a dialog (announced as such). */
  dialog?: boolean;
}

/**
 * The ☰ menu at the top left, like Excalidraw's. A disclosure (a button that
 * shows a list of buttons), not an ARIA menu, so it works the same with Tab,
 * screen readers and switches. Escape, a click outside or tabbing away closes it.
 */
export function MainMenu({ items, footer }: { items: readonly MenuItem[]; footer?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    wrapper.current?.querySelector<HTMLElement>(`#${CSS.escape(panelId)} button:not([disabled])`)?.focus();
    const onPointerDown = (e: PointerEvent) => {
      if (!wrapper.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setOpen(false);
      button.current?.focus();
    };
    // Tabbing out of the menu closes it.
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
  }, [open, panelId]);

  const choose = (item: MenuItem) => {
    setOpen(false);
    // Focus the menu button first, so a dialog the item opens returns focus there.
    button.current?.focus();
    item.onSelect();
  };

  return (
    <div ref={wrapper} className="pointer-events-auto relative">
      <Island>
        <Button
          ref={button}
          variant="ghost"
          icon={<Menu size={22} />}
          iconOnly
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((o) => !o)}
        >
          Menu
        </Button>
      </Island>
      <div
        id={panelId}
        hidden={!open}
        className="absolute top-full left-0 z-20 mt-2 flex w-72 max-w-[calc(100vw-2rem)] flex-col gap-1 rounded-lg border-2 border-border bg-bg p-2 shadow-lg"
      >
        <p className="px-2 pb-1 text-lg font-bold">MathCanvas</p>
        {items.map((item) => (
          <Button
            key={item.label}
            variant="ghost"
            icon={item.icon}
            onClick={() => choose(item)}
            disabled={item.disabled}
            aria-haspopup={item.dialog ? "dialog" : undefined}
            className="justify-start"
          >
            {item.label}
          </Button>
        ))}
        {footer ? <div className="mt-1 border-t-2 border-border px-2 pt-2 text-sm text-muted">{footer}</div> : null}
      </div>
    </div>
  );
}
