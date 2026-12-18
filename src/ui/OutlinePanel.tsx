import {
  ChartSpline,
  Circle,
  Diamond,
  Frame as FrameIcon,
  Image as ImageIcon,
  Minus,
  MoveHorizontal,
  MoveRight,
  Pencil,
  Braces,
  StickyNote,
  BookOpen,
  Radical,
  Square,
  Grid2x2,
  X as XIcon,
  Calculator as CalculatorIcon,
  Table as TableIcon,
  Triangle,
  Type,
} from "lucide-react";
import { useEffect, useState, type KeyboardEvent, type ReactNode } from "react";
import { ChevronDown, ChevronRight, Grid3x3, Search } from "lucide-react";
import { SegmentedControl } from "./base";
import { describeInDocument } from "../doc/describe";
import { frameContentsByFrame, frameOf, outlineOrder } from "../doc/frames";
import { groupName, groupStrokes, type StrokeGroup } from "../canvas/svg/strokeGroups";
import { colorName } from "../doc/palette";
import { showsNumberLine } from "../math/numberLine";
import { displayName, typeName } from "../doc/naming";
import type { DocObject, ObjectId, WorkspaceDocument } from "../doc/types";

export interface OutlinePanelProps {
  doc: WorkspaceDocument;
  selection: readonly ObjectId[];
  onSelect(ids: readonly ObjectId[]): void;
  /** Enter: start editing the object (focus moves to its details). */
  onEdit(id: ObjectId): void;
  /** F2: rename the object. */
  onRename(id: ObjectId): void;
  onDelete(ids: readonly ObjectId[]): void;
  /** Alt+arrow keys: move objects on the board. */
  onNudge(ids: readonly ObjectId[], dx: number, dy: number): void;
  /** Lets the app move focus to an item (e.g. after adding an object). */
  focusRequest?: { id: ObjectId; seq: number } | null;
}

const ICON_SIZE = 18;

function iconFor(obj: DocObject): ReactNode {
  if (obj.type === "text") return <Type size={ICON_SIZE} />;
  if (obj.type === "note") return <StickyNote size={ICON_SIZE} />;
  if (obj.type === "glossaryCard") return <BookOpen size={ICON_SIZE} />;
  if (obj.type === "freehand") return <Pencil size={ICON_SIZE} />;
  if (obj.type === "equation") return <Radical size={ICON_SIZE} />;
  if (obj.type === "system") return <Braces size={ICON_SIZE} />;
  if (obj.type === "image") return <ImageIcon size={ICON_SIZE} />;
  if (obj.type === "frame") return <FrameIcon size={ICON_SIZE} />;
  if (obj.type === "geometry") return <Triangle size={ICON_SIZE} />;
  if (obj.type === "table") return <TableIcon size={ICON_SIZE} />;
  if (obj.type === "tiles") return <Grid2x2 size={ICON_SIZE} />;
  if (obj.type === "xbox") return <XIcon size={ICON_SIZE} />;
  if (obj.type === "calculator") return <CalculatorIcon size={ICON_SIZE} />;
  if (obj.type === "gridMath") return <Grid3x3 size={ICON_SIZE} />;
  if (obj.type === "graph") {
    return showsNumberLine(obj.display, obj.functions) ? (
      <MoveHorizontal size={ICON_SIZE} />
    ) : (
      <ChartSpline size={ICON_SIZE} />
    );
  }
  switch (obj.kind) {
    case "rectangle":
      return <Square size={ICON_SIZE} />;
    case "ellipse":
      return <Circle size={ICON_SIZE} />;
    case "diamond":
      return <Diamond size={ICON_SIZE} />;
    case "arrow":
      return <MoveRight size={ICON_SIZE} />;
    case "line":
      return <Minus size={ICON_SIZE} />;
  }
}

const outlineItemId = (key: string) => `outline-item-${key}`;

/**
 * One line of the list: an object, a group of pen strokes written together (owner list item 32), or one stroke
 * listed under its expanded group. A row's `key` is the object's id, or `g:` and the id of a group's first stroke.
 */
interface Row {
  readonly key: string;
  readonly ids: readonly ObjectId[];
  readonly group?: StrokeGroup;
  /** A stroke listed under its group. */
  readonly child?: boolean;
}

/**
 * The accessible view of the board: every object as a listbox option, in
 * stacking order. Shares selection with the canvas.
 */
export function OutlinePanel({
  doc,
  selection,
  onSelect,
  onEdit,
  onRename,
  onDelete,
  onNudge,
  focusRequest,
}: OutlinePanelProps) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [hasFocus, setHasFocus] = useState(false);
  const [seenSelection, setSeenSelection] = useState(selection);
  // Stacking order, with each frame followed by what's in it (shown indented under it).
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"board" | "az">("board");
  const boardOrder = outlineOrder(doc);
  const contents = frameContentsByFrame(doc);
  // What the list shows: everything, or what matches the search; in board order (frames hold their contents),
  // or A to Z by name. Arrow keys move through what's shown.
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const matching = words.length
    ? boardOrder.filter((id) => {
        const obj = doc.objects[id]!;
        const text = `${displayName(obj)} ${typeName(obj)}`.toLowerCase();
        return words.every((w) => text.includes(w));
      })
    : boardOrder;
  const order =
    sort === "az"
      ? [...matching].sort((a, b) =>
          displayName(doc.objects[a]!).localeCompare(displayName(doc.objects[b]!), undefined, { numeric: true }),
        )
      : matching;
  const selected = new Set(selection);

  // Pen strokes written together are one line (the list only: the document is unchanged); each group can be opened.
  // While searching they stay single strokes, so a find matches what each is called.
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const groups = words.length ? [] : groupStrokes(boardOrder.map((id) => doc.objects[id]!));
  const groupOfId = new Map<ObjectId, StrokeGroup>(groups.flatMap((g) => g.ids.map((id) => [id, g] as const)));
  const groupKey = (g: StrokeGroup) => `g:${g.ids[0]}`;
  const rows: Row[] = [];
  for (const id of order) {
    const g = groupOfId.get(id);
    if (!g) rows.push({ key: id, ids: [id] });
    else if (id === g.ids[0]) {
      rows.push({ key: groupKey(g), ids: g.ids, group: g });
      if (opened.has(groupKey(g))) for (const m of g.ids) rows.push({ key: m, ids: [m], child: true });
    }
  }
  const rowOf = new Map(rows.map((r) => [r.key, r] as const));
  /** The row that shows an object: its own, or its closed group's. */
  const keyOfId = (id: ObjectId): string => {
    const g = groupOfId.get(id);
    return g && !opened.has(groupKey(g)) ? groupKey(g) : id;
  };
  const toggleGroup = (key: string, open: boolean) =>
    setOpened((prev) => {
      const next = new Set(prev);
      if (open) next.add(key);
      else next.delete(key);
      return next;
    });

  // When the selection changes elsewhere (e.g. on the canvas), Tab into the
  // outline should land on it. Adjusted during render, not in an effect.
  if (seenSelection !== selection) {
    setSeenSelection(selection);
    if (!hasFocus && selection[0]) setActiveId(keyOfId(selection[0]));
  }

  // Keep a valid roving tab stop: the active item, else the selection, else the first item.
  const tabStop =
    activeId && rowOf.has(activeId)
      ? activeId
      : (selection.map(keyOfId).find((key) => rowOf.has(key)) ?? rows[0]?.key ?? null);

  // Focusing the item makes it active through its onFocus handler.
  useEffect(() => {
    if (focusRequest && doc.objects[focusRequest.id])
      document.getElementById(outlineItemId(keyOfId(focusRequest.id)))?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only react to new requests
  }, [focusRequest]);

  const focusItem = (key: string) => {
    setActiveId(key);
    const el = document.getElementById(outlineItemId(key));
    el?.focus();
    el?.scrollIntoView({ block: "nearest" });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!tabStop) return;
    const index = rows.findIndex((r) => r.key === tabStop);
    const row = rows[index];
    if (!row) return;
    const go = (target: number, extend: boolean) => {
      const to = rows[Math.max(0, Math.min(rows.length - 1, target))];
      if (!to) return;
      focusItem(to.key);
      if (event.ctrlKey && !extend) return; // Ctrl+arrow: move focus without changing the selection
      onSelect(extend ? [...selection.filter((s) => !to.ids.includes(s)), ...to.ids] : [...to.ids]);
    };
    const targets = selection.length ? selection : row.ids;

    if (event.altKey && event.key.startsWith("Arrow")) {
      const step = event.shiftKey ? 1 : 10;
      const [dx, dy]: readonly [number, number] = (
        {
          ArrowLeft: [-step, 0],
          ArrowRight: [step, 0],
          ArrowUp: [0, -step],
          ArrowDown: [0, step],
        } as Record<string, readonly [number, number]>
      )[event.key] ?? [0, 0];
      onNudge(targets, dx, dy);
      event.preventDefault();
      return;
    }

    switch (event.key) {
      case "ArrowDown":
        go(index + 1, event.shiftKey);
        break;
      case "ArrowUp":
        go(index - 1, event.shiftKey);
        break;
      case "Home":
        go(0, event.shiftKey);
        break;
      case "End":
        go(rows.length - 1, event.shiftKey);
        break;
      case " ":
        onSelect(
          row.ids.every((id) => selected.has(id))
            ? selection.filter((id) => !row.ids.includes(id))
            : [...selection, ...row.ids.filter((id) => !selected.has(id))],
        );
        break;
      case "ArrowRight":
      case "ArrowLeft":
        // A group of strokes opens and closes like a tree item.
        if (!row.group) return;
        toggleGroup(row.key, event.key === "ArrowRight");
        break;
      case "a":
        if (!(event.ctrlKey || event.metaKey)) return;
        onSelect([...new Set(rows.flatMap((r) => r.ids))]);
        break;
      case "Escape":
        if (selection.length === 0) return;
        onSelect([]);
        break;
      case "Enter":
        onEdit(row.ids[0]!);
        break;
      case "F2":
        onRename(row.ids[0]!);
        break;
      case "Delete":
      case "Backspace": {
        // Land on the nearest object that survives, so focus is never lost.
        const doomed = new Set(targets);
        const survives = (r: Row) => !r.ids.some((id) => doomed.has(id));
        const after = rows.slice(index + 1).find(survives);
        const before = rows.slice(0, index).reverse().find(survives);
        onDelete(targets);
        const next = (after ?? before)?.key;
        if (next) {
          setActiveId(next);
          requestAnimationFrame(() => document.getElementById(outlineItemId(next))?.focus());
        } else {
          requestAnimationFrame(() => document.getElementById("outline-heading")?.focus());
        }
        break;
      }
      default:
        return;
    }
    event.preventDefault();
  };

  return (
    <section aria-labelledby="outline-heading" className="flex min-h-0 flex-1 flex-col">
      <h2 id="outline-heading" tabIndex={-1} className="sr-only">
        Outline, {boardOrder.length === 1 ? "1 object" : `${boardOrder.length} objects`}
      </h2>
      {boardOrder.length === 0 ? (
        <p className="m-0 px-5 py-4 text-muted">
          Nothing on the board yet. Use <strong className="text-fg">Add object</strong> or a drawing tool to start.
        </p>
      ) : (
        <>
          {/* The canvas's ListDrawer: find on the board, and the order to list it in. */}
          <div className="flex items-center gap-2 border-0 border-b border-solid border-line px-4 py-3">
            <label className="flex h-(--mc-size-target) min-w-0 flex-1 items-center gap-2 rounded-(--mc-radius) bg-surface ps-2.5 pe-2">
              <Search size={18} aria-hidden="true" className="shrink-0 text-muted" />
              <input
                className="min-h-(--mc-size-target) min-w-0 flex-1 bg-transparent text-fg outline-none placeholder:text-muted"
                aria-label="Find on the board"
                placeholder="Find"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <SegmentedControl
              label="Order"
              value={sort}
              onValueChange={setSort}
              options={[
                { value: "board", label: "Board order" },
                { value: "az", label: "A–Z" },
              ]}
            />
          </div>
          <p id="outline-help" className="sr-only">
            Arrow keys: move between objects; on a group of strokes, right and left arrows list or hide each stroke.
            Enter: edit. F2: rename. Delete: remove. Alt + arrow keys: move on the board.
          </p>
          <div
            id="outline"
            role="listbox"
            aria-labelledby="outline-heading"
            aria-describedby="outline-help"
            aria-multiselectable="true"
            tabIndex={-1}
            onFocus={() => setHasFocus(true)}
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget)) setHasFocus(false);
            }}
            className="relative flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-2.5 py-2"
          >
            {order.length === 0 ? <p className="m-0 px-2.5 py-2 text-muted">Nothing matches “{query}”.</p> : null}
            {rows.map((row) => {
              const { key, group } = row;
              const obj = doc.objects[row.ids[0]!]!;
              const isSelected = row.ids.every((id) => selected.has(id));
              const name = group ? groupName(group) : displayName(obj);
              const kind = group ? "Group" : typeName(obj);
              const inFrame = !group && sort === "board" && !words.length && Boolean(frameOf(doc, obj));
              const isOpen = group ? opened.has(key) : undefined;
              return (
                <div
                  key={key}
                  id={outlineItemId(key)}
                  role="option"
                  aria-selected={isSelected}
                  aria-describedby={`${outlineItemId(key)}-desc`}
                  tabIndex={key === tabStop ? 0 : -1}
                  onKeyDown={onKeyDown}
                  onFocus={() => setActiveId(key)}
                  onClick={(e) => {
                    setActiveId(key);
                    const additive = e.ctrlKey || e.metaKey || e.shiftKey;
                    onSelect(
                      additive
                        ? isSelected
                          ? selection.filter((s) => !row.ids.includes(s))
                          : [...selection.filter((s) => !row.ids.includes(s)), ...row.ids]
                        : [...row.ids],
                    );
                  }}
                  onDoubleClick={() => onEdit(row.ids[0]!)}
                  className={`flex min-h-(--mc-size-target) shrink-0 cursor-pointer items-center gap-2.5 rounded-(--mc-radius-sm) ps-2.5 pe-2 text-[0.9375rem] ${
                    isSelected
                      ? "bg-selected font-bold shadow-[inset_0_0_0_2px_var(--mc-accent)]"
                      : "hover:bg-surface-2"
                  } ${inFrame || row.child ? "ms-7" : ""}`}
                >
                  <span aria-hidden="true" className="flex shrink-0 text-muted">
                    {iconFor(obj)}
                  </span>
                  {/* The option's name comes from this visible text (WCAG 2.5.3, label in name). */}
                  {/* `relative`: the hidden comma stays inside the shortened name, not past the list's edge. */}
                  <span className="relative min-w-0 truncate">
                    {name}
                    {name !== kind ? <span className="sr-only">,</span> : null}
                  </span>
                  {name !== kind ? (
                    <span className="ms-auto shrink-0 text-(length:--mc-text-sm) font-normal text-muted">{kind}</span>
                  ) : null}
                  {group ? (
                    // The pointer's way to open the group; the keyboard's is the right and left arrows (said in the
                    // description), so this is not a second tab stop.
                    <span
                      aria-hidden="true"
                      data-testid="stroke-group-toggle"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleGroup(key, !isOpen);
                      }}
                      className="flex size-(--mc-size-target) shrink-0 items-center justify-center rounded-(--mc-radius-sm) text-muted hover:bg-surface-2"
                    >
                      {isOpen ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                    </span>
                  ) : null}
                  {/* Hidden from the name, but still read as the description via aria-describedby. */}
                  <span id={`${outlineItemId(key)}-desc`} aria-hidden="true" className="sr-only">
                    {group
                      ? `${group.ids.length} ${group.highlighter ? "highlighter" : "pen"} strokes written together, ${colorName(group.color).toLowerCase()}. ${isOpen ? "Left arrow hides each stroke." : "Right arrow lists each stroke."}`
                      : describeInDocument(doc, obj, contents.get(row.ids[0]!))}
                  </span>
                </div>
              );
            })}
          </div>
          <p
            aria-hidden="true"
            className="m-0 border-0 border-t border-solid border-line px-5 py-3 text-(length:--mc-text-sm) text-(color:--mc-hint)"
          >
            <kbd className="rounded border border-solid border-line px-1 font-sans">Arrows</kbd> move ·{" "}
            <kbd className="rounded border border-solid border-line px-1 font-sans">Enter</kbd> edit ·{" "}
            <kbd className="rounded border border-solid border-line px-1 font-sans">Del</kbd> delete
          </p>
        </>
      )}
    </section>
  );
}
