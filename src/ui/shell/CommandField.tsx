import { Search, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Button } from "../base";
import { useVoice } from "../../voice/voice";
import { VoiceButton, VoiceStrip } from "../VoiceControls";
import { allSuggestions, rowsFor, type Run } from "./commands";

export interface CommandFieldProps {
  /** A request to focus the field (the `/` key, Ctrl or ⌘ + K): each new number asks again. */
  focusRequest: number;
  /**
   * Runs the chosen row once the field has let go of focus (a board command wants the board focused).
   * `text` is what was typed.
   */
  onRun(run: Run, text: string): void;
  /** Where focus goes when the field is left with no one to go back to (the board). */
  onReturnFocus(): void;
  /** A portrait phone: the field is a search icon until pressed, then spreads across the top. */
  phone?: boolean;
}

/**
 * "What would you like to do?" as a field in the top-left island, with the mic inside it (Compact UI, Step 6;
 * the design's Dock-Command). A combobox with a listbox of rows under it: the arrow keys choose (focus stays
 * in the field, the chosen row is `aria-activedescendant`), Enter runs, Escape empties it, shrinks it and
 * gives focus back to where it was. At rest it is about 280 px with its `/` hint; in use it widens to about
 * 520 px with an accent ring (instantly with Reduce motion). On a portrait phone it is a search icon that
 * spreads across the top. Rows are tools, things to add and what the voice commands do; typed math offers to
 * add or solve it; text that reads as a voice command is offered as one.
 */
export function CommandField({ focusRequest, onRun, onReturnFocus, phone = false }: CommandFieldProps) {
  const input = useRef<HTMLInputElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  const [text, setText] = useState("");
  const [active, setActive] = useState(0);
  const [focused, setFocused] = useState(false);
  // Voice input is showing what it hears (or did) in the field: it widens as when typing.
  const [voice, setVoice] = useState(false);
  // A phone's search icon opens the field before it has focus.
  const [searching, setSearching] = useState(false);
  const id = useId();
  const suggestions = useMemo(() => allSuggestions(), []);
  const rows = useMemo(() => rowsFor(text, suggestions), [text, suggestions]);
  const chosen = Math.min(active, Math.max(0, rows.length - 1));
  const open = focused || (phone && searching);

  // A `/` or Ctrl + K asks for the field: remember where focus was, then take it.
  const seen = useRef(focusRequest);
  useEffect(() => {
    if (focusRequest === seen.current) return;
    seen.current = focusRequest;
    returnTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setSearching(true);
    // On a wide screen the field is already there: take focus at once, so the first typed letter isn't lost.
    input.current?.focus();
  }, [focusRequest]);
  useEffect(() => {
    if (searching) input.current?.focus();
  }, [searching]);

  /** Empties the field, shrinks it, and gives focus back to where it was. */
  const leave = (returnFocus: boolean) => {
    setText("");
    setActive(0);
    setSearching(false);
    const back = returnTo.current;
    returnTo.current = null;
    if (!returnFocus) return;
    if (back?.isConnected && back !== document.body) back.focus();
    else onReturnFocus();
  };

  // Words said from inside the box are run as commands (see `currentTarget`); once there is an answer the box
  // lets go, as it does after a typed command, and focus goes back to where it was.
  const heardResult = useVoice((s) => s.result);
  const seenResult = useRef(heardResult);
  useEffect(() => {
    if (heardResult === seenResult.current) return;
    seenResult.current = heardResult;
    if (heardResult && heardResult.kind !== "error" && document.activeElement === input.current) leave(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `leave` only reads refs and sets state
  }, [heardResult]);

  const run = (index: number) => {
    const row = rows[index];
    if (!row) return;
    const typed = text;
    leave(true);
    onRun(row.run, typed);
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
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      leave(true);
    }
  };

  if (phone && !open) {
    return (
      <Button
        iconOnly
        icon={<Search size={20} />}
        aria-label="What would you like to do?"
        aria-keyshortcuts="/"
        shortcut="/"
        onClick={() => {
          returnTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
          setSearching(true);
        }}
      />
    );
  }

  return (
    // Focus moving out of the whole field (not to its mic or close button) shrinks and empties it; the div itself isn't a control.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      className={`flex flex-col transition-[width] duration-200 ease-(--mc-ease) ${
        phone
          ? "pointer-events-auto fixed inset-x-2 top-2 z-(--mc-z-top) rounded-[14px] border border-line bg-bg p-1.5 shadow-(--mc-shadow)"
          : open || voice
            ? "w-[min(32.5rem,calc(100vw-2rem))]"
            : "w-max max-w-[calc(100vw-2rem)] min-w-70"
      }`}
      data-testid="command-field"
      // Focus anywhere else (not the field, the mic or the close button) shrinks and empties it.
      onBlur={(e) => {
        if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return;
        setFocused(false);
        leave(false);
      }}
    >
      <div
        className={`relative flex min-h-(--mc-size-target) items-center gap-1.5 rounded-[10px] ps-2.5 ${
          open ? "bg-bg shadow-[inset_0_0_0_2px_var(--mc-accent)]" : "bg-surface-2"
        }`}
      >
        <Search size={18} aria-hidden="true" className="shrink-0 text-muted" />
        <input
          ref={input}
          role="combobox"
          data-command-input=""
          aria-label="What would you like to do?"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-activedescendant={open && rows.length ? `${id}-row-${chosen}` : undefined}
          aria-autocomplete="list"
          aria-keyshortcuts="/ Control+K Meta+K"
          autoComplete="off"
          spellCheck={false}
          // As wide as its placeholder, in the text size in use (the box grows with the text, never clips it).
          size={26}
          value={text}
          placeholder="What would you like to do?"
          onChange={(e) => {
            setText(e.target.value);
            setActive(0);
          }}
          onFocus={(e) => {
            // Where focus came from, to go back there on Escape (unless `/` already noted it).
            if (!returnTo.current && e.relatedTarget instanceof HTMLElement) returnTo.current = e.relatedTarget;
            setFocused(true);
          }}
          onKeyDown={onKeyDown}
          className="mc-command-input min-h-(--mc-size-target) min-w-0 flex-1 bg-transparent text-(length:--mc-text-base) text-fg outline-none placeholder:text-muted"
        />
        {open ? null : (
          <kbd
            aria-hidden="true"
            className="shrink-0 rounded-(--mc-radius-sm) bg-border/40 px-1.5 text-(length:--mc-text-sm) text-fg"
          >
            /
          </kbd>
        )}
        {/* What the mic hears, then what it did, shown in the field itself (the canvas's Voice and reading aloud):
            over the typing part, leaving the mic free to stop it. */}
        {phone ? null : (
          <VoiceStrip field onShown={setVoice} className="absolute inset-y-0 start-0 end-(--mc-size-target)" />
        )}
        <VoiceButton compact />
        {phone ? (
          <Button
            iconOnly
            icon={<X size={20} />}
            aria-label="Close search"
            // Pressing it never takes focus from the field, so the field's blur doesn't fire first.
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => leave(true)}
          />
        ) : null}
      </div>
      {open ? (
        <div className="pt-1.5">
          <div
            id={`${id}-list`}
            role="listbox"
            tabIndex={-1}
            aria-label="Things to do"
            // The rows are for pointers and touch; keeping focus in the field is what lets the arrow keys choose.
            onMouseDown={(e) => e.preventDefault()}
            className="flex max-h-[min(50vh,20rem)] flex-col gap-0.5 overflow-y-auto"
          >
            {rows.map((row, i) => (
              // Keyboard users choose with the arrow keys from the field; the rows are for pointers and touch.
              // eslint-disable-next-line jsx-a11y/click-events-have-key-events
              <div
                key={row.id}
                id={`${id}-row-${i}`}
                role="option"
                tabIndex={-1}
                aria-selected={i === chosen}
                onMouseMove={() => setActive(i)}
                onClick={() => run(i)}
                className={`flex min-h-(--mc-size-target) cursor-pointer items-center justify-between gap-3 rounded-(--mc-radius) px-2.5 py-1.5 ${
                  i === chosen
                    ? "bg-selected font-semibold outline-2 -outline-offset-2 outline-accent"
                    : "hover:bg-surface-2"
                }`}
              >
                <span className="min-w-0 truncate">{row.label}</span>
                <span className="shrink-0 text-(length:--mc-text-sm) text-muted">{row.kind}</span>
              </div>
            ))}
          </div>
          {rows.length === 0 ? (
            <p role="status" className="m-0 px-2.5 py-1.5 text-muted">
              Nothing matches yet. Try “graph y = 3x − 2” or “solve”.
            </p>
          ) : (
            <p role="status" className="sr-only">
              {rows.length} {rows.length === 1 ? "choice" : "choices"}. {rows[chosen]?.label}
            </p>
          )}
          <p className="m-0 px-2.5 pt-1.5 pb-0.5 text-(length:--mc-text-sm) text-muted">Or hold the mic and say it.</p>
        </div>
      ) : null}
    </div>
  );
}
