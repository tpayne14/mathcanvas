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
import { Search } from "lucide-react";
import { SegmentedControl } from "./base";
import { describeInDocument } from "../doc/describe";
import { frameContentsByFrame, frameOf, outlineOrder } from "../doc/frames";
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
  if (obj.type === "freehand") return <Pencil size={ICON_SIZE} />;
  if (obj.type === "equation") return <Radical size={ICON_SIZE} />;
  if (obj.type === "image") return <ImageIcon size={ICON_SIZE} />;
  if (obj.type === "frame") return <FrameIcon size={ICON_SIZE} />;
  if (obj.type === "geometry") return <Triangle size={ICON_SIZE} />;
  if (obj.type === "table") return <TableIcon size={ICON_SIZE} />;
  if (obj.type === "tiles") return <Grid2x2 size={ICON_SIZE} />;
  if (obj.type === "xbox") return <XIcon size={ICON_SIZE} />;
  if (obj.type === "calculator") return <CalculatorIcon size={ICON_SIZE} />;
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

const outlineItemId = (id: ObjectId) => `outline-item-${id}`;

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
  const [activeId, setActiveId] = useState<ObjectId | null>(null);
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

  // When the selection changes elsewhere (e.g. on the canvas), Tab into the
  // outline should land on it. Adjusted during render, not in an effect.
  if (seenSelection !== selection) {
    setSeenSelection(selection);
    if (!hasFocus && selection[0]) setActiveId(selection[0]);
  }

  // Keep a valid roving tab stop: the active item, else the selection, else the first item.
  const tabStop =
    activeId && doc.objects[activeId] ? activeId : (selection.find((id) => doc.objects[id]) ?? order[0] ?? null);

  // Focusing the item makes it active through its onFocus handler.
  useEffect(() => {
    if (focusRequest && doc.objects[focusRequest.id]) document.getElementById(outlineItemId(focusRequest.id))?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only react to new requests
  }, [focusRequest]);

  const focusItem = (id: ObjectId) => {
    setActiveId(id);
    const el = document.getElementById(outlineItemId(id));
    el?.focus();
    el?.scrollIntoView({ block: "nearest" });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!tabStop) return;
    const index = order.indexOf(tabStop);
    const go = (target: number, extend: boolean) => {
      const id = order[Math.max(0, Math.min(order.length - 1, target))];
      if (!id) return;
      focusItem(id);
      if (event.ctrlKey && !extend) return; // Ctrl+arrow: move focus without changing the selection
      onSelect(extend ? [...selection.filter((s) => s !== id), id] : [id]);
    };
    const targets = selection.length ? selection : [tabStop];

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
        go(order.length - 1, event.shiftKey);
        break;
      case " ":
        onSelect(selected.has(tabStop) ? selection.filter((id) => id !== tabStop) : [...selection, tabStop]);
        break;
      case "a":
        if (!(event.ctrlKey || event.metaKey)) return;
        onSelect(order);
        break;
      case "Escape":
        if (selection.length === 0) return;
        onSelect([]);
        break;
      case "Enter":
        onEdit(tabStop);
        break;
      case "F2":
        onRename(tabStop);
        break;
      case "Delete":
      case "Backspace": {
        // Land on the nearest object that survives, so focus is never lost.
        const doomed = new Set(targets);
        const after = order.slice(index + 1).find((id) => !doomed.has(id));
        const before = order
          .slice(0, index)
          .reverse()
          .find((id) => !doomed.has(id));
        onDelete(targets);
        const next = after ?? before;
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
            Arrow keys: move between objects. Enter: edit. F2: rename. Delete: remove. Alt + arrow keys: move on the
            board.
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
            {order.map((id) => {
              const obj = doc.objects[id]!;
              const isSelected = selected.has(id);
              const name = displayName(obj);
              const kind = typeName(obj);
              const inFrame = sort === "board" && !words.length && Boolean(frameOf(doc, obj));
              return (
                <div
                  key={id}
                  id={outlineItemId(id)}
                  role="option"
                  aria-selected={isSelected}
                  aria-describedby={`${outlineItemId(id)}-desc`}
                  tabIndex={id === tabStop ? 0 : -1}
                  onKeyDown={onKeyDown}
                  onFocus={() => setActiveId(id)}
                  onClick={(e) => {
                    setActiveId(id);
                    const additive = e.ctrlKey || e.metaKey || e.shiftKey;
                    onSelect(additive ? (isSelected ? selection.filter((s) => s !== id) : [...selection, id]) : [id]);
                  }}
                  onDoubleClick={() => onEdit(id)}
                  className={`flex min-h-(--mc-size-target) shrink-0 cursor-pointer items-center gap-2.5 rounded-(--mc-radius-sm) ps-2.5 pe-2 text-[0.9375rem] ${
                    isSelected
                      ? "bg-selected font-bold shadow-[inset_0_0_0_2px_var(--mc-accent)]"
                      : "hover:bg-surface-2"
                  } ${inFrame ? "ms-7" : ""}`}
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
                  {/* Hidden from the name, but still read as the description via aria-describedby. */}
                  <span id={`${outlineItemId(id)}-desc`} aria-hidden="true" className="sr-only">
                    {describeInDocument(doc, obj, contents.get(id))}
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
