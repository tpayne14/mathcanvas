import { SwapTableIcon } from "./SwapTableIcon";
import { TextSizeIcon } from "./TextSizeIcon";
import { DropFromFrameIcon } from "./DropFromFrameIcon";
import { ColorButton, NoteColorChoices } from "./ColorButton";
import { SWAP_LABEL, swapTooltip } from "../../doc/table";
import {
  Bold,
  BookOpen,
  Italic,
  Underline,
  ArrowDown,
  Cable,
  Unplug,
  ListTree,
  Divide,
  Eraser,
  Grid2x2,
  Lightbulb,
  X,
  Minus,
  Plus,
  ArrowLeft,
  ArrowRight,
  Maximize2,
  Move,
  Minimize2,
  ArrowUp,
  ChevronsDown,
  ChevronsUp,
  Headphones,
  AlignStartVertical,
  FileText,
  ImagePlus,
  Table2,
  ChartLine,
  Unlink,
  TextCursorInput,
  ListChecks,
  Square,
  Copy,
  Image as ImageIcon,
  Link,
  Lock,
  LockOpen,
  MoreHorizontal,
  Palette,
  PanelRight,
  Pencil,
  Trash2,
  Volume2,
} from "lucide-react";
import { openConnectDialog, useConnectMode } from "../connectMode";
import {
  Fragment,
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
import { TILE_GROUPS, tileName } from "../../doc/tiles";
import type { DocObject, Note, Table } from "../../doc/types";
import { Button } from "../base/Button";
import { Menu, type MenuItem } from "../base/Menu";
import { STEP_LABELS, type BoardAction, type StepAction } from "../../canvas/svg/boardActions";
import { overlaps, placeBar } from "./contextBarPlacement";
import { stepFontSize } from "./textSizes";
import { ALIGNMENTS, type Align } from "./alignObjects";
import { rememberTextSize, useMediaQuery } from "../../settings/settings";
import { barActions, hasTextSize, showsMoveAndResize, type BarAction, type BarContext } from "./contextBarActions";
import { isSquareGraph } from "../math/squareGraph";
import { consumePointer } from "../floatingUi";

/** The frame's button that takes everything out of it (the old "Empty frame"). */
export const DROP_FROM_FRAME = "Drop objects from frame";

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
  onFontSizes,
  frameHasContents,
  onAlign,
  onDescribe,
  onRename,
  onReplace,
  linkedHere,
  onUnlink,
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
  /** Sets several objects' sizes in one step (a multi-selection's Bigger and Smaller). */
  onFontSizes?(sizes: readonly { id: string; size: number }[]): void;
  /** For a selected frame: something is inside it (Drop objects from frame is offered only then). */
  frameHasContents?: boolean;
  /** Lines the selected objects up (Align, for two or more). */
  onAlign?(how: Align): void;
  /** Describe: a picture's alt text field, or a graph said in words. */
  onDescribe?(obj: DocObject): void;
  /** Rename: the Name field of a frame. */
  onRename?(id: string): void;
  /** Replace: another picture file in the same place. */
  onReplace?(id: string, file: File): void;
  /** For a selected graph: the tables and equations linked to it, each with an Unlink in More. */
  linkedHere?: readonly { id: string; name: string }[];
  onUnlink?(id: string): void;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const [active, setActive] = useState(0);
  const [adding, setAdding] = useState(false);
  // On a phone the style controls (color, width, fill) open in a floater from a Style button, not in the row.
  // The selection it was opened for: another selection starts with it closed.
  const [styleOpenFor, setStyleOpenFor] = useState<string | null>(null);
  const [floaterAt, setFloaterAt] = useState<{ top?: number; bottom?: number }>({});
  const floater = useRef<HTMLDivElement>(null);
  const styleButton = useRef<HTMLButtonElement>(null);
  const simple = useSettings((s) => s.view) === "simple";
  // Accessible sizes (or Largest) put words on every action; Compact keeps them for the primary action only.
  const names = useSettings((s) => s.buttonSize) !== "compact";
  // On a phone the bar is one row that scrolls sideways, not several that cover the board (the owner's report).
  const phone = useMediaQuery("(width < 48rem)");
  const ids = objects.map((o) => o.id);
  const key = ids.join(",");
  const styleOpen = styleOpenFor === key;
  const setStyleOpen = (open: boolean | ((o: boolean) => boolean)) =>
    setStyleOpenFor((was) => ((typeof open === "function" ? open(was === key) : open) ? key : null));
  const only = objects.length === 1 ? objects[0]! : null;
  const allLocked = objects.length > 0 && objects.every((o) => o.locked);
  // Teacher mode: move the selection onto the page's locked background, or off it (Track D, step D2).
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
    // Holding Shift hides the bar, so it can't be in the way of adding to the selection. Not while the focus is in
    // it: hiding the control that has the focus would drop the focus to the page, and Shift + Tab (Shift goes
    // down a moment before Tab) would then start from nowhere instead of going back from the bar.
    const on = (e: globalThis.KeyboardEvent) => setAdding(e.shiftKey && !bar.current?.contains(document.activeElement));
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
  // While a wire is being made (one end chosen, by tapping or by dragging) the bar is out of the way: it would cover
  // the points to join. It comes back when the connection is made or cancelled (the owner, 17 December 2026, T19).
  const connecting = useConnectMode((s) => s.from !== null);
  const visible = !hidden && !dragging && !adding && !connecting && (objects.length > 0 || Boolean(style));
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
              ? (editorBox(ids) ?? boundsUnion(canvas.current, ids))
              : area
                ? { left: area.left + area.width / 2, top: area.top, width: 0, height: 0 }
                : null;
        if (union && area) {
          // Never wider than the board it floats over (the drawers take the right of it): it wraps instead.
          el.style.maxWidth = `${Math.max(0, area.width - 16)}px`;
          // Measured at its full height: a shrunk bar (placeBar's `maxHeight`) scrolls instead of covering the object.
          el.style.maxHeight = "";
          const size = { width: el.offsetWidth, height: el.offsetHeight };
          let at = placeBar(union, size, area, pinned);
          // Never over the top bars (the menu and command box, the read-aloud island): where the bar would touch one,
          // the space it may use starts below them (the owner, 17 December 2026, T47 and T48).
          const lowest = topBarsBottom(el, {
            left: at.left,
            top: at.top,
            width: size.width,
            height: at.maxHeight ?? size.height,
          });
          if (lowest !== null && lowest + 8 > area.top)
            at = placeBar(
              union,
              size,
              { ...area, top: lowest + 8, height: Math.max(0, area.top + area.height - lowest - 8) },
              pinned,
            );
          el.style.maxHeight = at.maxHeight ? `${at.maxHeight}px` : "";
          el.style.overflowY = at.maxHeight ? "auto" : "";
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

  // The floater opens above the bar (below it when there's no room above), and a press outside or Escape closes it.
  useLayoutEffect(() => {
    if (!styleOpen || !bar.current) return;
    const rect = bar.current.getBoundingClientRect();
    setFloaterAt(rect.top > 220 ? { bottom: window.innerHeight - rect.top + 8 } : { top: rect.bottom + 8 });
  }, [styleOpen, phone, key]);
  useEffect(() => {
    if (!styleOpen) return;
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (floater.current?.contains(t) || styleButton.current?.contains(t)) return;
      setStyleOpenFor(null);
    };
    const esc = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setStyleOpenFor(null);
      styleButton.current?.focus();
    };
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("keydown", esc, true);
    return () => {
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("keydown", esc, true);
    };
  }, [styleOpen]);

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

  const showingEquations = useConnectMode((s) => Boolean(only && s.equations.includes(only.id)));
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
    ...(only?.type === "equation" && onCommand
      ? [
          {
            label: "Factor in an X-box",
            icon: <X size={18} />,
            groupStart: true,
            onSelect: () => onCommand("make an x box"),
          },
        ]
      : []),
    ...(only?.type === "equation" && onCommand
      ? [
          {
            label: "Show with tiles",
            icon: <Grid2x2 size={18} />,
            groupStart: true,
            onSelect: () => onCommand("make a mat from the equation"),
          },
        ]
      : []),
    ...(only && (only.type === "equation" || only.type === "system" || only.type === "table" || only.type === "graph")
      ? [
          {
            label: "Connect to…",
            icon: <Cable size={18} />,
            groupStart: true,
            onSelect: () => openConnectDialog(only.id, "connect"),
            disabled: Boolean(only.locked),
          },
          {
            label: "Disconnect…",
            icon: <Unplug size={18} />,
            onSelect: () => openConnectDialog(only.id, "disconnect"),
            disabled: Boolean(only.locked),
          },
        ]
      : []),
    ...(only?.type === "graph" && only.display !== "numberLine" && onCommand
      ? [
          {
            label: showingEquations ? "Hide equations" : "Show equations",
            icon: <ListTree size={18} />,
            groupStart: true,
            onSelect: () => onCommand(showingEquations ? "hide the equations" : "show the equations"),
          },
        ]
      : []),
    ...((only?.type === "equation" || only?.type === "system") && only.graphLink
      ? [
          {
            label: "Unlink from graph",
            icon: <Unlink size={18} />,
            groupStart: true,
            onSelect: () => run("unlinkGraph"),
            disabled: Boolean(only.locked),
          },
        ]
      : []),
    // A graph lists what is linked to it, so each can be unlinked from here.
    ...(only?.type === "graph" && onUnlink
      ? (linkedHere ?? []).map((link, i) => ({
          label: `Unlink ${link.name}`,
          icon: <Unlink size={18} />,
          groupStart: i === 0,
          onSelect: () => onUnlink(link.id),
        }))
      : []),
    ...(only?.type === "table"
      ? [
          {
            label: only.graphLink ? "Change graph…" : "Link to graph…",
            icon: <ChartLine size={18} />,
            groupStart: true,
            onSelect: () => run("linkGraph"),
            disabled: Boolean(only.locked),
          },
          ...(only.graphLink
            ? [
                {
                  label: "Unlink from graph",
                  icon: <Unlink size={18} />,
                  onSelect: () => run("unlinkGraph"),
                  disabled: Boolean(only.locked),
                },
              ]
            : []),
        ]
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
  /** An action in the bar: icon only with a tooltip in Compact (its words with Accessible sizes), or its words as the primary action. */
  const action = (
    label: string,
    icon: ReactNode,
    onClick: () => void,
    options: { primary?: boolean; danger?: boolean; shortcut?: string; key?: string; tooltip?: string } = {},
  ) => {
    const common = {
      "data-bar-item": "",
      tabIndex: tab(n++),
      icon,
      onClick,
      variant: options.danger ? ("danger" as const) : ("default" as const),
    };
    return options.primary || names ? (
      <Button key={options.key ?? label} {...common}>
        {label}
      </Button>
    ) : (
      <Button
        key={options.key ?? label}
        {...common}
        iconOnly
        aria-label={label}
        shortcut={options.shortcut}
        tooltip={options.tooltip}
      />
    );
  };
  // Moving and resizing without a drag: taps, for a student who can't aim (roadmap 2.5). Its own short menu, before
  // More, so More stays short enough to open whole on a phone.
  const stepItems: MenuItem[] = (
    [
      ["moveLeft", <ArrowLeft key="l" size={18} />],
      ["moveRight", <ArrowRight key="r" size={18} />],
      ["moveUp", <ArrowUp key="u" size={18} />],
      ["moveDown", <ArrowDown key="d" size={18} />],
      ["bigger", <Maximize2 key="b" size={18} />],
      ["smaller", <Minimize2 key="s" size={18} />],
    ] as [StepAction, ReactNode][]
  ).map(([step, icon]) => ({
    label: STEP_LABELS[step].menu,
    icon,
    onSelect: () => run(step),
    groupStart: step === "bigger",
  }));
  const stepMenu = () => (
    <Menu
      data-bar-item=""
      tabIndex={tab(n++)}
      icon={<Move size={18} />}
      items={stepItems}
      {...(names ? { children: "Move" } : { iconOnly: true, "aria-label": "Move and resize" })}
    />
  );
  const alignMenu = () =>
    objects.length > 1 && onAlign ? (
      <Menu
        data-bar-item=""
        tabIndex={tab(n++)}
        icon={<AlignStartVertical size={18} />}
        items={ALIGNMENTS.map((a) => ({ label: a.label, onSelect: () => onAlign(a.how) }))}
        {...(names ? { children: "Align" } : { iconOnly: true, "aria-label": "Align" })}
      />
    ) : null;
  const moreMenu = () => (
    <Menu
      data-bar-item=""
      tabIndex={tab(n++)}
      align="end"
      icon={<MoreHorizontal size={18} />}
      items={more}
      {...(names ? { children: "More" } : { iconOnly: true, "aria-label": "More" })}
    />
  );
  // Algebra tiles: two menus, each a tap to open and a tap to choose (no drag). Each item runs the same command
  // that is said or typed ("add two x tiles"), so the bar, the voice and the command box are one path.
  const tileMenu = (add: boolean, where: "" | "both" | "left" | "right" = "") => {
    const verb = add ? "Add" : "Take away";
    const phrase = where === "both" ? " both sides" : where ? ` the ${where} side` : "";
    const to = add ? " to" : " from";
    const items: MenuItem[] = TILE_GROUPS.map((g, i) => ({
      label: `${verb} ${tileName(g.kind, g.sign)}${where ? `${to}${phrase}` : ""}`,
      onSelect: () =>
        onCommand?.(`${add ? "add" : "remove"} ${tileName(g.kind, g.sign)}${where ? `${to}${phrase}` : ""}`),
      groupStart: i === 2 || i === 4,
    }));
    const name =
      where === "both"
        ? add
          ? "Add to both sides"
          : "Take from both sides"
        : where
          ? `${add ? "Add to" : "Take from"} ${where} side`
          : add
            ? "Add tile"
            : "Take away tile";
    return (
      <Menu
        key={name}
        data-bar-item=""
        tabIndex={tab(n++)}
        icon={add ? <Plus size={18} /> : <Minus size={18} />}
        items={items}
        children={name}
      />
    );
  };
  // The X-box's boxes one more or one less, for a switch or dwell user who can't type a number (the details panel is
  // beyond the screen's edge for someone who can't scroll). Each item runs "x box top add 1" and the like.
  const boxMenu = () => (
    <Menu
      key="x-box-change"
      data-bar-item=""
      tabIndex={tab(n++)}
      icon={<Plus size={18} />}
      items={(["top", "bottom", "left", "right"] as const).flatMap((name, i): MenuItem[] => [
        {
          label: `Add 1 to the ${name} box`,
          onSelect: () => onCommand?.(`x box ${name} add 1`),
          groupStart: i > 0,
        },
        { label: `Take 1 from the ${name} box`, onSelect: () => onCommand?.(`x box ${name} take away 1`) },
      ])}
      children="Change a box"
    />
  );
  const splitMenu = () => (
    <Menu
      key="split"
      data-bar-item=""
      tabIndex={tab(n++)}
      icon={<Divide size={18} />}
      items={[2, 3, 4, 5].map((groups) => ({
        label: `Split into ${groups} equal groups`,
        onSelect: () => onCommand?.(`split into ${groups} equal groups`),
      }))}
      children="Split"
    />
  );
  // A sticky note's color: one Note color button (a note-shaped swatch) with the six colors in a flyout, each said by
  // name and the note's own marked. The note's writing color is a different button (T37).
  const noteColorMenu = () => {
    const current = objects.every((o) => o.type === "note" && o.color === (objects[0] as Note).color)
      ? (objects[0] as Note).color
      : null;
    return (
      <ColorButton
        key="note-color"
        kind="note"
        swatch={current ? `var(--mc-note-${current})` : null}
        valueName={current ?? "mixed"}
      >
        <NoteColorChoices
          value={current}
          onPick={(color) => {
            onCommand?.(`make the note ${color}`);
          }}
        />
      </ColorButton>
    );
  };
  // A glossary card's writing: Bold, Italic and Underline, each a toggle that says whether it is on (and by its
  // letter and its style too, so never by color alone). They run the same words as voice does.
  const formatButtons = () => (
    <div
      key="textFormat"
      role="group"
      aria-label="Text style"
      className="flex flex-nowrap items-center gap-(--mc-size-gap)"
    >
      {(["bold", "italic", "underline"] as const).map((f) => {
        const on = objects.every((o) => o.type === "glossaryCard" && Boolean(o[f]));
        const word = `${f[0]!.toUpperCase()}${f.slice(1)}`;
        return (
          <Button
            key={f}
            data-bar-item=""
            tabIndex={tab(n++)}
            aria-pressed={on}
            title={word}
            aria-label={word}
            className={`px-2 ${on ? "bg-selected shadow-[inset_0_0_0_2px_var(--mc-accent)]" : ""}`}
            onClick={() => onCommand?.(`make the glossary card ${f}`)}
          >
            {f === "bold" ? <Bold size={18} /> : f === "italic" ? <Italic size={18} /> : <Underline size={18} />}
          </Button>
        );
      })}
    </div>
  );
  const textStep = () =>
    (only ? onFontSize : onFontSizes) && objects.length && objects.every(hasTextSize)
      ? ([1, -1] as const).map((d) => {
          const tip = d === 1 ? "Make text bigger" : "Make text smaller";
          const name = d === 1 ? "Bigger text" : "Smaller text";
          return (
            <Button
              key={d === 1 ? "bigger" : "smaller"}
              data-bar-item=""
              tabIndex={tab(n++)}
              title={tip}
              aria-label={name}
              className="px-2"
              onClick={() => {
                const sizes = objects.map((o) => ({
                  id: o.id,
                  size: stepFontSize(
                    (o.type === "text" ||
                    o.type === "note" ||
                    o.type === "glossaryCard" ||
                    o.type === "equation" ||
                    o.type === "system" ||
                    o.type === "shape"
                      ? o.fontSize
                      : 20) ?? 20,
                    d,
                  ),
                }));
                if (only) {
                  if (only.type !== "shape" && only.type !== "note" && only.type !== "glossaryCard")
                    rememberTextSize(
                      only.type === "system" ? "equation" : (only.type as "text" | "equation"),
                      sizes[0]!.size,
                    );
                  onFontSize!(only.id, sizes[0]!.size);
                } else onFontSizes!(sizes);
                announce(only ? `Text size ${sizes[0]!.size}` : `Text size changed for ${objects.length} objects`);
              }}
            >
              <TextSizeIcon bigger={d === 1} />
            </Button>
          );
        })
      : null;
  // Each action of the bar, drawn: barActions (contextBarActions.ts) says which, and in what order.
  const render: Partial<Record<BarAction, () => ReactNode>> = {
    edit: () =>
      action(only!.type === "geometry" ? "Edit shape" : "Edit", <Pencil size={18} />, () => onEdit!(only!.id), {
        primary: only!.type !== "equation" && only!.type !== "system",
      }),
    solve: () => action("Step by step", <ListChecks size={18} />, () => onCommand!("solve"), { primary: true }),
    linkSystem: () => action("Link to graph", <Cable size={18} />, () => openConnectDialog(only!.id, "connect")),
    listen: () => action("Listen", <Headphones size={18} />, () => onCommand!("play")),
    makeSquare: () => action("Make square", <Square size={18} />, () => onCommand!("make square")),
    editText: () => action("Edit", <Pencil size={18} />, () => canvas.current?.edit(only!.id), { primary: true }),
    noteColor: () => noteColorMenu(),
    changeWord: () =>
      action("Change word", <BookOpen size={18} />, () => onCommand!("change the word"), { primary: true }),
    textFormat: () => formatButtons(),
    fillBoxes: () => action("Fill in the boxes", <Pencil size={18} />, onDetails, { primary: true }),
    boxMenu: () => boxMenu(),
    boxHint: () => action("Hint", <Lightbulb size={18} />, () => onCommand!("x box hint")),
    factoredForm: () =>
      action("Write factored form", <Pencil size={18} />, () => onCommand!("write the factored form")),
    tilesAdd: () => tileMenu(true),
    tilesTake: () => tileMenu(false),
    tilesAddBoth: () => tileMenu(true, "both"),
    tilesTakeBoth: () => tileMenu(false, "both"),
    tilesSplit: () => splitMenu(),
    tilesZeroPairs: () => action("Remove zero pairs", <Eraser size={18} />, () => onCommand!("remove zero pairs")),
    tilesWriteEquation: () =>
      action("Write equation", <Pencil size={18} />, () => onCommand!("write the mat as an equation")),
    tilesUpdate: () =>
      action("Update from equation", <Table2 size={18} />, () => onCommand!("update the mat from the equation")),
    tilesAddLeft: () => tileMenu(true, "left"),
    tilesTakeLeft: () => tileMenu(false, "left"),
    tilesAddRight: () => tileMenu(true, "right"),
    tilesTakeRight: () => tileMenu(false, "right"),
    editTable: () =>
      action("Edit table", <Table2 size={18} />, () => canvas.current?.edit(only!.id), { primary: true }),
    swapTable: () =>
      action(SWAP_LABEL, <SwapTableIcon />, () => onCommand!("swap rows and columns"), {
        tooltip: swapTooltip(only as Table),
      }),
    describe: () =>
      action("Describe", <FileText size={18} />, () => onDescribe!(only!), { primary: only!.type === "image" }),
    replace: () => (
      <Fragment key="replace">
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
            if (file) onReplace!(only!.id, file);
          }}
        />
        {/* The click handler reads the ref only when pressed, never while rendering. */}
        {action("Replace", <ImagePlus size={18} />, () => fileInput.current?.click())}
      </Fragment>
    ),
    rename: () => action("Rename", <TextCursorInput size={18} />, () => onRename!(only!.id), { primary: true }),
    align: () => alignMenu(),
    editShapeText: () =>
      action("Edit text", <Pencil size={18} />, () => canvas.current?.edit(only!.id), { primary: true }),
    textSize: () => <Fragment key="textSize">{textStep()}</Fragment>,
    emptyFrame: () =>
      action(
        DROP_FROM_FRAME,
        <DropFromFrameIcon />,
        () => {
          run("emptyFrame");
          announce("Took everything out of the frame. It stays on the board. Press Ctrl + Z to undo.", "polite");
        },
        { tooltip: "Take every object out of the frame. The frame stays" },
      ),
    readAloud: () => action("Read aloud", <Volume2 size={18} />, () => onRead!(objects)),
    move: () => stepMenu(),
    more: () => moreMenu(),
    delete: () => action("Delete", <Trash2 size={18} />, remove, { danger: true, shortcut: "Delete" }),
  };
  const moveShown = useSettings((s) => showsMoveAndResize(s));
  const barContext: BarContext = {
    objects,
    simple,
    can: {
      edit: Boolean(onEdit),
      command: Boolean(onCommand),
      describe: Boolean(onDescribe),
      replace: Boolean(onReplace),
      rename: Boolean(onRename),
      fontSize: Boolean(only ? onFontSize : onFontSizes),
      align: Boolean(onAlign),
      read: Boolean(onRead),
    },
    moveAndResize: moveShown,
    squareGraph: only?.type === "graph" ? isSquareGraph(only) : false,
    frameHasContents: Boolean(frameHasContents),
  };
  return (
    <div
      ref={bar}
      role="toolbar"
      aria-label={`${label} tools`}
      data-testid="context-bar"
      data-floating-bar=""
      inert={inert}
      onKeyDown={onKeyDown}
      {...consumePointer}
      className={`fixed top-0 left-0 z-(--mc-z-bar) flex w-max items-center gap-(--mc-size-gap) rounded-[14px] border border-line bg-bg p-1.5 shadow-(--mc-shadow) [&_[data-testid=style-bar]]:rounded-none [&_[data-testid=style-bar]]:border-0 [&_[data-testid=style-bar]]:p-0 [&_[data-testid=style-bar]]:shadow-none ${
        phone ? "flex-nowrap" : "flex-wrap justify-center"
      }`}
      style={{ visibility: "hidden" }}
    >
      {/* On a phone everything is in one row that scrolls (menus are fixed to the screen, so the row does not cut them off). */}
      <div
        className={
          phone
            ? "flex min-w-0 flex-1 touch-pan-x items-center gap-(--mc-size-gap) overflow-x-auto overflow-y-hidden overscroll-x-contain [&>*]:shrink-0 [&_[data-testid=style-bar]]:w-max [&_[data-testid=style-bar]]:max-w-none [&_[data-testid=style-bar]]:flex-nowrap [&_[data-testid=style-bar]]:justify-start"
            : "contents"
        }
        data-testid="context-bar-row"
      >
        {simple && objects.length ? null : phone && style ? (
          <Button
            ref={styleButton}
            data-bar-item=""
            tabIndex={tab(n++)}
            icon={<Palette size={18} />}
            aria-expanded={styleOpen}
            aria-haspopup="dialog"
            onClick={() => setStyleOpen((o) => !o)}
          >
            Style
          </Button>
        ) : (
          style
        )}
        {/* The renderers read refs only in click handlers, never while rendering. */}
        {/* eslint-disable-next-line react-hooks/refs */}
        {objects.length ? <>{barActions(barContext).map((id) => render[id]?.())}</> : null}
      </div>
      {phone && style && styleOpen ? (
        <div
          ref={floater}
          role="group"
          aria-label="Style"
          data-testid="style-floater"
          className="fixed inset-x-2 z-(--mc-z-bar) mx-auto flex max-w-md justify-center [&_span.w-px]:hidden rounded-[14px] border border-line bg-bg p-2 shadow-(--mc-shadow)"
          style={floaterAt}
        >
          {style}
        </div>
      ) : null}
    </div>
  );
}

/** The box of the text being typed in place, which grows with each new line (the object's own bounds lag behind it). */
function editorBox(ids: readonly string[]) {
  for (const id of ids) {
    const el = document.querySelector<HTMLElement>(`.mc-text-editor[data-editing-id="${CSS.escape(id)}"]`);
    if (!el) continue;
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  }
  return null;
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

/** The bottom edge of the lowest top-of-screen island the box would touch (none: null), not counting the bar itself. */
function topBarsBottom(bar: HTMLElement, box: { left: number; top: number; width: number; height: number }) {
  const board = document.getElementById("canvas-region")?.getBoundingClientRect();
  if (!board) return null;
  let lowest: number | null = null;
  for (const other of document.querySelectorAll<HTMLElement>("[data-canvas-bar=top]")) {
    if (other === bar || bar.contains(other)) continue;
    const r = other.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0 || r.top > board.top + board.height / 2) continue;
    if (overlaps(box, { left: r.left, top: r.top, width: r.width, height: r.height }))
      lowest = Math.max(lowest ?? 0, r.bottom);
  }
  return lowest;
}

/**
 * The board's visible area: its box, less the List and Details drawers when they're open over its right edge,
 * and less the dock and corners along its bottom (the bar never covers them).
 */
function boardArea() {
  const board = document.getElementById("canvas-region")?.getBoundingClientRect();
  if (!board) return undefined;
  let right = board.right;
  for (const drawer of document.querySelectorAll<HTMLElement>("aside[id$=-drawer]")) {
    const box = drawer.getBoundingClientRect();
    if (box.width > 0 && box.left < right && box.right > board.left) right = Math.max(board.left, box.left);
  }
  let left = board.left;
  // The zoom buttons and the undo buttons float down the board's left and right edges: the bar's room is between
  // them, so it never covers them (T48). Not on a phone, where the bar is one scrolling row.
  if (!window.matchMedia("(width < 48rem)").matches) {
    const third = board.width / 3;
    for (const control of document.querySelectorAll<HTMLElement>("[data-canvas-bar=bottom] *")) {
      if (getComputedStyle(control).pointerEvents !== "auto") continue;
      if (control.parentElement && getComputedStyle(control.parentElement).pointerEvents === "auto") continue;
      const box = control.getBoundingClientRect();
      if (box.width <= 0 || box.height <= 0) continue;
      if (box.right <= board.left + third) left = Math.max(left, box.right + 8);
      else if (box.left >= board.right - third) right = Math.min(right, box.left - 8);
    }
  }
  let bottom = board.bottom;
  const below = document.querySelector<HTMLElement>("[data-canvas-bar=bottom]")?.getBoundingClientRect();
  if (below && below.height > 0 && below.top > board.top) bottom = Math.min(bottom, below.top - 8);
  // The on-screen keyboard (a phone) covers the bottom of the page: the bar stays above it.
  const viewport = window.visualViewport;
  if (viewport && viewport.scale <= 1.01) bottom = Math.min(bottom, viewport.offsetTop + viewport.height - 8);
  // On a phone the top bars (the menu, the command box, the read-aloud island) take the whole top of the board:
  // the bar's space starts below them, so it is never under them or cut off (the owner, 17 December 2026, T47).
  let top = board.top;
  if (window.matchMedia("(width < 48rem)").matches) {
    for (const bar of document.querySelectorAll<HTMLElement>("[data-canvas-bar=top]")) {
      const box = bar.getBoundingClientRect();
      if (box.height > 0 && box.top < board.top + board.height / 2) top = Math.max(top, box.bottom + 8);
    }
    top = Math.min(top, bottom);
  }
  return { left, top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
}
