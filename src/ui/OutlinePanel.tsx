import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import {
  ArrowDownUp,
  ChevronDown,
  ChevronRight,
  Link as LinkGlyph,
  Lock,
  LocateFixed,
  MoreHorizontal,
  Search,
} from "lucide-react";
import { Button, Menu, type MenuItem } from "./base";
import { iconFor } from "./objectIcon";
import { useObjectMenu } from "./shell/objectMenu";
import { ObjectMenuButton } from "./shell/ObjectMenu";
import { effectiveLinks } from "../doc/connections";
import { describeInDocument } from "../doc/describe";
import { useQuestionWords } from "../doc/questionSlot";
import { frameContentsByFrame, frameOf, outlineOrder } from "../doc/frames";
import { groupName, groupStrokes, type StrokeGroup } from "../canvas/svg/strokeGroups";
import { colorName } from "../doc/palette";
import { displayName, typeName } from "../doc/naming";
import type { ObjectId, WorkspaceDocument } from "../doc/types";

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
  /** The selected row's "Show on board": brings the selection into view. */
  onShowOnBoard?(ids: readonly ObjectId[]): void;
  /** The selected row's More menu when the context bar isn't showing one (it is the context bar's ··· when it is). */
  moreFallback?(ids: readonly ObjectId[]): readonly MenuItem[];
}

/** Room at the end of the selected row for the two buttons laid over it: two targets, the gap and the row's edge. */
const ACTIONS_ROOM = "pe-[calc(2*var(--mc-size-target)+var(--mc-size-gap)+0.75rem)]";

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
  onShowOnBoard,
  moreFallback,
}: OutlinePanelProps) {
  // A question box's words come from outside the board: the list follows them.
  useQuestionWords();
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
  // Which objects have a connection (a link between two of them), for the link icon on a row.
  const connected = new Set(effectiveLinks(doc).flatMap((l) => [l.from.object, l.to.object]));
  const listRef = useRef<HTMLDivElement>(null);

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
          {/* Find on the board, full width, and the order to list it in (a menu). */}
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
            <Menu
              iconOnly
              icon={<ArrowDownUp size={20} />}
              aria-label="Sort"
              tooltip={sort === "az" ? "Sort: A to Z" : "Sort: board order"}
              align="end"
              items={[
                {
                  label: "Board order",
                  check: { on: sort === "board", kind: "radio" as const },
                  onSelect: () => setSort("board"),
                },
                {
                  label: "A to Z",
                  check: { on: sort === "az", kind: "radio" as const },
                  onSelect: () => setSort("az"),
                },
              ]}
            />
          </div>
          <p id="outline-help" className="sr-only">
            Arrow keys: move between objects; on a group of strokes, right and left arrows list or hide each stroke.
            Enter: edit. F2: rename. Delete: remove. Alt + arrow keys: move on the board.
          </p>
          <div className="relative flex min-h-0 flex-1 flex-col">
            <div
              ref={listRef}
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
                const locked = row.ids.some((id) => doc.objects[id]?.locked);
                const linked = !group && (Boolean(obj.link) || connected.has(obj.id));
                // The selected row makes room at its end for Show on board and More (RowActions, laid over it).
                const withActions = selection.length > 0 && key === keyOfId(selection[0]!);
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
                    } ${inFrame || row.child ? "ms-7" : ""} ${withActions ? ACTIONS_ROOM : ""}`}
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
                    {locked ? (
                      <span role="img" aria-label="Locked" className="flex shrink-0 text-muted">
                        <Lock size={16} />
                      </span>
                    ) : null}
                    {linked ? (
                      <span
                        role="img"
                        aria-label={obj.link ? "Has a link" : "Connected"}
                        className="flex shrink-0 text-muted"
                      >
                        <LinkGlyph size={16} />
                      </span>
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
            {selection.length && rowOf.has(keyOfId(selection[0]!)) ? (
              <RowActions
                listRef={listRef}
                rowId={outlineItemId(keyOfId(selection[0]!))}
                ids={selection}
                name={displayName(doc.objects[selection[0]!]!)}
                onShowOnBoard={onShowOnBoard}
                moreFallback={moreFallback}
              />
            ) : null}
          </div>
        </>
      )}
    </section>
  );
}

/**
 * The selected row's two quiet buttons, Show on board and More (Track Q, Q5), laid over the end of the row. They
 * are not inside the row: an option's children are presentational, and a button in one can't be reached by a screen
 * reader. They follow straight after the list in the page, so Tab from a row reaches them, and the list's own
 * scrolling moves them with it.
 */
function RowActions({
  listRef,
  rowId,
  ids,
  name,
  onShowOnBoard,
  moreFallback,
}: {
  listRef: RefObject<HTMLDivElement | null>;
  rowId: string;
  ids: readonly ObjectId[];
  name: string;
  onShowOnBoard?: (ids: readonly ObjectId[]) => void;
  moreFallback?: (ids: readonly ObjectId[]) => readonly MenuItem[];
}) {
  const [box, setBox] = useState<{ top: number; height: number } | null>(null);
  const published = useObjectMenu(ids);
  const measure = () => {
    const list = listRef.current;
    const row = document.getElementById(rowId);
    if (!list || !row) return setBox(null);
    const next = { top: row.offsetTop - list.scrollTop, height: row.offsetHeight };
    setBox((prev) => (prev && prev.top === next.top && prev.height === next.height ? prev : next));
  };
  useLayoutEffect(measure);
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    list.addEventListener("scroll", measure);
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    observer?.observe(list);
    return () => {
      list.removeEventListener("scroll", measure);
      observer?.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- measure reads only refs and the row's id
  }, [rowId]);
  if (!box) return null;
  const items = moreFallback?.(ids) ?? [];
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" data-testid="outline-row-actions">
      <div
        className="absolute end-3 flex items-center gap-(--mc-size-gap)"
        style={{ top: box.top, height: box.height }}
      >
        {onShowOnBoard ? (
          <Button
            variant="quiet"
            iconOnly
            icon={<LocateFixed size={20} />}
            aria-label={`Show ${name} on the board`}
            tooltip="Show on board"
            className="pointer-events-auto"
            onClick={() => onShowOnBoard(ids)}
          />
        ) : null}
        {published ? (
          <ObjectMenuButton
            variant="quiet"
            iconOnly
            icon={<MoreHorizontal size={20} />}
            aria-label={`More actions for ${name}`}
            tooltip="More"
            className="pointer-events-auto"
            model={published}
          />
        ) : (
          <Menu
            variant="quiet"
            iconOnly
            icon={<MoreHorizontal size={20} />}
            aria-label={`More actions for ${name}`}
            tooltip="More"
            align="end"
            className="pointer-events-auto"
            items={items}
            disabled={items.length === 0}
          />
        )}
      </div>
    </div>
  );
}
