import { Search } from "lucide-react";
import { useId, useState, type KeyboardEvent } from "react";
import { searchGlossary } from "./glossaryState";

/**
 * Finds a glossary word by typing, for a glossary card (P14): a search box and up to six matching words, each a
 * row at least 44 px tall. The arrow keys move through the words and Enter chooses; every row is also a real
 * button, so a press, a switch or dwell works. Choosing calls `onChoose` with the glossary's word.
 */
export function GlossarySearch({
  query,
  onQuery,
  onChoose,
  label = "Find a word",
}: {
  query: string;
  onQuery(query: string): void;
  onChoose(word: string): void;
  label?: string;
}) {
  const id = useId();
  const results = searchGlossary(query);
  const [active, setActive] = useState(0);
  const current = Math.min(active, Math.max(0, results.length - 1));
  const key = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!results.length) return;
      setActive((current + (e.key === "ArrowDown" ? 1 : results.length - 1)) % results.length);
    } else if (e.key === "Enter") {
      const chosen = results[current];
      if (chosen) {
        e.preventDefault();
        e.stopPropagation();
        onChoose(chosen.word);
      }
    }
  };
  return (
    <div className="flex flex-col gap-2" data-testid="glossary-search">
      <label className="flex h-(--mc-size-target) items-center gap-2 rounded-(--mc-radius) border border-solid border-border bg-bg ps-2.5 pe-2">
        <Search size={18} aria-hidden="true" className="shrink-0 text-muted" />
        <input
          role="combobox"
          aria-expanded="true"
          aria-controls={`${id}-list`}
          aria-activedescendant={results[current] ? `${id}-${current}` : undefined}
          aria-autocomplete="list"
          aria-label={label}
          placeholder={label}
          autoComplete="off"
          className="min-h-(--mc-size-target) min-w-0 flex-1 bg-transparent text-fg outline-none placeholder:text-muted"
          value={query}
          onChange={(e) => {
            onQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={key}
        />
      </label>
      <div
        id={`${id}-list`}
        role="listbox"
        aria-label="Matching words"
        className="flex flex-col gap-2"
        data-testid="glossary-results"
      >
        {results.map((e, i) => (
          <div key={e.word} role="presentation">
            <button
              id={`${id}-${i}`}
              type="button"
              role="option"
              aria-selected={i === current}
              tabIndex={-1}
              data-glossary-result={e.word}
              onClick={() => onChoose(e.word)}
              className="flex min-h-(--mc-size-target) w-full flex-col items-start justify-center rounded-(--mc-radius) border border-solid border-line bg-bg px-3 py-1.5 text-start text-fg hover:bg-surface-2 aria-selected:bg-selected aria-selected:shadow-[inset_0_0_0_2px_var(--mc-accent)] focus-visible:outline-(length:--mc-focus-width) focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <span className="font-semibold">{e.word}</span>
              <span className="text-(length:--mc-text-sm) text-muted">{shortMeaning(e.definition)}</span>
            </button>
          </div>
        ))}
        {results.length === 0 ? <p className="m-0 text-muted">No word matches “{query}”.</p> : null}
      </div>
    </div>
  );
}

/** The first sentence of a definition, for a row of the list. */
function shortMeaning(definition: string): string {
  const first = definition.match(/^.*?[.!?](?:\s|$)/)?.[0]?.trim() ?? definition;
  return first.length > 90 ? `${first.slice(0, 87).trimEnd()}…` : first;
}
