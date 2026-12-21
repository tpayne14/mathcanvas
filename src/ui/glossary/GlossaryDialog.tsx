import { Search, Volume2 } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useReadAloud } from "../../audio/useReadAloud";
import { GLOSSARY, glossaryEntry } from "../../math/glossary";
import { Button, Dialog } from "../base";
import { EquationView } from "../math/EquationView";
import { GlossaryPicture } from "./GlossaryPicture";
import { useGlossary } from "./glossaryState";

/**
 * The glossary (roadmap 2.20, K3): the words on the left, found by typing, and the one picked on the right with
 * its meaning, an example, a picture, and a way to hear it. A real dialog: focus stays inside, Escape closes.
 */
export function GlossaryDialog() {
  const { open, word, asked, closeGlossary } = useGlossary();
  const read = useReadAloud();
  const start = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState("");
  // A fresh look each time it is asked for (set while rendering, as React advises, not in an effect).
  const [seen, setSeen] = useState(0);
  if (open && asked !== seen) {
    setSeen(asked);
    setQuery("");
    setPicked(glossaryEntry(word)?.word ?? GLOSSARY[0]?.word ?? "");
  }

  const q = query.trim().toLowerCase();
  const matches = (text: string) =>
    GLOSSARY.filter(
      (e) =>
        !text ||
        e.word.includes(text) ||
        e.also.some((a) => a.includes(text)) ||
        e.definition.toLowerCase().includes(text),
    );
  const list = matches(q);
  // The chosen word is always one of the listed ones: the first, if the chosen one was narrowed away.
  const entry = list.find((e) => e.word === picked) ?? list[0];
  const chosen = entry?.word ?? "";

  // Keep the chosen word in view in the list (when opened on a word far down, or moved to with the keys).
  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [open, chosen]);

  /** Moves to a word: chosen, shown on the right, and focused (arrow keys, Home, End, a typed letter). */
  const go = (word: string | undefined) => {
    if (!word) return;
    setPicked(word);
    listRef.current?.querySelector<HTMLElement>(`[data-glossary-entry="${word}"]`)?.focus();
  };
  const onListKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const at = list.findIndex((w) => w.word === chosen);
    let next: string | undefined;
    if (e.key === "ArrowDown") next = list[Math.min(list.length - 1, at + 1)]?.word;
    else if (e.key === "ArrowUp") next = list[Math.max(0, at - 1)]?.word;
    else if (e.key === "Home") next = list[0]?.word;
    else if (e.key === "End") next = list[list.length - 1]?.word;
    else if (e.key.length === 1 && /\p{L}/u.test(e.key)) {
      const c = e.key.toLowerCase();
      const after = [...list.slice(at + 1), ...list.slice(0, at + 1)];
      next = after.find((w) => w.word.startsWith(c))?.word;
      e.stopPropagation();
      e.preventDefault();
      go(next);
      return;
    } else return;
    e.preventDefault();
    e.stopPropagation();
    go(next);
  };
  return (
    <Dialog
      open={open}
      onClose={closeGlossary}
      title="Glossary"
      description="Words used in algebra. Choose one to see what it means."
      size="xl"
      initialFocus={start}
      closeOnBackdrop
      headerExtras={
        <label className="flex h-(--mc-size-target) w-75 items-center gap-2 rounded-(--mc-radius) bg-surface ps-2.5 pe-2 max-md:order-last max-md:w-full">
          <Search size={18} aria-hidden="true" className="shrink-0 text-muted" />
          <input
            className="min-h-(--mc-size-target) min-w-0 flex-1 bg-transparent text-fg outline-none placeholder:text-muted"
            aria-label="Find a word"
            placeholder="Find a word"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              // Narrowing the list chooses its first match.
              const first = matches(e.target.value.trim().toLowerCase())[0];
              if (first) setPicked(first.word);
            }}
          />
        </label>
      }
    >
      <div
        ref={start}
        tabIndex={-1}
        role="group"
        aria-label="Glossary"
        // The same two columns at every size (the owner, T10): the words on the left, the meaning on the right, and each
        // column scrolls by itself.
        className="grid h-full min-h-0 grid-cols-[minmax(0,2fr)_minmax(0,3fr)] grid-rows-[minmax(0,1fr)] outline-none md:grid-cols-[minmax(0,16rem)_minmax(0,1fr)]"
      >
        <div
          ref={listRef}
          role="listbox"
          aria-label="Words"
          className="m-0 flex min-h-0 flex-col overflow-y-auto overscroll-contain border-0 border-e border-solid border-line p-2 md:p-4"
          data-testid="glossary-list"
        >
          {list.map((e) => {
            const on = e.word === chosen;
            return (
              <button
                key={e.word}
                type="button"
                role="option"
                aria-selected={on}
                tabIndex={on ? 0 : -1}
                data-glossary-entry={e.word}
                onClick={() => setPicked(e.word)}
                onKeyDown={onListKey}
                className="flex min-h-(--mc-size-target) w-full shrink-0 cursor-pointer items-center border-0 border-s-[3px] border-solid border-transparent bg-transparent px-3 py-1.5 text-start text-(length:--mc-text-base) text-fg hover:bg-surface-2 aria-selected:border-accent aria-selected:bg-selected aria-selected:font-bold focus-visible:outline-(length:--mc-focus-width) focus-visible:-outline-offset-(--mc-focus-width) focus-visible:outline-focus"
              >
                {e.word}
              </button>
            );
          })}
        </div>
        <section
          aria-live="polite"
          className="flex min-h-0 flex-col gap-4 overflow-y-auto overscroll-contain p-4 md:p-6"
          data-testid="glossary-entry"
        >
          {entry ? (
            <>
              <h3 className="m-0 text-(length:--mc-text-xl)">{entry.word}</h3>
              <p className="m-0 text-(length:--mc-text-lg)" data-testid="glossary-definition">
                {entry.definition}
              </p>
              <div>
                <p className="m-0 font-semibold">Example</p>
                <div aria-hidden="true">
                  <EquationView latex={entry.example.latex} fontSize={26} decorative />
                </div>
                <p className="m-0">{entry.example.says}</p>
              </div>
              <GlossaryPicture entry={entry} />
              {read.supported ? (
                <div>
                  <Button
                    icon={<Volume2 size={20} />}
                    onClick={() =>
                      read.read(`${entry.word}. ${entry.definition} ${entry.example.says} ${entry.pictureText}`)
                    }
                  >
                    Read aloud
                  </Button>
                </div>
              ) : null}
            </>
          ) : (
            <p className="m-0 text-muted">No word matches “{query.trim()}”. Try another spelling.</p>
          )}
        </section>
      </div>
    </Dialog>
  );
}
