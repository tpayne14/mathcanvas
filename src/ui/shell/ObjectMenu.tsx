import {
  Fragment,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type Ref,
} from "react";
import { createPortal } from "react-dom";
import { ChevronRight, Check } from "lucide-react";
import { Button, type ButtonProps } from "../base/Button";
import { Tooltip } from "../base/Tooltip";
import { setRef, type Labelled } from "../base/behaviour";
import { dangerous, MENU_ITEM, MENU_KEY, MENU_SEPARATOR, MENU_TITLE } from "../base/menuStyles";
import { FOCUS_RING, ICON, TRANSITION, UNAVAILABLE } from "../base/styles";
import type { ObjectMenuAction, ObjectMenuModel } from "../objectMenu";

/**
 * The object menu's looks and keys (docs/design-system.md, section 9, "Object menu"): a row of tiles (an
 * icon above a short word) fixed at the top, then labeled groups of rows that scroll inside when the screen
 * is short. Both the context bar's ··· button and the board's right-click show it.
 *
 * Keys: the tiles and the list are one sequence. Left and Right move along the tile row, Down from a tile
 * goes to the first row of the list, Up from the first row goes back to the tiles; Home and End go to the
 * ends, a letter goes to the next item starting with it, Enter or Space chooses, Escape and Tab close (and
 * return the focus). Arrange is a submenu: Right or Enter opens it, Left or Escape closes just it.
 */

const PANEL = [
  "flex w-max min-w-58 max-w-[calc(100dvw-1rem)] flex-col gap-(--mc-size-gap) overflow-hidden p-1.5",
  "rounded-(--mc-radius-lg) border border-solid border-line bg-bg shadow-(--mc-shadow) text-fg",
  FOCUS_RING,
].join(" ");

const TILE = [
  "flex min-h-(--mc-size-target) min-w-(--mc-size-target) flex-1 flex-col items-center justify-center gap-0.5",
  "rounded-(--mc-radius-sm) border-0 bg-transparent px-2 py-1.5 text-center font-sans leading-tight",
  "text-(length:--mc-text-sm) text-fg",
  TRANSITION,
  FOCUS_RING,
  UNAVAILABLE,
  "not-aria-disabled:hover:bg-surface-2 focus-visible:bg-surface-2",
].join(" ");

/** Less room than this beside the bar, and the menu is taller than the room allows: it covers the bar instead. */
const MIN_ROOM_PX = 160;

const GROUP_LABEL = "px-2.5 pt-1 pb-0.5 font-bold text-(length:--mc-text-sm) text-muted";

export interface ObjectMenuPanelProps {
  model: ObjectMenuModel;
  /** The menu's name for a screen reader ("More", "Board"). */
  label: string;
  /** A small title shown at the top (right-click: what it's for). */
  heading?: string;
  onClose(returnFocus: boolean): void;
  /** Whether it is placed (until then it is hidden and takes no focus). */
  ready?: boolean;
  style?: CSSProperties;
  className?: string;
  ref?: Ref<HTMLDivElement>;
  id?: string;
  labelledBy?: string;
  testId?: string;
}

export function ObjectMenuPanel(props: ObjectMenuPanelProps) {
  const { model, label, heading, onClose, ready = true, style, className, ref, id, labelledBy, testId } = props;
  /** The submenu that's open (Arrange), by the tile's id. */
  const [subOf, setSubOf] = useState<string | null>(null);
  const sub = subOf ? (model.tiles.find((t) => t.id === subOf) ?? null) : null;
  const view: ObjectMenuModel = sub?.submenu
    ? { tiles: [], groups: [{ label: sub.label, items: sub.submenu }] }
    : model;
  const flat = [...view.tiles, ...view.groups.flatMap((g) => g.items)];
  const tileCount = view.tiles.length;
  const [active, setActive] = useState(0);
  const els = useRef<(HTMLButtonElement | null)[]>([]);
  const root = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!ready) return;
    (els.current[active] ?? root.current)?.focus({ preventScroll: false });
    // Focus follows the active item and the view.
  }, [active, subOf, ready]);

  const choose = (action: ObjectMenuAction) => {
    if (action.disabled) return;
    if (action.submenu) {
      // Focus rests on the menu while the view changes: the pressed tile goes away, and a focus that is lost
      // would read as the menu being left (which closes it).
      root.current?.focus();
      setSubOf(action.id);
      setActive(0);
      return;
    }
    onClose(true);
    action.run();
  };

  const closeSub = () => {
    const at = model.tiles.findIndex((t) => t.id === subOf);
    root.current?.focus();
    setSubOf(null);
    setActive(Math.max(0, at));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const last = flat.length - 1;
    const inTiles = active < tileCount;
    let to: number | undefined;
    switch (event.key) {
      case "ArrowDown":
        to = inTiles ? (tileCount <= last ? tileCount : 0) : active >= last ? 0 : active + 1;
        break;
      case "ArrowUp":
        to = inTiles ? last : active === tileCount && tileCount > 0 ? 0 : active - 1;
        if (to < 0) to = last;
        break;
      case "ArrowRight": {
        const here = flat[active];
        if (here?.submenu) {
          choose(here);
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        if (inTiles) to = (active + 1) % tileCount;
        else return;
        break;
      }
      case "ArrowLeft":
        if (sub) {
          event.preventDefault();
          event.stopPropagation();
          closeSub();
          return;
        }
        if (inTiles) to = (active - 1 + tileCount) % tileCount;
        else return;
        break;
      case "Home":
        to = 0;
        break;
      case "End":
        to = last;
        break;
      case "Escape":
        event.preventDefault();
        // So Escape doesn't also leave focus in place, or close a dialog the menu is in.
        event.stopPropagation();
        if (sub) closeSub();
        else onClose(true);
        return;
      case "Tab":
        event.preventDefault();
        event.stopPropagation();
        onClose(true);
        return;
      default: {
        if (event.key.length !== 1 || event.key === " " || event.ctrlKey || event.metaKey || event.altKey) return;
        const letter = event.key.toLocaleLowerCase();
        for (let step = 1; step <= flat.length; step++) {
          const i = (active + step) % flat.length;
          if (flat[i]!.label.trim().toLocaleLowerCase().startsWith(letter)) {
            to = i;
            break;
          }
        }
        if (to === undefined) return;
      }
    }
    event.preventDefault();
    event.stopPropagation();
    setActive(to);
  };

  let n = 0;
  const item = (action: ObjectMenuAction, tile: boolean) => {
    const index = n++;
    const Icon = action.icon;
    const checkable = action.checked !== undefined;
    const button = (
      <button
        key={action.id}
        ref={(el) => {
          els.current[index] = el;
        }}
        type="button"
        role={checkable ? "menuitemcheckbox" : "menuitem"}
        aria-checked={checkable ? action.checked : undefined}
        aria-haspopup={action.submenu ? "menu" : undefined}
        aria-disabled={action.disabled || undefined}
        aria-keyshortcuts={action.shortcut?.keys}
        tabIndex={-1}
        data-object-action={action.id}
        onClick={() => choose(action)}
        onFocus={() => setActive(index)}
        className={tile ? TILE : `${MENU_ITEM} ${action.danger || dangerous(action.label) ? "text-danger" : ""}`}
      >
        <span aria-hidden="true" className={ICON}>
          <Icon />
        </span>
        {action.label}
        {!tile && action.shortcut ? (
          <span aria-hidden="true" className={MENU_KEY}>
            {action.shortcut.label}
          </span>
        ) : null}
        {!tile && checkable && action.checked ? (
          <span aria-hidden="true" className={`${ICON} ms-auto`}>
            <Check />
          </span>
        ) : null}
        {!tile && action.submenu ? (
          <span aria-hidden="true" className={`${ICON} ms-auto`}>
            <ChevronRight />
          </span>
        ) : null}
      </button>
    );
    return action.tooltip ? (
      <Tooltip key={action.id} label={action.tooltip}>
        {button}
      </Tooltip>
    ) : (
      button
    );
  };

  return (
    <div
      ref={(el) => {
        root.current = el;
        setRef(ref, el);
      }}
      id={id}
      role="menu"
      aria-label={labelledBy ? undefined : label}
      aria-labelledby={labelledBy}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      onContextMenu={(event) => event.preventDefault()}
      style={ready ? style : { ...style, visibility: "hidden" }}
      className={`${PANEL} ${className ?? ""}`}
      data-testid={testId ?? "object-menu"}
    >
      {heading ? (
        <div aria-hidden="true" className={MENU_TITLE}>
          {heading}
        </div>
      ) : null}
      {view.tiles.length ? (
        <div role="group" aria-label="Common actions" className="flex shrink-0 gap-(--mc-size-gap)">
          {view.tiles.map((t) => item(t, true))}
        </div>
      ) : null}
      <div
        data-object-menu-list=""
        className="flex min-h-0 flex-col gap-(--mc-size-gap) overflow-y-auto overscroll-contain"
      >
        {view.groups.map((group, g) => (
          <Fragment key={g}>
            {g > 0 || view.tiles.length ? <div role="separator" className={MENU_SEPARATOR} /> : null}
            <div role="group" aria-label={group.label ?? group.name} className="flex flex-col gap-(--mc-size-gap)">
              {group.label ? (
                <div aria-hidden="true" className={GROUP_LABEL}>
                  {group.label}
                </div>
              ) : null}
              {group.items.map((a) => item(a, false))}
            </div>
          </Fragment>
        ))}
      </div>
    </div>
  );
}

/** --mc-size-gap in pixels: the least space kept between the menu and the edge of the screen. */
function sizeGapPx() {
  const root = getComputedStyle(document.documentElement);
  const value = root.getPropertyValue("--mc-size-gap").trim();
  const number = parseFloat(value);
  if (Number.isNaN(number)) return 0;
  return value.endsWith("rem") ? number * parseFloat(root.fontSize) : number;
}

/** The right-click menu: opens at the pointer (or where Shift + F10 was pressed), kept on screen. */
export function ObjectContextMenu(props: {
  at: { x: number; y: number };
  label: string;
  heading?: string;
  /** Builds the menu's model (called as it draws). */
  model: () => ObjectMenuModel;
  onClose(returnFocus: boolean): void;
  container?: Element | null;
}) {
  const { at, label, heading, model, onClose, container } = props;
  const box = useRef<HTMLDivElement | null>(null);
  const [place, setPlace] = useState<{ x: number; y: number; maxHeight: number } | null>(null);
  const closing = useRef(false);
  const close = (returnFocus: boolean) => {
    if (closing.current) return;
    closing.current = true;
    onClose(returnFocus);
  };

  useLayoutEffect(() => {
    if (!box.current) return;
    const edge = sizeGapPx();
    const maxHeight = window.innerHeight - 2 * edge;
    const rect = box.current.getBoundingClientRect();
    const height = Math.min(rect.height, maxHeight);
    const x = Math.max(edge, Math.min(at.x, window.innerWidth - edge - rect.width));
    const y = Math.max(edge, Math.min(at.y, window.innerHeight - edge - height));
    setPlace({ x, y, maxHeight });
  }, [at]);

  // A press outside closes it, and focus goes wherever the press put it; so does focus leaving it.
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) close(false);
    };
    const el = box.current;
    const onFocusOut = (event: FocusEvent) => {
      if (!el?.contains(event.relatedTarget as Node | null)) close(false);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    el?.addEventListener("focusout", onFocusOut);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      el?.removeEventListener("focusout", onFocusOut);
    };
    // close only calls onClose once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return createPortal(
    <ObjectMenuPanel
      ref={box}
      model={model()}
      label={label}
      heading={heading ?? label}
      onClose={close}
      ready={place !== null}
      testId="context-menu"
      className="fixed z-(--mc-z-dialog)"
      style={{ left: place?.x ?? at.x, top: place?.y ?? at.y, maxHeight: place?.maxHeight }}
    />,
    container ?? document.body,
  );
}

type ObjectMenuButtonProps = Omit<
  ButtonProps,
  "children" | "aria-haspopup" | "aria-expanded" | "aria-controls" | "aria-pressed" | "onClick"
> &
  Labelled & {
    model: ObjectMenuModel;
    /** The selected object's box on screen: the menu opens on the side of the bar away from it. */
    objectBox?: () => { top: number; height: number } | null;
  };

/**
 * The ··· button of the context bar: opens the object menu on the side of the bar away from the object, never
 * over the bar. Taller than the room, the list scrolls inside while the tiles stay at the top.
 */
export function ObjectMenuButton(props: ObjectMenuButtonProps) {
  const {
    model,
    objectBox,
    ref,
    id: givenId,
    ...rest
  } = props as ObjectMenuButtonProps & { ref?: Ref<HTMLButtonElement> };
  const generated = useId();
  const triggerId = givenId ?? generated;
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<{ left: number; top: number; maxHeight: number } | null>(null);
  const wrapper = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const panel = useRef<HTMLDivElement | null>(null);

  const close = (returnFocus: boolean) => {
    setOpen(false);
    setPlace(null);
    if (returnFocus) trigger.current?.focus();
  };

  // A press outside, or the focus leaving, closes it without moving the focus.
  useEffect(() => {
    if (!open) return;
    const shut = () => {
      setOpen(false);
      setPlace(null);
    };
    const onPointerDown = (event: PointerEvent) => {
      if (wrapper.current?.contains(event.target as Node)) return;
      shut();
    };
    const onFocusOut = (event: FocusEvent) => {
      if (wrapper.current?.contains(event.relatedTarget as Node | null)) return;
      shut();
    };
    const el = wrapper.current;
    document.addEventListener("pointerdown", onPointerDown, true);
    el?.addEventListener("focusout", onFocusOut);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      el?.removeEventListener("focusout", onFocusOut);
    };
  }, [open]);

  // In the browser's top layer, so it is above every bar whatever stacking context its button is in.
  useLayoutEffect(() => {
    const el = panel.current;
    if (!open || !el || typeof el.showPopover !== "function") return;
    try {
      el.popover = "manual";
      el.showPopover();
    } catch {
      // A browser without the Popover API: it stays a plain fixed layer.
    }
  }, [open]);

  // Placed beside the trigger's bar: on the side away from the object, on the other when only that one holds
  // it whole, else on the side with more room, scrolling inside.
  useLayoutEffect(() => {
    const el = panel.current;
    const from = trigger.current;
    if (!open || !el || !from) return;
    const edge = sizeGapPx();
    const barEl = from.closest<HTMLElement>("[data-testid=context-bar]") ?? from;
    const bar = barEl.getBoundingClientRect();
    const gap = 4;
    const natural = el.getBoundingClientRect().height;
    const above = bar.top - edge - gap;
    const below = window.innerHeight - bar.bottom - edge - gap;
    const object = objectBox?.() ?? null;
    const awayAbove = object ? bar.top + bar.height / 2 < object.top + object.height / 2 : false;
    const room = (up: boolean) => (up ? above : below);
    let up = awayAbove;
    if (room(up) < natural) {
      if (room(!up) >= natural) up = !up;
      else up = room(true) > room(false);
    }
    const left = (() => {
      const box = el.getBoundingClientRect();
      const x = from.getBoundingClientRect().right - box.width;
      return Math.max(edge, Math.min(x, window.innerWidth - edge - box.width));
    })();
    // Hardly any room beside the bar (a short screen at a large text size): it takes the whole screen height
    // instead, over the bar, and scrolls inside.
    // The tile row never scrolls, so the room must hold it and some of the list.
    const tilesHeight = el.querySelector<HTMLElement>("[role=group]")?.getBoundingClientRect().height ?? 0;
    if (room(up) < tilesHeight + MIN_ROOM_PX) {
      setPlace({ left, top: edge, maxHeight: Math.max(0, window.innerHeight - 2 * edge) });
      return;
    }
    const height = Math.min(natural, room(up));
    setPlace({ left, top: up ? bar.top - gap - height : bar.bottom + gap, maxHeight: height });
  }, [open, objectBox]);

  return (
    <div ref={wrapper} className="relative inline-block">
      <Button
        {...(rest as ButtonProps)}
        ref={(el: HTMLButtonElement | null) => {
          trigger.current = el;
          setRef(ref, el);
        }}
        id={triggerId}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? `${triggerId}-menu` : undefined}
        onClick={() => (open ? close(false) : setOpen(true))}
        onKeyDown={(event) => {
          rest.onKeyDown?.(event);
          if (event.defaultPrevented) return;
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            setOpen(true);
          }
        }}
      />
      {open ? (
        <ObjectMenuPanel
          ref={panel}
          id={`${triggerId}-menu`}
          model={model}
          label="More"
          labelledBy={triggerId}
          onClose={close}
          ready={place !== null}
          className="fixed inset-auto z-(--mc-z-drawer) m-0"
          style={{ left: place?.left ?? 0, top: place?.top ?? 0, maxHeight: place?.maxHeight }}
        />
      ) : null}
    </div>
  );
}
