import { Search } from "lucide-react";
import { useId, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { Dialog } from "../base";
import { allSuggestions, rowsFor, type Run } from "./commands";

export interface CommandBoxProps {
  open: boolean;
  /** Closes the box. Focus goes back to what had it. */
  onClose(): void;
  /**
   * Runs the chosen row once the box has closed (a board command refuses to run under an open dialog).
   * `text` is what was typed.
   */
  onRun(run: Run, text: string): void;
}

/**
 * "What do you want to do?": a box to type into and a list of things to do, like the prototype's `#palette`.
 * A combobox with a listbox of rows: the arrow keys choose (focus stays in the box, the chosen row is
 * `aria-activedescendant`), Enter runs, Escape closes. It opens with `/` outside a field and from the top bar.
 * Rows are tools, things to add, and what the voice commands do; typed math offers to add or solve it; text
 * that reads as a voice command is offered as one. The count of rows is read out as the list changes.
 */
export function CommandBox({ open, onClose, onRun }: CommandBoxProps) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="What do you want to do?"
      bodyClassName="p-0"
      initialFocus={input}
      // On a phone the box sits at the top, so the phone's own keyboard (which doesn't shrink the page) doesn't
      // cover it: centered, it did (the owner's report). Its list is kept short (below) so it stays above it.
      className="max-md:mt-4! max-md:mb-auto!"
    >
      {open ? <Inner onClose={onClose} onRun={onRun} input={input} /> : null}
    </Dialog>
  );
}

function Inner({
  onClose,
  onRun,
  input,
}: Pick<CommandBoxProps, "onClose" | "onRun"> & { input: RefObject<HTMLInputElement | null> }) {
  const [text, setText] = useState("");
  const [active, setActive] = useState(0);
  const id = useId();
  const suggestions = useMemo(() => allSuggestions(), []);
  const rows = useMemo(() => rowsFor(text, suggestions), [text, suggestions]);
  const chosen = Math.min(active, Math.max(0, rows.length - 1));

  const run = (index: number) => {
    const row = rows[index];
    if (!row) return;
    onClose();
    onRun(row.run, text);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!rows.length) return;
      e.preventDefault();
      setActive((chosen + (e.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length);
    } else if (e.key === "Home" && e.ctrlKey) {
      e.preventDefault();
      setActive(0);
    } else if (e.key === "Enter") {
      e.preventDefault();
      run(chosen);
    }
  };

  return (
    <div className="flex flex-col">
      <div className="flex items-center gap-2 border-b-2 border-border px-4 py-2">
        <Search size={20} aria-hidden="true" className="shrink-0 text-muted" />
        <input
          ref={input}
          role="combobox"
          aria-label="Type or say what you want to do"
          aria-expanded="true"
          aria-controls={`${id}-list`}
          aria-activedescendant={rows.length ? `${id}-row-${chosen}` : undefined}
          aria-autocomplete="list"
          autoComplete="off"
          spellCheck={false}
          value={text}
          placeholder="Type or say it: graph y = 3x − 2, solve, add text…"
          onChange={(e) => {
            setText(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          className="min-h-(--mc-size-target) min-w-0 flex-1 bg-transparent text-(length:--mc-text-base) text-fg outline-none placeholder:text-muted"
        />
      </div>
      <div
        id={`${id}-list`}
        role="listbox"
        aria-label="Things to do"
        className="p-2 max-md:max-h-56 max-md:overflow-y-auto"
      >
        {rows.map((row, i) => (
          // Keyboard users choose with the arrow keys from the box; the rows are for pointers and touch.
          // eslint-disable-next-line jsx-a11y/click-events-have-key-events
          <div
            key={row.id}
            id={`${id}-row-${i}`}
            role="option"
            tabIndex={-1}
            aria-selected={i === chosen}
            onMouseMove={() => setActive(i)}
            onClick={() => run(i)}
            className={`flex min-h-(--mc-size-target) cursor-pointer items-center justify-between gap-3 rounded-(--mc-radius) px-3 py-2 ${
              i === chosen ? "bg-selected font-semibold outline-2 -outline-offset-2 outline-fg" : "hover:bg-surface-2"
            }`}
          >
            <span className="min-w-0 truncate">{row.label}</span>
            <span className="shrink-0 text-(length:--mc-text-sm) text-muted">{row.kind}</span>
          </div>
        ))}
      </div>
      {rows.length === 0 ? (
        <p role="status" className="m-0 px-4 pb-4 text-muted">
          Nothing matches yet. Try “graph y = 3x − 2” or “solve”.
        </p>
      ) : (
        <p role="status" className="sr-only">
          {rows.length} {rows.length === 1 ? "choice" : "choices"}. {rows[chosen]?.label}
        </p>
      )}
    </div>
  );
}
