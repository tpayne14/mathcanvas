import {
  Cable,
  ChartLine,
  ClipboardCopy,
  ClipboardPaste,
  Copy,
  Frame,
  FlipHorizontal2,
  FlipVertical2,
  Grid2x2,
  Grid3x3,
  Image as ImageIcon,
  Layers,
  Link,
  ListTree,
  Lock,
  LockOpen,
  Magnet,
  PackageOpen,
  PanelRight,
  Paintbrush,
  PaintBucket,
  Pencil,
  Scissors,
  SquareDashedMousePointer,
  Trash2,
  Unlink,
  Unplug,
  X,
  ArrowDown,
  ArrowUp,
  ChevronsDown,
  ChevronsUp,
  Grid2x2Check,
  type LucideIcon,
} from "lucide-react";
import { canLink } from "../doc/links";
import { objectOf, type DocObject, type ObjectId, type WorkspaceDocument } from "../doc/types";
import { SHORTCUTS, type BoardAction } from "../canvas/svg/boardActions";

/**
 * The one menu of what can be done to an object (Track Q, step Q8): the context bar's ··· button and the
 * board's right-click menu both show what this returns, so they never differ. A row of tiles for the common
 * actions, then labeled groups of what is special to this object. Actions that can't run are left out, not
 * greyed, except "Paste style", which says why in its tooltip.
 */
export interface ObjectMenuAction {
  /** A stable name for tests and the model's own checks ("duplicate", "arrange", "flipHorizontal"). */
  id: string;
  /** The words, and the name. */
  label: string;
  icon: LucideIcon;
  shortcut?: { label: string; keys: string };
  /** Deleting: shown in the danger color (the words say it too). */
  danger?: boolean;
  /** Can't be chosen now (only "Paste style"): the tooltip says why. */
  disabled?: boolean;
  tooltip?: string;
  /** A checkable item (Snap to grid): whether it's on. */
  checked?: boolean;
  /** A submenu (Arrange): its items, instead of `run`. */
  submenu?: ObjectMenuAction[];
  run(): void;
}

export interface ObjectMenuModel {
  /** The tile row: Duplicate, Lock (or Unlock), Copy as picture, Arrange. */
  tiles: ObjectMenuAction[];
  /** The list under it. A group with a label gets a small heading. */
  /** `label` is shown as a heading; `name` names a group without one, for a screen reader and switch scanning. */
  groups: { label?: string; name?: string; items: ObjectMenuAction[] }[];
}

/** What the menu needs from where it is shown (the bar, or the board's right-click). */
export interface ObjectMenuHost {
  /** Runs a board action on the selection (the board's own `runAction`). */
  run(action: BoardAction): void;
  /** Where the menu is: right-click adds Cut, Copy and Paste, and the empty board's menu. */
  where: "bar" | "board";
  /** Runs a typed or spoken command ("make an x box"). */
  command?(text: string): void;
  /** Opens Details for the selection. */
  details?(): void;
  /** Opens the object's link field, when it isn't the board's own handling. */
  link?(id: ObjectId): void;
  /** For a graph: the tables and equations linked to it. */
  linkedHere?: readonly { id: string; name: string }[];
  unlink?(id: string): void;
  /** Opens the dialog that connects or disconnects an object. */
  connect?(id: ObjectId, mode: "connect" | "disconnect"): void;
  /** A graph is listing its equations now. */
  showingEquations?: boolean;
  /** A style is copied, so Paste style can run. */
  styleCopied?: boolean;
  /** Whether the board has these (default true). */
  wrap?: boolean;
  emptyFrame?: boolean;
  /** The board's grid: undefined when the board can't show one. */
  grid?: boolean;
  snap?: boolean;
  /** Actions of whoever opened the board (an assignment's). */
  extra?(ids: readonly ObjectId[]): ObjectMenuAction[];
}

const key = (action: BoardAction) => SHORTCUTS[action];

/** Whether every object chosen can be mirrored (shapes, lines, arrows, pen strokes, pictures). */
const flippable = (chosen: readonly DocObject[]) =>
  chosen.every((o) => o.type === "shape" || o.type === "freehand" || o.type === "image");

export function objectMenu(
  doc: Pick<WorkspaceDocument, "objects" | "order">,
  selection: readonly ObjectId[],
  host: ObjectMenuHost,
): ObjectMenuModel {
  const full = doc as WorkspaceDocument;
  const chosen = selection.map((id) => objectOf(full, id)).filter((o): o is DocObject => Boolean(o));
  const run = (action: BoardAction) => () => host.run(action);
  const make = (
    id: string,
    label: string,
    icon: LucideIcon,
    onRun: () => void,
    extra: Partial<ObjectMenuAction> = {},
  ): ObjectMenuAction => ({ id, label, icon, run: onRun, ...extra });
  const board = (
    action: BoardAction,
    label: string,
    icon: LucideIcon,
    extra: Partial<ObjectMenuAction> = {},
  ): ObjectMenuAction => {
    const shortcut = key(action);
    return make(action, label, icon, run(action), { ...(shortcut ? { shortcut } : {}), ...extra });
  };

  // The empty board.
  if (!chosen.length) {
    const groups: ObjectMenuModel["groups"] = [
      {
        name: "Edit",
        items: [
          board("paste", "Paste", ClipboardPaste),
          board("selectAll", "Select all", SquareDashedMousePointer),
          board("png", "Copy the board as a picture", ImageIcon),
        ],
      },
    ];
    const view: ObjectMenuAction[] = [];
    if (host.grid !== undefined) view.push(board("grid", host.grid ? "Hide grid" : "Show grid", Grid3x3));
    if (host.snap !== undefined) view.push(board("snapToGrid", "Snap to grid", Magnet, { checked: host.snap }));
    if (view.length) groups.push({ name: "Grid", items: view });
    if (doc.order.some((id) => objectOf(full, id)?.locked))
      groups.push({ name: "Locks", items: [board("unlockAll", "Unlock all", LockOpen)] });
    return { tiles: [], groups };
  }

  const one = chosen.length === 1 ? chosen[0]! : null;
  const free = chosen.filter((o) => !o.locked);
  const allLocked = !free.length;
  const details = host.details ? [make("details", "Details", PanelRight, host.details)] : [];

  // Locked: only what leaves it as it is, and Unlock.
  if (allLocked) {
    return {
      tiles: [board("lock", "Unlock", LockOpen), board("png", "Copy as picture", ImageIcon)],
      groups: [
        { items: [board("copy", "Copy", ClipboardCopy)] },
        ...(details.length ? [{ items: details }] : []),
        ...(host.extra?.(selection).length ? [{ name: "Assignment", items: host.extra(selection) }] : []),
      ],
    };
  }

  const tiles: ObjectMenuAction[] = [
    board("duplicate", "Duplicate", Copy),
    board("lock", "Lock", Lock),
    board("png", "Copy as picture", ImageIcon),
    make("arrange", "Arrange", Layers, () => undefined, {
      submenu: [
        board("front", "Bring to front", ChevronsUp),
        board("forward", "Bring forward", ArrowUp),
        board("backward", "Send backward", ArrowDown),
        board("back", "Send to back", ChevronsDown),
      ],
    }),
  ];

  const groups: ObjectMenuModel["groups"] = [];
  if (host.where === "board")
    groups.push({
      name: "Clipboard",
      items: [
        board("cut", "Cut", Scissors),
        board("copy", "Copy", ClipboardCopy),
        board("paste", "Paste", ClipboardPaste),
      ],
    });

  // Show as: an equation, or a grid of boxes' way back.
  const command = host.command;
  const showAs: ObjectMenuAction[] = [];
  if (command && one?.type === "equation") {
    showAs.push(
      make("tiles", "Algebra tiles", Grid2x2, () => command("make a mat from the equation")),
      make("xbox", "An X-box", X, () => command("make an x box")),
    );
  }
  if (command && (one?.type === "equation" || one?.type === "system"))
    showAs.push(make("gridBoxes", "Grid boxes", Grid3x3, () => command("put in grid boxes")));
  if (command && one?.type === "gridMath")
    showAs.push(make("equation", "An equation", Pencil, () => command("make an equation from the grid")));
  if (showAs.length) groups.push({ label: "Show as", items: showAs });

  // Links.
  const links: ObjectMenuAction[] = [];
  const connect = host.connect;
  if (
    one &&
    connect &&
    (one.type === "equation" ||
      one.type === "system" ||
      one.type === "table" ||
      one.type === "graph" ||
      one.type === "gridMath")
  )
    links.push(
      make("connect", "Connect to…", Cable, () => connect(one.id, "connect")),
      make("disconnect", "Disconnect…", Unplug, () => connect(one.id, "disconnect")),
    );
  if (
    chosen.length === 2 &&
    chosen.some((o) => o.type === "equation" || o.type === "system") &&
    chosen.some((o) => o.type === "graph")
  )
    links.push(board("linkFunction", "Link function to graph", ChartLine));
  if (one?.type === "table")
    links.push(board("linkGraph", one.graphLink ? "Change graph…" : "Link to graph…", ChartLine));
  if ((one?.type === "table" || one?.type === "equation" || one?.type === "system") && one.graphLink)
    links.push(board("unlinkGraph", "Unlink from graph", Unlink));
  if (one?.type === "graph" && one.display !== "numberLine" && command)
    links.push(
      make("equations", host.showingEquations ? "Hide equations" : "Show equations", ListTree, () =>
        command(host.showingEquations ? "hide the equations" : "show the equations"),
      ),
    );
  if (one?.type === "graph" && host.unlink) {
    const unlink = host.unlink;
    for (const l of host.linkedHere ?? [])
      links.push(make(`unlink:${l.id}`, `Unlink ${l.name}`, Unlink, () => unlink(l.id)));
  }
  if (one && canLink(one)) {
    const link = host.link;
    links.push(
      make("link", one.link ? "Edit link…" : "Add link…", Link, link ? () => link(one.id) : run("link"), {
        ...(key("link") ? { shortcut: key("link")! } : {}),
      }),
    );
  }
  if (links.length) groups.push({ label: "Links", items: links });

  // Frame.
  const frame: ObjectMenuAction[] = [];
  const loose = free.filter((o) => o.type !== "frame");
  if ((host.wrap ?? true) && loose.length) frame.push(board("wrap", "Put in a new frame", Frame));
  if (
    (host.emptyFrame ?? true) &&
    one?.type === "frame" &&
    doc.order.some((id) => objectOf(full, id)?.frameId === one.id)
  )
    frame.push(board("emptyFrame", "Take everything out of the frame", PackageOpen));
  if (frame.length) groups.push({ label: "Frame", items: frame });

  // Style.
  if (one)
    groups.push({
      label: "Style",
      items: [
        board("copyStyles", "Copy style", Paintbrush),
        board("pasteStyles", "Paste style", PaintBucket, {
          ...(host.styleCopied ? {} : { disabled: true, tooltip: "Copy a style first, with Copy style" }),
        }),
      ],
    });

  // What belongs to the kind of object.
  const kind: ObjectMenuAction[] = [];
  if (one?.type === "geometry")
    kind.push(
      board("geometryGrid", one.backgroundOnBoard ? "Hide grid in geometry" : "Show grid in geometry", Grid2x2Check),
    );
  if (flippable(chosen))
    kind.push(
      board("flipHorizontal", "Flip horizontal", FlipHorizontal2),
      board("flipVertical", "Flip vertical", FlipVertical2),
    );
  if (kind.length) groups.push({ name: "Change", items: kind });

  if (details.length) groups.push({ name: "Details", items: details });
  const extra = host.extra?.(selection) ?? [];
  if (extra.length) groups.push({ name: "Assignment", items: extra });
  groups.push({ name: "Delete", items: [board("delete", "Delete", Trash2, { danger: true })] });
  return { tiles, groups };
}

/** Every action in the model, tiles and submenus included, in order. */
export function allActions(model: ObjectMenuModel): ObjectMenuAction[] {
  const list: ObjectMenuAction[] = [];
  const add = (a: ObjectMenuAction) => {
    list.push(a);
    a.submenu?.forEach(add);
  };
  model.tiles.forEach(add);
  model.groups.forEach((g) => g.items.forEach(add));
  return list;
}
