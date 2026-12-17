import { Search, Volume2 } from "lucide-react";
import { useRef, useState } from "react";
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
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState("");
  // A fresh look each time it is asked for (set while rendering, as React advises, not in an effect).
  const [seen, setSeen] = useState(0);
  if (open && asked !== seen) {
    setSeen(asked);
    setQuery("");
    setPicked(glossaryEntry(word)?.word ?? "");
  }

  const q = query.trim().toLowerCase();
  const list = GLOSSARY.filter(
    (e) => !q || e.word.includes(q) || e.also.some((a) => a.includes(q)) || e.definition.toLowerCase().includes(q),
  );
  const entry = glossaryEntry(picked);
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
            onChange={(e) => setQuery(e.target.value)}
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
        <ul
          className="m-0 flex min-h-0 list-none flex-col gap-2 overflow-y-auto overscroll-contain border-0 border-e border-solid border-line p-2 md:p-4"
          data-testid="glossary-list"
        >
          {list.map((e) => (
            <li key={e.word}>
              <Button
                variant={e.word === picked ? "primary" : "default"}
                aria-pressed={e.word === picked}
                className="w-full justify-start"
                data-glossary-entry={e.word}
                onClick={() => setPicked(e.word)}
              >
                {e.word}
              </Button>
            </li>
          ))}
          {list.length === 0 ? <li className="text-muted">No word matches “{query}”.</li> : null}
        </ul>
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
            <p className="m-0 text-muted">Choose a word from the list to see what it means.</p>
          )}
        </section>
      </div>
    </Dialog>
  );
}
