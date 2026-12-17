import {
  BetweenHorizontalEnd,
  BetweenVerticalEnd,
  Check,
  Columns3,
  Eraser,
  GripHorizontal,
  GripVertical,
  MoreHorizontal,
  Rows3,
  Trash2,
  Volume2,
} from "lucide-react";
import { createPortal } from "react-dom";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { textForObjects, useReadAloud } from "../../audio/useReadAloud";
import {
  cellName,
  isAcross,
  shownCells,
  storedCells,
  storedSpot,
  withCell,
  withColumnAdded,
  withColumnCleared,
  withColumnRemoved,
  withRowAdded,
  withRowCleared,
  withRowRemoved,
  withTableCleared,
  type Cells,
} from "../../doc/table";
import { TABLE_MAX_COLUMNS, TABLE_MAX_ROWS, type Table } from "../../doc/types";
import { BUTTON_BASE, HOVER, ISLAND, TARGET } from "../../ui/base/styles";
import { Button } from "../../ui/base/Button";
import { Tooltip } from "../../ui/base/Tooltip";
import { useMediaQuery } from "../../settings/settings";
import { rotationCenter } from "./drawing";
import { NOT_PLOTTED, SKIPPED_ROW_COLOR } from "./objects";
import { readTableRows, skippedNote } from "../../doc/tablePoints";

/**
 * Editing a table of values in place on the board (the owner's request, 30 November 2026; redesigned 8
 * December 2026 as on the Design canvas's Table-Edit): a field over each cell, in the board's HTML layer so
 * it moves and zooms with the board. A compact bar sits under the table (insert and delete at the current
 * cell, read aloud, more, Done), and a grip beside the current row and above the current column opens a menu
 * for it. The first row is always the headings, so it can't be deleted.
 *
 * Keys: Tab goes along the cells (then the grips and the bar); Enter goes down a column, adding a row at the
 * bottom; the arrow keys move between cells when the caret is at the text's edge; Ctrl or ⌘ + Enter inserts a
 * row below, Ctrl or ⌘ + Shift + Backspace deletes the current row; Escape or clicking away finishes. Every
 * change goes into the board straight away, so Ctrl + Z undoes it: a run of typing in a cell is one step, each
 * insert or delete another. The details panel edits the same cells. Its key hint is shown at the top of the
 * screen (src/ui/hints.ts), not here.
 */

type Spot = { row: number; column: number };
type Open = { kind: "row" | "column"; at: number } | { kind: "more" };

export function TableEditor({
  table,
  onChange: onStoredChange,
  onFinish,
  onDetails,
  yFilled = false,
}: {
  table: Table;
  /** The (stored) cells changed; `coalesce` joins a run of typing in one cell into one undo step. */
  onChange(cells: Cells, coalesce?: string): void;
  onFinish(): void;
  /** More → Details: leave the editor and go to the table's details. */
  onDetails?(): void;
  /** The y column is worked out from the linked graph's function: it shows its values and can't be typed in. */
  yFilled?: boolean;
}) {
  // The editor works on the cells as shown (turned round for a table with its variables across); what it
  // reports back is turned round again to the stored cells.
  const across = isAcross(table);
  const cells = shownCells(table);
  const onChange: (cells: Cells, coalesce?: string) => void = (next, coalesce) =>
    onStoredChange(storedCells(table, next), coalesce);
  /** Whether this shown cell is a heading: the first row, or for "across" the first column. */
  const isHeading = (r: number, c: number) => (across ? c === 0 : r === 0);
  /** Whether this shown cell is in the y variable (the second), which a linked graph can fill. */
  const isYCell = (r: number, c: number) => (across ? c > 0 && r === 1 : r > 0 && c === 1);
  const rows = cells.length;
  const columns = cells[0]?.length ?? 1;
  const box = useRef<HTMLDivElement>(null);
  const done = useRef(false);
  const finish = () => {
    if (done.current) return;
    done.current = true;
    onFinish();
  };
  const reader = useReadAloud();
  // The cell the caret is in (the bar and the grips work on it), and the menu that's open.
  const [current, setCurrent] = useState<Spot>(
    across ? { row: 0, column: columns > 1 ? 1 : 0 } : { row: rows > 1 ? 1 : 0, column: 0 },
  );
  const [open, setOpen] = useState<Open | null>(null);
  const phone = useMediaQuery("(width < 48rem)");
  const phoneBar = useRef<HTMLDivElement>(null);
  // On a phone the bar is not part of the zoomed board (it would zoom with it and run off the screen): it is
  // fixed to the screen under the table, centered, and scrolls sideways when it is wider than the screen.
  useLayoutEffect(() => {
    if (!phone) return;
    let frame = 0;
    const place = () => {
      const el = phoneBar.current;
      const table = box.current?.querySelector(".mc-table-editor-cells")?.getBoundingClientRect();
      if (el && table) {
        const vv = window.visualViewport;
        const width = vv?.width ?? window.innerWidth;
        const height = vv?.height ?? window.innerHeight;
        const edge = 8;
        const own = Math.min(el.firstElementChild?.scrollWidth ?? el.scrollWidth, width - 2 * edge);
        el.style.width = `${own}px`;
        el.style.left = `${(vv?.offsetLeft ?? 0) + (width - own) / 2}px`;
        const top = Math.min(table.bottom + edge, height - el.offsetHeight - edge);
        const at = (vv?.offsetTop ?? 0) + Math.max(edge, top);
        el.style.top = `${at}px`;
        // The More menu opens above the bar (fixed to the screen, so the bar's sideways scroll can't clip it).
        el.style.setProperty("--mc-table-bar-top", `${at}px`);
        el.style.visibility = "visible";
      }
      frame = requestAnimationFrame(place);
    };
    place();
    return () => cancelAnimationFrame(frame);
  }, [phone]);
  const cur: Spot = { row: Math.min(current.row, rows - 1), column: Math.min(current.column, columns - 1) };

  // Where the focus goes next, once the cells it's in are drawn (a new row's, say): once, then forgotten.
  const pendingFocus = useRef<Spot | null>(null);
  const [, redraw] = useState(0);
  const focusCell = (row: number, column: number) => {
    pendingFocus.current = { row, column };
    setCurrent({ row, column });
    redraw((n) => n + 1);
  };
  useEffect(() => {
    const to = pendingFocus.current;
    if (!to) return;
    pendingFocus.current = null;
    box.current
      ?.querySelector<HTMLInputElement>(`input[data-row="${to.row}"][data-column="${to.column}"]`)
      ?.focus({ preventScroll: true });
  });
  // Opened, the first row under the headings. A frame later: the press that opened it may still move the
  // focus to the board.
  useEffect(() => {
    const frame = requestAnimationFrame(() =>
      across ? focusCell(0, columns > 1 ? 1 : 0) : focusCell(rows > 1 ? 1 : 0, 0),
    );
    return () => cancelAnimationFrame(frame);
    // Only where it starts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Focus leaving the editor (clicking away, Tab past Done) finishes it.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const out = (e: FocusEvent) => {
      // The bar on a phone is outside the editor's box (it is fixed to the screen), but is part of the editor.
      const into = e.relatedTarget as Node | null;
      if (el.contains(into) || phoneBar.current?.contains(into)) return;
      const from = e.target;
      // Going nowhere can mean the focused cell was taken away with its row or column, which isn't
      // clicking away. That shows once the change is drawn: then the editor stays, the focus on a cell
      // that's left.
      if (!e.relatedTarget && from instanceof HTMLElement) {
        setTimeout(() => {
          if (!el.isConnected || el.contains(document.activeElement)) return;
          if (!from.isConnected || from.matches(":disabled")) {
            el.querySelector<HTMLInputElement>("input")?.focus({ preventScroll: true });
          } else finish();
        });
        return;
      }
      finish();
    };
    el.addEventListener("focusout", out);
    return () => el.removeEventListener("focusout", out);
    // finish reads refs only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** A shown cell's name for screen readers, from where it is in the stored cells. */
  const named = (r: number, col: number) => {
    const at = storedSpot(table, r, col);
    return cellName(table.cells, at.row, at.column, across);
  };
  const size = table.size;
  const skipped = readTableRows(table.cells).skipped;
  const w = size.width / columns;
  const h = size.height / rows;
  const c = rotationCenter(table);

  // The actions. Each is one undo step (one `onChange`) and puts the caret where typing carries on.
  const canAddRow = rows < TABLE_MAX_ROWS;
  const canAddColumn = columns < TABLE_MAX_COLUMNS;
  const addRow = (at: number, column = cur.column) => {
    if (!canAddRow) return;
    onChange(withRowAdded(cells, at));
    focusCell(at, column);
  };
  const addColumn = (at: number, row = cur.row) => {
    if (!canAddColumn) return;
    onChange(withColumnAdded(cells, at));
    focusCell(row, at);
  };
  /** Why a row can't be deleted, or null. The headings stay. */
  const rowDeleteReason = (at: number) =>
    !across && at === 0 ? "The first row is the headings" : rows <= 1 ? "A table needs at least one row" : null;
  const columnDeleteReason = (at: number) =>
    across && at === 0 ? "The first column is the headings" : columns <= 1 ? "A table needs at least one column" : null;
  const deleteRow = (at: number) => {
    if (rowDeleteReason(at)) return;
    onChange(withRowRemoved(cells, at));
    focusCell(Math.min(at, rows - 2), Math.min(cur.column, columns - 1));
  };
  const deleteColumn = (at: number) => {
    if (columnDeleteReason(at)) return;
    onChange(withColumnRemoved(cells, at));
    focusCell(Math.min(cur.row, rows - 1), Math.min(at, columns - 2));
  };
  const clear = (next: Cells) => {
    onChange(next);
    focusCell(cur.row, cur.column);
  };
  const rowLimit = `A table can have at most ${TABLE_MAX_ROWS} rows`;
  const columnLimit = `A table can have at most ${TABLE_MAX_COLUMNS} columns`;

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>, row: number, column: number) => {
    const mod = e.ctrlKey || e.metaKey;
    const input = e.currentTarget;
    const go = (r: number, col: number) => {
      e.preventDefault();
      focusCell(r, col);
    };
    if (e.key === "Escape") {
      e.preventDefault();
      finish();
    } else if (e.key === "Enter" && mod) {
      // A value after this one, the caret in it: a row below, or for variables across a column to the right.
      e.preventDefault();
      if (across) addColumn(column + 1, row);
      else addRow(row + 1, column);
    } else if (e.key === "Enter") {
      // Along the variable's values, as in a spreadsheet (down, or across for a table across); past the end,
      // a new value.
      e.preventDefault();
      if (across) {
        if (column + 1 >= columns) {
          if (!canAddColumn) return;
          onChange(withColumnAdded(cells, columns));
        }
        focusCell(row, column + 1);
      } else {
        if (row + 1 >= rows) {
          if (!canAddRow) return;
          onChange(withRowAdded(cells, cells.length));
        }
        focusCell(row + 1, column);
      }
    } else if (e.key === "Backspace" && mod && e.shiftKey) {
      e.preventDefault();
      if (across) deleteColumn(column);
      else deleteRow(row);
    } else if (!mod && !e.altKey && !e.shiftKey) {
      // Arrow keys carry on to the next cell once the caret is at the text's edge.
      const atStart = input.selectionStart === 0 && input.selectionEnd === 0;
      const atEnd = input.selectionStart === input.value.length && input.selectionEnd === input.value.length;
      if (e.key === "ArrowDown" && row + 1 < rows) go(row + 1, column);
      else if (e.key === "ArrowUp" && row > 0) go(row - 1, column);
      else if (e.key === "ArrowRight" && atEnd && column + 1 < columns) go(row, column + 1);
      else if (e.key === "ArrowLeft" && atStart && column > 0) go(row, column - 1);
    }
  };

  // A press on the grips and the bar must not take the focus from the cell.
  const keepFocus = (e: MouseEvent) => e.preventDefault();
  const columnGripName = across && cur.column === 0 ? "Headings column options" : `Column ${cur.column + 1} options`;
  const rowGripName =
    !across && cur.row === 0 ? "Headings row options" : `Row ${across ? cur.row + 1 : cur.row} options`;
  const rowMenuAt = open?.kind === "row" ? open.at : null;
  const columnMenuAt = open?.kind === "column" ? open.at : null;
  const closeMenu = (back: boolean) => {
    setOpen(null);
    if (back) focusCell(cur.row, cur.column);
  };

  const barEl = (
    // A press on a bar button must not take the focus from the cell.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <div
      className={`mc-table-editor-bar ${ISLAND} ${phone ? "max-w-full touch-pan-x overflow-x-auto overscroll-x-contain [&>*]:shrink-0" : ""}`}
      role="group"
      aria-label="Table actions"
      onMouseDown={keepFocus}
    >
      <BarButton
        label="Insert row below"
        icon={<BetweenHorizontalEnd size={20} />}
        shortcut="Ctrl + Enter"
        disabled={!canAddRow}
        reason={rowLimit}
        onClick={() => addRow(cur.row + 1)}
      />
      <BarButton
        label="Insert column right"
        icon={<BetweenVerticalEnd size={20} />}
        disabled={!canAddColumn}
        reason={columnLimit}
        onClick={() => addColumn(cur.column + 1)}
      />
      <Divider />
      <BarButton
        label="Delete row"
        icon={<Rows3 size={20} />}
        shortcut="Ctrl + Shift + Backspace"
        danger
        disabled={Boolean(rowDeleteReason(cur.row))}
        reason={rowDeleteReason(cur.row) ?? undefined}
        onClick={() => deleteRow(cur.row)}
      />
      <BarButton
        label="Delete column"
        icon={<Columns3 size={20} />}
        danger
        disabled={Boolean(columnDeleteReason(cur.column))}
        reason={columnDeleteReason(cur.column) ?? undefined}
        onClick={() => deleteColumn(cur.column)}
      />
      <Divider />
      {reader.supported ? (
        <BarButton
          label="Read aloud"
          icon={<Volume2 size={20} />}
          onClick={() => reader.read(textForObjects([table]))}
        />
      ) : null}
      <div className="relative">
        <BarButton
          label="More"
          icon={<MoreHorizontal size={20} />}
          popup
          expanded={open?.kind === "more"}
          onClick={() => setOpen(open?.kind === "more" ? null : { kind: "more" })}
        />
        {open?.kind === "more" ? (
          <EditorMenu
            label="More"
            style={
              phone
                ? { position: "fixed", right: 8, bottom: "calc(100dvh - var(--mc-table-bar-top, 0px) + 4px)" }
                : { right: 0, bottom: "calc(100% + 4px)" }
            }
            onClose={closeMenu}
            items={[
              {
                label: "Clear table",
                icon: <Eraser size={18} />,
                onSelect: () => clear(withTableCleared(cells)),
              },
              ...(onDetails ? [{ label: "Details", icon: null, onSelect: () => (finish(), onDetails()) }] : []),
            ]}
          />
        ) : null}
      </div>
      <Divider />
      <Button variant="primary" size="key" icon={<Check size={20} />} onClick={finish}>
        Done
      </Button>
    </div>
  );
  const phoneBarEl = (
    <div
      ref={phoneBar}
      data-floating-bar=""
      className="fixed z-(--mc-z-bar) flex justify-center"
      style={{ visibility: "hidden", left: 0, top: 0 }}
    >
      {barEl}
    </div>
  );
  return (
    // The keys and presses here are the editor's own: the group only names what the fields are part of.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <div
      ref={box}
      className="mc-table-editor"
      role="group"
      aria-label="Editing the table. Tab goes along the cells, Enter to the next value, Ctrl + Enter adds one; Escape finishes."
      data-editing-id={table.id}
      onKeyDown={(e) => {
        // Escape on a grip or a bar button finishes too (a menu takes its own Escape first).
        if (e.key === "Escape" && !(e.target instanceof HTMLInputElement)) {
          e.preventDefault();
          finish();
        }
      }}
      style={{
        left: table.position.x,
        top: table.position.y,
        width: size.width,
        ...(table.rotation ? { transform: `rotate(${table.rotation}deg)`, transformOrigin: `${c.x}px ${c.y}px` } : {}),
      }}
    >
      <div
        className="mc-table-editor-cells"
        style={{ gridTemplateColumns: `repeat(${columns}, ${w}px)`, gridAutoRows: `${h}px` }}
      >
        {cells.map((row, r) =>
          row.map((value, col) => (
            <input
              key={`${r},${col}`}
              data-row={r}
              data-column={col}
              data-heading={isHeading(r, col) ? "" : undefined}
              data-band={r === cur.row || col === cur.column ? "" : undefined}
              aria-label={yFilled && isYCell(r, col) ? `${named(r, col)}, from the graph` : named(r, col)}
              readOnly={yFilled && isYCell(r, col)}
              value={value}
              spellCheck={false}
              style={{ fontSize: table.fontSize }}
              onFocus={() => setCurrent({ row: r, column: col })}
              onChange={(e) => onChange(withCell(cells, r, col, e.target.value), `table-cell:${table.id}:${r},${col}`)}
              onKeyDown={(e) => onKeyDown(e, r, col)}
            />
          )),
        )}
      </div>

      {table.graphLink !== undefined && skipped.length ? (
        <div role="status" className="sr-only">
          {skippedNote(skipped, across)}
        </div>
      ) : null}
      {yFilled ? (
        <div
          data-testid="table-y-filled"
          className="pointer-events-none absolute flex items-center whitespace-nowrap"
          style={
            across
              ? { left: 0, top: size.height + 4, height: h, fontSize: 16, color: "var(--mc-muted)" }
              : { left: size.width + 10, top: 0, height: h, fontSize: 16, color: "var(--mc-muted)" }
          }
        >
          y comes from the graph
        </div>
      ) : null}
      {/* Rows a table linked to a graph doesn't plot: the warning icon alone, named and explained by its tooltip. */}
      {table.graphLink !== undefined
        ? skipped.map((row) => (
            <div
              key={`skipped-${row}`}
              className="absolute flex items-center whitespace-nowrap"
              style={
                across
                  ? { left: row * w, top: size.height + 4, width: w, justifyContent: "center", height: h }
                  : { left: size.width + 10, top: row * h, height: h }
              }
            >
              <Tooltip label={NOT_PLOTTED} placement="top">
                <span
                  data-testid="table-skipped-row"
                  role="img"
                  aria-label={NOT_PLOTTED}
                  style={{ fontSize: 20, color: SKIPPED_ROW_COLOR }}
                >
                  ⚠
                </span>
              </Tooltip>
            </div>
          ))
        : null}

      {/* The grips: above the current column and beside the current row. Their menus are the same actions. */}
      <div className="mc-table-grip mc-table-grip-column" style={{ left: cur.column * w, width: w }}>
        <Tooltip label={columnGripName} placement="top">
          <button
            type="button"
            className="mc-table-grip-button"
            aria-label={columnGripName}
            aria-haspopup="menu"
            aria-expanded={columnMenuAt !== null}
            onMouseDown={keepFocus}
            onClick={() => setOpen(columnMenuAt !== null ? null : { kind: "column", at: cur.column })}
          >
            <GripHorizontal size={16} aria-hidden="true" />
          </button>
        </Tooltip>
        {columnMenuAt !== null ? (
          <EditorMenu
            label={across && columnMenuAt === 0 ? "Headings column" : `Column ${columnMenuAt + 1}`}
            style={{ left: 0, top: "var(--mc-size-target)" }}
            onClose={closeMenu}
            items={[
              // Nothing goes left of the headings column of a table with its variables across.
              ...(across && columnMenuAt === 0
                ? []
                : [
                    {
                      label: "Insert column left",
                      icon: <BetweenVerticalEnd size={18} className="-scale-x-100" />,
                      disabled: !canAddColumn,
                      reason: columnLimit,
                      onSelect: () => addColumn(columnMenuAt),
                    },
                  ]),
              {
                label: "Insert column right",
                icon: <BetweenVerticalEnd size={18} />,
                disabled: !canAddColumn,
                reason: columnLimit,
                onSelect: () => addColumn(columnMenuAt + 1),
              },
              {
                label: "Clear column",
                icon: <Eraser size={18} />,
                onSelect: () => clear(withColumnCleared(cells, columnMenuAt)),
              },
              {
                label: "Delete column",
                icon: <Trash2 size={18} />,
                danger: true,
                dividerBefore: true,
                disabled: Boolean(columnDeleteReason(columnMenuAt)),
                reason: columnDeleteReason(columnMenuAt) ?? undefined,
                onSelect: () => deleteColumn(columnMenuAt),
              },
            ]}
          />
        ) : null}
      </div>
      <div className="mc-table-grip mc-table-grip-row" style={{ top: cur.row * h, height: h }}>
        <Tooltip label={rowGripName} placement="top">
          <button
            type="button"
            className="mc-table-grip-button"
            aria-label={rowGripName}
            aria-haspopup="menu"
            aria-expanded={rowMenuAt !== null}
            onMouseDown={keepFocus}
            onClick={() => setOpen(rowMenuAt !== null ? null : { kind: "row", at: cur.row })}
          >
            <GripVertical size={16} aria-hidden="true" />
          </button>
        </Tooltip>
        {rowMenuAt !== null ? (
          <EditorMenu
            label={!across && rowMenuAt === 0 ? "Headings row" : `Row ${across ? rowMenuAt + 1 : rowMenuAt}`}
            style={{ left: "var(--mc-size-target)", top: 0 }}
            onClose={closeMenu}
            items={[
              // Nothing goes above the headings.
              ...(across || rowMenuAt > 0
                ? [
                    {
                      label: "Insert row above",
                      icon: <BetweenHorizontalEnd size={18} className="-scale-y-100" />,
                      disabled: !canAddRow,
                      reason: rowLimit,
                      onSelect: () => addRow(rowMenuAt),
                    },
                  ]
                : []),
              {
                label: "Insert row below",
                icon: <BetweenHorizontalEnd size={18} />,
                disabled: !canAddRow,
                reason: rowLimit,
                onSelect: () => addRow(rowMenuAt + 1),
              },
              {
                label: "Clear row",
                icon: <Eraser size={18} />,
                onSelect: () => clear(withRowCleared(cells, rowMenuAt)),
              },
              ...(across || rowMenuAt > 0
                ? [
                    {
                      label: "Delete row",
                      icon: <Trash2 size={18} />,
                      danger: true,
                      dividerBefore: true,
                      disabled: Boolean(rowDeleteReason(rowMenuAt)),
                      reason: rowDeleteReason(rowMenuAt) ?? undefined,
                      onSelect: () => deleteRow(rowMenuAt),
                    },
                  ]
                : []),
            ]}
          />
        ) : null}
      </div>

      {phone ? createPortal(phoneBarEl, document.body) : barEl}
    </div>
  );
}

const Divider = () => <span aria-hidden="true" className="mx-0.5 w-px self-stretch bg-line" />;

/** A compact icon button in the bar: its name in a tooltip (and under the icon with Accessible sizes). */
function BarButton({
  label,
  icon,
  onClick,
  shortcut,
  disabled,
  reason,
  danger,
  popup,
  expanded,
}: {
  label: string;
  icon: ReactNode;
  onClick(): void;
  shortcut?: string;
  disabled?: boolean;
  /** Why it's unavailable, said in its tooltip. */
  reason?: string;
  danger?: boolean;
  popup?: boolean;
  expanded?: boolean;
}) {
  return (
    <Tooltip
      label={disabled && reason ? `${label}: ${reason}` : label}
      shortcut={disabled ? undefined : shortcut}
      placement="bottom"
    >
      <button
        type="button"
        className={`${BUTTON_BASE} ${TARGET} flex-col gap-1 px-1 py-2 text-center text-(length:--mc-text-sm) border-transparent bg-transparent ${HOVER} ${danger ? "text-danger" : "text-fg"} aria-expanded:border-accent aria-expanded:bg-selected`}
        aria-disabled={disabled || undefined}
        aria-haspopup={popup ? "menu" : undefined}
        aria-expanded={popup ? Boolean(expanded) : undefined}
        onClick={() => {
          if (!disabled) onClick();
        }}
      >
        <span aria-hidden="true" className="flex size-5 items-center justify-center">
          {icon}
        </span>
        <span className="sr-only names:not-sr-only">{label}</span>
      </button>
    </Tooltip>
  );
}

interface EditorMenuItem {
  label: string;
  icon: ReactNode;
  onSelect(): void;
  disabled?: boolean;
  /** Why it's unavailable. */
  reason?: string;
  danger?: boolean;
  dividerBefore?: boolean;
}

/**
 * A menu of actions inside the editor (the base Menu floats on the screen, which a board that zooms and
 * rotates its HTML layer would move). Arrow keys, Home and End move, Enter or Space chooses, Escape closes and
 * the caret goes back to its cell; a press elsewhere closes it.
 */
function EditorMenu({
  label,
  items,
  style,
  onClose,
}: {
  label: string;
  items: readonly EditorMenuItem[];
  style: CSSProperties;
  onClose(back: boolean): void;
}) {
  const menu: RefObject<HTMLDivElement | null> = useRef(null);
  const buttons = () => [...(menu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])];
  const enabled = () => buttons().filter((b) => b.getAttribute("aria-disabled") !== "true");
  useEffect(() => {
    enabled()[0]?.focus({ preventScroll: true });
    const away = (e: PointerEvent) => {
      if (!menu.current?.contains(e.target as Node) && !(e.target as Element).closest(".mc-table-grip-button")) {
        onClose(false);
      }
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
    // Opened once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const move = (e: KeyboardEvent) => {
    const list = enabled();
    const at = list.indexOf(document.activeElement as HTMLButtonElement);
    let to: HTMLButtonElement | undefined;
    if (e.key === "ArrowDown") to = list[(at + 1) % list.length];
    else if (e.key === "ArrowUp") to = list[(at - 1 + list.length) % list.length];
    else if (e.key === "Home") to = list[0];
    else if (e.key === "End") to = list[list.length - 1];
    else if (e.key === "Escape" || e.key === "Tab") {
      e.preventDefault();
      e.stopPropagation();
      onClose(true);
      return;
    } else return;
    e.preventDefault();
    e.stopPropagation();
    to?.focus({ preventScroll: true });
  };
  return (
    <div
      ref={menu}
      role="menu"
      tabIndex={-1}
      aria-label={label}
      onKeyDown={move}
      onMouseDown={(e) => e.preventDefault()}
      style={style}
      className="absolute z-10 flex w-max min-w-48 flex-col gap-(--mc-size-gap) rounded-(--mc-radius) border-(length:--mc-border-width) border-solid border-border bg-bg p-1 shadow-(--mc-shadow)"
    >
      {items.map((item) => (
        <div key={item.label} className="contents">
          {item.dividerBefore ? <div role="separator" className="mx-1 h-px bg-line" /> : null}
          <Tooltip label={item.disabled ? item.reason : undefined}>
            <button
              type="button"
              role="menuitem"
              tabIndex={-1}
              aria-disabled={item.disabled || undefined}
              onClick={() => {
                if (item.disabled) return;
                onClose(false);
                item.onSelect();
              }}
              className={`${TARGET} flex w-full items-center gap-2 rounded-(--mc-radius) border-0 bg-transparent px-3 text-start font-sans leading-tight text-(length:--mc-text-base) not-aria-disabled:hover:bg-surface-2 focus-visible:bg-surface-2 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 ${item.danger ? "text-danger" : "text-fg"}`}
            >
              {item.icon ? (
                <span aria-hidden="true" className="flex size-5 shrink-0 items-center justify-center">
                  {item.icon}
                </span>
              ) : null}
              {item.label}
            </button>
          </Tooltip>
        </div>
      ))}
    </div>
  );
}
