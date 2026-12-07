import {
  ArrowDown,
  ArrowUp,
  ChevronsDown,
  ChevronsUp,
  Headphones,
  AlignStartVertical,
  ALargeSmall,
  FileText,
  ImagePlus,
  Table2,
  TextCursorInput,
  ArrowDownToLine,
  Frame,
  ListChecks,
  Square,
  Copy,
  Image as ImageIcon,
  Link,
  Lock,
  LockOpen,
  MoreHorizontal,
  PanelRight,
  Pencil,
  Trash2,
  Volume2,
} from "lucide-react";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { useSettings } from "../../settings/settings";
import { announce } from "../../a11y/announcer";
import type { CanvasController } from "../../canvas";
import { canLink } from "../../doc/links";
import { typeName } from "../../doc/naming";
import type { DocObject } from "../../doc/types";
import { Button } from "../base/Button";
import { Menu, type MenuItem } from "../base/Menu";
import type { BoardAction } from "../../canvas/svg/boardActions";
import { placeBar } from "./contextBarPlacement";
import { stepFontSize } from "./textSizes";
import { ALIGNMENTS, type Align } from "./alignObjects";
import { rememberTextSize, useMediaQuery } from "../../settings/settings";

/**
 * The bar that floats over the selected object (docs/design-system.md; the prototype's contextual bar): what
 * you can do to this object, within reach of it. It follows the object as the board moves, is hidden while
 * the object is being dragged or edited in place, and sits at the board's bottom edge on a portrait phone.
 *
 * Keyboard: one Tab stop (its first or last-used button), then the arrow keys move along it (wrapping),
 * Home and End go to the ends, and Escape returns to the object. Name: "<Type> tools".
 */
export function ContextBar({
  objects,
  canvas,
  pinned,
  hidden,
  onEdit,
  onRead,
  onDetails,
  inert,
  title,
  style,
  onLink,
  onCommand,
  onFontSize,
  onGroup,
  onAlign,
  onDescribe,
  onRename,
  onReplace,
}: {
  objects: readonly DocObject[];
  canvas: RefObject<CanvasController | null>;
  /** Portrait phone: at the board's bottom edge. */
  pinned: boolean;
  /** The object is being moved, resized or edited in place. */
  hidden: boolean;
  onEdit?(id: string): void;
  onRead?(objects: readonly DocObject[]): void;
  onDetails(): void;
  inert?: boolean;
  /** The bar's name when nothing is selected ("Pen"): the drawing tool in hand. */
  title?: string;
  /** The style controls (color, fill, width), shown first. */
  style?: ReactNode;
  onLink?(id: string): void;
  /** Runs a typed or spoken command ("solve", "play") as the command box would. */
  onCommand?(text: string): void;
  /** Sets a text or equation's size (Bigger and Smaller). */
  onFontSize?(id: string, size: number): void;
  /** Puts the selected objects in a new frame (Group). */
  onGroup?(ids: readonly string[]): void;
  /** Lines the selected objects up (Align, for two or more). */
  onAlign?(how: Align): void;
  /** Describe: a picture's alt text field, or a graph said in words. */
  onDescribe?(obj: DocObject): void;
  /** Rename: the Name field of a frame. */
  onRename?(id: string): void;
  /** Replace: another picture file in the same place. */
  onReplace?(id: string, file: File): void;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const [active, setActive] = useState(0);
  const [adding, setAdding] = useState(false);
  const simple = useSettings((s) => s.view) === "simple";
  // On a phone the bar is one row that scrolls sideways, not several that cover the board (the owner's report).
  const phone = useMediaQuery("(width < 48rem)");
  const ids = objects.map((o) => o.id);
  const key = ids.join(",");
  const only = objects.length === 1 ? objects[0]! : null;
  const allLocked = objects.length > 0 && objects.every((o) => o.locked);
  const label = only ? typeName(only) : objects.length ? `${objects.length} objects` : (title ?? "Drawing");

  // A press on the board hides it until the press ends: it would be in the way of a drag.
  useEffect(() => {
    const down = (e: PointerEvent) => {
      if (
        e.target instanceof Element &&
        e.target.closest("#canvas-region") &&
        !e.target.closest("[data-testid=context-bar]")
      )
        setDragging(true);
    };
    const up = () => setDragging(false);
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
    };
  }, []);

  // Shift is how more objects are added to the selection: the bar steps aside so it doesn't cover them.
  useEffect(() => {
    const on = (e: globalThis.KeyboardEvent) => setAdding(e.shiftKey);
    const off = () => setAdding(false);
    window.addEventListener("keydown", on, true);
    window.addEventListener("keyup", on, true);
    window.addEventListener("blur", off);
    return () => {
      window.removeEventListener("keydown", on, true);
      window.removeEventListener("keyup", on, true);
      window.removeEventListener("blur", off);
    };
  }, []);

  // Follows the selection, frame by frame (the board may pan, zoom or animate under it).
  const visible = !hidden && !dragging && !adding && (objects.length > 0 || Boolean(style));
  useLayoutEffect(() => {
    let frame = 0;
    const place = () => {
      const el = bar.current;
      if (el) {
        const area = boardArea();
        // With no selection (a drawing tool in hand) it sits at the top middle of the board.
        // A table being filled in on the board has its own buttons under it: the bar would cover them.
        const union =
          !visible || document.querySelector(".mc-table-editor")
            ? null
            : ids.length
              ? boundsUnion(canvas.current, ids)
              : area
                ? { left: area.left + area.width / 2, top: area.top, width: 0, height: 0 }
                : null;
        if (union && area) {
          // Never wider than the board it floats over (the drawers take the right of it): it wraps instead.
          el.style.maxWidth = `${Math.max(0, area.width - 16)}px`;
          const at = placeBar(union, { width: el.offsetWidth, height: el.offsetHeight }, area, pinned);
          el.style.visibility = "visible";
          // left and top, not a transform: a transform would make the menus (fixed to the screen) follow the bar.
          el.style.left = `${Math.round(at.left)}px`;
          el.style.top = `${Math.round(at.top)}px`;
        } else el.style.visibility = "hidden";
      }
      frame = requestAnimationFrame(place);
    };
    place();
    return () => cancelAnimationFrame(frame);
    // `key` stands for the ids.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canvas, key, visible, pinned]);

  const buttons = () => [...(bar.current?.querySelectorAll<HTMLButtonElement>("[data-bar-item]") ?? [])];
  const focusItem = (index: number) => {
    const list = buttons();
    if (!list.length) return;
    const to = (index + list.length) % list.length;
    setActive(to);
    list[to]!.focus();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    // Keys inside the open More menu belong to the menu.
    if ((e.target as Element).closest("[role=menu]")) return;
    const list = buttons();
    const at = list.indexOf(e.target as HTMLButtonElement);
    if (at < 0) return;
    const go = (index: number) => {
      e.preventDefault();
      focusItem(index);
    };
    if (e.key === "ArrowRight") go(at + 1);
    else if (e.key === "ArrowLeft") go(at - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(list.length - 1);
    else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      canvas.current?.focus();
    }
  };

  const run = (action: BoardAction) => canvas.current?.runAction(action);
  const remove = () => {
    run("delete");
    announce(`Deleted ${label}. Press Ctrl + Z to undo.`, "polite");
  };

  const more: MenuItem[] = [
    {
      label: "Duplicate",
      icon: <Copy size={18} />,
      onSelect: () => run("duplicate"),
      shortcut: { label: "Ctrl + D", keys: "Control+D" },
    },
    {
      label: allLocked ? "Unlock" : "Lock",
      icon: allLocked ? <LockOpen size={18} /> : <Lock size={18} />,
      onSelect: () => run("lock"),
      shortcut: { label: "Ctrl + Shift + L", keys: "Control+Shift+L" },
    },
    ...(only && onLink && canLink(only)
      ? [{ label: "Link", icon: <Link size={18} />, onSelect: () => onLink(only.id) }]
      : []),
    { label: "Copy as picture", icon: <ImageIcon size={18} />, onSelect: () => run("png"), groupStart: true },
    { label: "Bring forward", icon: <ArrowUp size={18} />, onSelect: () => run("forward"), groupStart: true },
    { label: "Send backward", icon: <ArrowDown size={18} />, onSelect: () => run("backward") },
    { label: "Bring to front", icon: <ChevronsUp size={18} />, onSelect: () => run("front") },
    { label: "Send to back", icon: <ChevronsDown size={18} />, onSelect: () => run("back") },
    { label: "Details", icon: <PanelRight size={18} />, onSelect: onDetails, groupStart: true },
  ];

  const tab = (i: number) => (active === i ? 0 : -1);
  let n = 0;
  const alignMenu = () =>
    objects.length > 1 && onAlign ? (
      <Menu
        data-bar-item=""
        tabIndex={tab(n++)}
        icon={<AlignStartVertical size={18} />}
        items={ALIGNMENTS.map((a) => ({ label: a.label, onSelect: () => onAlign(a.how) }))}
      >
        Align
      </Menu>
    ) : null;
  const moreMenu = () => (
    <Menu data-bar-item="" tabIndex={tab(n++)} align="end" icon={<MoreHorizontal size={18} />} items={more}>
      More
    </Menu>
  );
  return (
    <div
      ref={bar}
      role="toolbar"
      aria-label={`${label} tools`}
      data-testid="context-bar"
      data-floating-bar=""
      inert={inert}
      onKeyDown={onKeyDown}
      className={`fixed top-0 left-0 z-(--mc-z-bar) flex w-max items-center gap-2 rounded-lg border border-border bg-bg p-1 shadow-md [&_[data-testid=style-bar]]:rounded-none [&_[data-testid=style-bar]]:border-0 [&_[data-testid=style-bar]]:p-0 [&_[data-testid=style-bar]]:shadow-none ${
        phone ? "flex-nowrap" : "flex-wrap justify-center"
      }`}
      style={{ visibility: "hidden" }}
    >
      {/* On a phone everything is in one row that scrolls (menus are fixed to the screen, so the row does not cut them off). */}
      <div
        className={
          phone
            ? "flex min-w-0 flex-1 touch-pan-x items-center gap-2 overflow-x-auto overflow-y-hidden overscroll-x-contain [&>*]:shrink-0 [&_[data-testid=style-bar]]:w-max [&_[data-testid=style-bar]]:max-w-none [&_[data-testid=style-bar]]:flex-nowrap [&_[data-testid=style-bar]]:justify-start"
            : "contents"
        }
        data-testid="context-bar-row"
      >
        {simple && objects.length ? null : style}
        {objects.length ? (
          <>
            {only && onEdit && (only.type === "equation" || only.type === "graph" || only.type === "geometry") ? (
              <Button data-bar-item="" tabIndex={tab(n++)} icon={<Pencil size={18} />} onClick={() => onEdit(only.id)}>
                {only.type === "geometry" ? "Edit shape" : "Edit"}
              </Button>
            ) : null}
            {only?.type === "equation" && onCommand ? (
              <Button
                data-bar-item=""
                tabIndex={tab(n++)}
                icon={<ListChecks size={18} />}
                onClick={() => onCommand("solve")}
              >
                Solve step by step
              </Button>
            ) : null}
            {only?.type === "graph" && onCommand ? (
              <Button
                data-bar-item=""
                tabIndex={tab(n++)}
                icon={<Headphones size={18} />}
                onClick={() => onCommand("play")}
              >
                Listen
              </Button>
            ) : null}
            {!simple && only?.type === "graph" && only.display !== "numberLine" && onCommand ? (
              <Button
                data-bar-item=""
                tabIndex={tab(n++)}
                icon={<Square size={18} />}
                onClick={() => onCommand("make square")}
              >
                Make square
              </Button>
            ) : null}
            {only?.type === "table" ? (
              <Button
                data-bar-item=""
                tabIndex={tab(n++)}
                icon={<Table2 size={18} />}
                onClick={() => canvas.current?.edit(only.id)}
              >
                Edit table
              </Button>
            ) : null}
            {only && (only.type === "image" || only.type === "graph") && onDescribe ? (
              <Button
                data-bar-item=""
                tabIndex={tab(n++)}
                icon={<FileText size={18} />}
                onClick={() => onDescribe(only)}
              >
                Describe
              </Button>
            ) : null}
            {only?.type === "image" && onReplace ? (
              <>
                <input
                  ref={fileInput}
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  tabIndex={-1}
                  aria-label="Choose a picture to put here"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (file) onReplace(only.id, file);
                  }}
                />
                <Button
                  data-bar-item=""
                  tabIndex={tab(n++)}
                  icon={<ImagePlus size={18} />}
                  onClick={() => fileInput.current?.click()}
                >
                  Replace
                </Button>
              </>
            ) : null}
            {only?.type === "frame" && onRename ? (
              <Button
                data-bar-item=""
                tabIndex={tab(n++)}
                icon={<TextCursorInput size={18} />}
                onClick={() => onRename(only.id)}
              >
                Rename
              </Button>
            ) : null}
            {alignMenu()}
            {only && onFontSize && (only.type === "text" || only.type === "equation")
              ? ([1, -1] as const).map((d) => (
                  <Button
                    key={d}
                    data-bar-item=""
                    tabIndex={tab(n++)}
                    icon={<ALargeSmall size={18} />}
                    onClick={() => {
                      const size = stepFontSize(only.fontSize, d);
                      rememberTextSize(only.type === "equation" ? "equation" : "text", size);
                      onFontSize(only.id, size);
                      announce(`Text size ${size}`);
                    }}
                  >
                    {d === 1 ? "Bigger" : "Smaller"}
                  </Button>
                ))
              : null}
            {only?.type === "frame" ? (
              <Button
                data-bar-item=""
                tabIndex={tab(n++)}
                icon={<ArrowDownToLine size={18} />}
                onClick={() => run("emptyFrame")}
              >
                Empty frame
              </Button>
            ) : null}
            {!simple && objects.length > 0 && !objects.some((o) => o.type === "frame") && onGroup ? (
              <Button data-bar-item="" tabIndex={tab(n++)} icon={<Frame size={18} />} onClick={() => onGroup(ids)}>
                Put in a frame
              </Button>
            ) : null}
            {onRead ? (
              <Button data-bar-item="" tabIndex={tab(n++)} icon={<Volume2 size={18} />} onClick={() => onRead(objects)}>
                Read aloud
              </Button>
            ) : null}
            {moreMenu()}
            <Button data-bar-item="" tabIndex={tab(n++)} variant="danger" icon={<Trash2 size={18} />} onClick={remove}>
              Delete
            </Button>
          </>
        ) : null}
      </div>
    </div>
  );
}

function boundsUnion(canvas: CanvasController | null, ids: readonly string[]) {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const id of ids) {
    const b = canvas?.screenBounds(id);
    if (!b) continue;
    left = Math.min(left, b.left);
    top = Math.min(top, b.top);
    right = Math.max(right, b.left + b.width);
    bottom = Math.max(bottom, b.top + b.height);
  }
  return left === Infinity ? null : { left, top, width: right - left, height: bottom - top };
}

/** The board's visible area: its box, less the List and Details drawers when they're open over its right edge. */
function boardArea() {
  const board = document.getElementById("canvas-region")?.getBoundingClientRect();
  if (!board) return undefined;
  let right = board.right;
  for (const drawer of document.querySelectorAll<HTMLElement>("aside[id$=-drawer]")) {
    const box = drawer.getBoundingClientRect();
    if (box.width > 0 && box.left < right && box.right > board.left) right = Math.max(board.left, box.left);
  }
  return { left: board.left, top: board.top, width: right - board.left, height: board.height };
}
