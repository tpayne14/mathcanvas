import { glossaryWordsIn } from "../../math/glossary";
import { openGlossary } from "./glossaryState";

/**
 * A sentence where each glossary word is a button that opens its entry (roadmap 2.20, K3). The button looks like
 * the word with a dotted underline, so color is not the only cue; it is at least 44 px tall, its name says what it
 * does, and the ring, dwell and the keyboard press it like any button.
 */
export function GlossaryText({ text }: { text: string }) {
  return (
    <>
      {glossaryWordsIn(text).map((piece, i) =>
        piece.word ? (
          <button
            key={i}
            type="button"
            data-glossary-word={piece.word}
            aria-label={`${piece.text}: what does it mean?`}
            className="mx-0.5 inline-flex min-h-(--mc-size-target) cursor-pointer items-center rounded-(--mc-radius-sm) border-0 bg-transparent px-1 font-[inherit] text-[length:inherit] text-accent underline decoration-dotted decoration-2 underline-offset-4 focus-visible:outline-(length:--mc-focus-width) focus-visible:outline-offset-(--mc-focus-offset) focus-visible:outline-focus focus-visible:outline-solid"
            onClick={() => openGlossary(piece.word)}
          >
            {piece.text}
          </button>
        ) : (
          <span key={i}>{piece.text}</span>
        ),
      )}
    </>
  );
}
