import { Square } from "lucide-react";
import { stopSpeaking, useReading } from "../audio/speech";
import { useSettings } from "../settings/settings";
import { Button } from "./Button";

/**
 * Shows what is being read aloud, with the current word highlighted (bold,
 * underlined and on a yellow background, so not by colour alone). Not a live
 * region: the speech itself is the audio, a screen reader shouldn't repeat it.
 */
export function ReadingStrip() {
  const { text, speaking, wordStart, wordEnd } = useReading();
  const highlight = useSettings((s) => s.highlightWords);
  if (!speaking || !text) return null;
  const hasWord = highlight && wordEnd > wordStart;
  return (
    <section
      aria-label="Reading aloud"
      data-testid="reading-strip"
      className="pointer-events-auto mx-auto flex max-h-48 w-full max-w-3xl items-start gap-3 overflow-y-auto rounded-md border-2 border-fg bg-bg p-3 text-lg shadow-lg"
    >
      <p className="flex-1 whitespace-pre-line">
        {hasWord ? (
          <>
            {text.slice(0, wordStart)}
            <mark className="rounded bg-[#ffe066] px-0.5 font-bold text-black underline decoration-2 underline-offset-4">
              {text.slice(wordStart, wordEnd)}
            </mark>
            {text.slice(wordEnd)}
          </>
        ) : (
          text
        )}
      </p>
      <Button icon={<Square size={20} />} onClick={stopSpeaking}>
        Stop reading
      </Button>
    </section>
  );
}
