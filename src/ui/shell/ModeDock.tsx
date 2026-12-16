import { Check } from "lucide-react";
import {
  Fragment,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { ToolButton, Tooltip } from "../base";
import { setRef } from "../base/behaviour";
import { MENU_ITEM, MENU_PANEL, MENU_TITLE } from "../base/menuStyles";
import { ICON, ISLAND } from "../base/styles";

/** Extra attributes a tool's button takes: handlers (a drag onto the board) and `data-*` hooks for specs. */
export type ModeButtonProps = Omit<
  ComponentPropsWithoutRef<"button">,
  "children" | "aria-pressed" | "aria-label" | "onClick" | "type"
> &
  Record<`data-${string}`, string | undefined>;

/** The button's props without `title`, which is shown as a tooltip and not as the browser's own. */
function withoutTitle(props: ModeButtonProps | undefined): ModeButtonProps | undefined {
  if (!props) return props;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { title, ...rest } = props;
  return rest;
}

export interface ModeTool {
  /** What `active` and `onSelect` call it. */
  id: string;
  /** Its name, read aloud and shown in its tooltip. */
  label: string;
  icon: ReactNode;
  /** Its key ("S"), shown in the tooltip. */
  key?: string;
  /** Pressed on its own (a toggle such as Sliders), instead of by being the active tool. */
  pressed?: boolean;
  /** Called after a plain click (default: `onSelect(id)` on the dock). */
  onPress?: (event: { detail: number }) => void;
  /** Handlers and `data-*` attributes for the button (`data-geometry-tool`). */
  buttonProps?: ModeButtonProps;
  disabled?: boolean;
}

export interface ModeFlyout {
  /** The flyout's name ("Constructions"); its button reads "Constructions: angle bisector". */
  flyout: string;
  /** A title over the members (optional). */
  title?: string;
  members: readonly ModeTool[];
  /** `data-*` attributes for the flyout's button (`construct-button`), and its test id. A function gets the member it stands for now. */
  buttonProps?: ModeButtonProps | ((chosen: ModeTool) => ModeButtonProps);
  /** Raised by the mode (a key) to open the flyout's menu: it opens each time this number changes. */
  openSignal?: number;
  /** Asked before the button acts on a click: true skips it (a press that was a drag of the chosen member). */
  skipPress?: () => boolean;
  /** The menu's `data-testid` (`construct-menu`). */
  menuTestId?: string;
  /** Shown instead of the last member's own icon (rarely needed). */
  icon?: ReactNode;
}

export type ModeDockItem = ModeTool | ModeFlyout;

const isFlyout = (item: ModeDockItem): item is ModeFlyout => "flyout" in item;

export interface ModeDockProps {
  /** "Geometry tools": the `<nav>`'s name. */
  label: string;
  groups: readonly (readonly ModeDockItem[])[];
  /** The tool in use. */
  active: string;
  onSelect(id: string, byKeyboard: boolean): void;
  /** Shown over the dock's own `data-testid`. */
  testId?: string;
  className?: string;
  /** The dock's own props, such as a ref for the sidebar's drop target. */
  navProps?: ModeButtonProps;
  navRef?: React.Ref<HTMLElement>;
}

/**
 * The mode dock (docs/modes-plan.md, Step 1): a mode's own tools as one island at the bottom center, the same
 * look and behavior as the board's tool dock. Icons with a tooltip, or with Accessible sizes the name under each.
 * Similar tools share a flyout: the button shows the member last used; pressed again it opens a menu of the
 * members above the dock (arrow keys move, Enter chooses, Esc closes and returns focus). Arrow Up on it opens it
 * too. It is centered when it fits and scrolls sideways when it doesn't.
 */
export function ModeDock({ label, groups, active, onSelect, testId, className = "", navProps, navRef }: ModeDockProps) {
  // The member each flyout stands for: the last one used, the first to start.
  const [last, setLast] = useState<Record<string, string>>({});
  const nav = useRef<HTMLElement | null>(null);
  for (const group of groups)
    for (const item of group)
      if (isFlyout(item) && item.members.some((m) => m.id === active) && last[item.flyout] !== active)
        setLast((prev) => ({ ...prev, [item.flyout]: active }));

  useEffect(() => {
    nav.current
      ?.querySelector<HTMLElement>("[aria-pressed=true]")
      ?.scrollIntoView?.({ inline: "nearest", block: "nearest" });
  }, [active]);

  const divider = <span aria-hidden="true" className="mx-1 my-1.5 w-px shrink-0 self-stretch bg-line" />;
  return (
    <nav
      {...navProps}
      ref={(el) => {
        nav.current = el;
        setRef(navRef, el);
      }}
      aria-label={label}
      data-floating-bar=""
      data-testid={testId}
      className={`${ISLAND} relative z-(--mc-z-dock) max-w-full overflow-x-auto ${className}`}
    >
      <div role="group" aria-label={label} className="flex w-max items-center gap-(--mc-size-gap)">
        {groups.map((group, g) => (
          <Fragment key={g}>
            {g ? divider : null}
            {group.map((item) =>
              isFlyout(item) ? (
                <FlyoutButton
                  key={item.flyout}
                  item={item}
                  active={active}
                  chosen={item.members.find((m) => m.id === last[item.flyout]) ?? item.members[0]!}
                  onSelect={onSelect}
                />
              ) : (
                <ToolItem key={item.id} tool={item} active={active} onSelect={onSelect} />
              ),
            )}
          </Fragment>
        ))}
      </div>
    </nav>
  );
}

function ToolItem({ tool, active, onSelect }: { tool: ModeTool; active: string; onSelect: ModeDockProps["onSelect"] }) {
  // How it was pressed: a keyboard press arrives as a click with no pointer (detail 0).
  const detail = useRef(1);
  return (
    <ToolButton
      look="dock"
      nameBySize
      label={tool.label}
      icon={tool.icon}
      pressed={tool.pressed ?? active === tool.id}
      shortcut={tool.key}
      aria-keyshortcuts={tool.key}
      disabled={tool.disabled}
      className="shrink-0 touch-none select-none"
      {...tool.buttonProps}
      onClick={(e) => {
        detail.current = e.detail;
      }}
      onSelect={() => {
        if (tool.onPress) tool.onPress({ detail: detail.current });
        else onSelect(tool.id, detail.current === 0);
      }}
    />
  );
}

function FlyoutButton({
  item,
  active,
  chosen,
  onSelect,
}: {
  item: ModeFlyout;
  active: string;
  chosen: ModeTool;
  onSelect: ModeDockProps["onSelect"];
}) {
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  // How it was pressed: a keyboard press arrives as a click with no pointer (detail 0).
  const detail = useRef(1);
  const [place, setPlace] = useState<{ left: number; bottom: number } | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const menu = useRef<HTMLDivElement>(null);
  const rows = useRef<(HTMLButtonElement | null)[]>([]);
  const id = useId();
  const inside = item.members.some((m) => m.id === active);

  const show = () => {
    const at = item.members.findIndex((m) => m.id === chosen.id);
    setIndex(Math.max(0, at));
    setPlace(null);
    setOpen(true);
  };
  const close = (returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) trigger.current?.focus();
  };

  useLayoutEffect(() => {
    if (!open || !menu.current || !trigger.current) return;
    const from = trigger.current.getBoundingClientRect();
    const box = menu.current.getBoundingClientRect();
    const left = Math.max(8, Math.min(from.left + from.width / 2 - box.width / 2, window.innerWidth - box.width - 8));
    setPlace({ left, bottom: window.innerHeight - from.top + 8 });
  }, [open]);
  useEffect(() => {
    if (open) rows.current[index]?.focus();
  }, [open, index]);
  // Opens when the mode raises its signal (a key): the state is adjusted while rendering, as React advises.
  const [seen, setSeen] = useState(item.openSignal ?? 0);
  if (item.openSignal !== undefined && item.openSignal !== seen) {
    setSeen(item.openSignal);
    show();
  }
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (menu.current?.contains(t) || trigger.current?.contains(t)) return;
      setOpen(false);
    };
    document.addEventListener("pointerdown", down);
    return () => document.removeEventListener("pointerdown", down);
  }, [open]);

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const n = item.members.length;
    if (e.key === "ArrowDown") setIndex((i) => (i + 1) % n);
    else if (e.key === "ArrowUp") setIndex((i) => (i + n - 1) % n);
    else if (e.key === "Home") setIndex(0);
    else if (e.key === "End") setIndex(n - 1);
    else if (e.key === "Escape" || e.key === "Tab") {
      e.stopPropagation();
      close(true);
    } else return;
    e.preventDefault();
  };

  const choose = (m: ModeTool, byKeyboard: boolean) => {
    close(true);
    if (m.onPress) m.onPress({ detail: byKeyboard ? 0 : 1 });
    else onSelect(m.id, byKeyboard);
  };

  return (
    <>
      <ToolButton
        ref={trigger}
        look="dock"
        nameBySize
        label={`${item.flyout}: ${chosen.label.toLowerCase()}`}
        icon={
          <span className="relative inline-flex">
            {item.icon ?? chosen.icon}
            <span
              aria-hidden="true"
              className="absolute -right-1.5 -bottom-1 size-0 border-4 border-solid border-transparent border-r-current border-b-current opacity-70"
            />
          </span>
        }
        pressed={inside}
        shortcut={chosen.key}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        className="shrink-0"
        {...(typeof item.buttonProps === "function" ? item.buttonProps(chosen) : item.buttonProps)}
        onKeyDown={(e) => {
          if (e.key === "ArrowUp") {
            e.preventDefault();
            show();
          }
        }}
        onClick={(e) => {
          detail.current = e.detail;
        }}
        onSelect={() => {
          if (item.skipPress?.()) return;
          // Not in use: the member last used is chosen. In use: its members open.
          if (!inside) onSelect(chosen.id, detail.current === 0);
          else if (open) close(false);
          else show();
        }}
      />
      {open ? (
        <div
          ref={menu}
          id={id}
          role="menu"
          tabIndex={-1}
          aria-label={item.flyout}
          data-testid={item.menuTestId}
          onKeyDown={onKey}
          style={place ? { left: place.left, bottom: place.bottom } : { left: 0, bottom: 0, visibility: "hidden" }}
          className={`fixed z-(--mc-z-drawer) ${MENU_PANEL}`}
        >
          {item.title ? <p className={MENU_TITLE}>{item.title}</p> : null}
          {item.members.map((m, i) => (
            <Tooltip key={m.id} label={m.buttonProps?.title} placement="bottom">
              <button
                ref={(el) => {
                  rows.current[i] = el;
                }}
                type="button"
                role="menuitemradio"
                aria-checked={active === m.id}
                tabIndex={i === index ? 0 : -1}
                disabled={m.disabled}
                data-testid={m.buttonProps?.["data-testid"]}
                {...withoutTitle(m.buttonProps)}
                onClick={(e) => choose(m, e.detail === 0)}
                className={MENU_ITEM}
              >
                <span aria-hidden="true" className={ICON}>
                  {m.icon}
                </span>
                {m.label}
                {active === m.id ? <Check aria-hidden="true" className="ms-auto" /> : null}
              </button>
            </Tooltip>
          ))}
        </div>
      ) : null}
    </>
  );
}
