import { useState } from "react";
import { Dialog } from "../base";
import { GlossarySearch } from "./GlossarySearch";
import { useCardPicker, type CardPickerTarget } from "./glossaryState";

/**
 * The small search panel of the glossary card (P14): type a word, pick one of up to six matches, and the card is
 * made (or, for "Change word", the card's word changes). A real dialog: focus stays inside, Escape closes.
 */
export function GlossaryCardPicker({ onChoose }: { onChoose(word: string, target: CardPickerTarget): void }) {
  const { open, target, query: seed, asked, closePicker } = useCardPicker();
  const [query, setQuery] = useState("");
  const [seen, setSeen] = useState(0);
  // A fresh search each time it is asked for (set while rendering, as React advises, not in an effect).
  if (open && asked !== seen) {
    setSeen(asked);
    setQuery(seed);
  }
  return (
    <Dialog
      open={open}
      onClose={closePicker}
      title={target.kind === "change" ? "Change the word" : "Add a glossary card"}
      description="Type a word, then choose it from the list. It becomes a card on the board."
      closeOnBackdrop
    >
      <div>
        <GlossarySearch
          query={query}
          onQuery={setQuery}
          onChoose={(word) => {
            closePicker();
            onChoose(word, target);
          }}
        />
      </div>
    </Dialog>
  );
}
