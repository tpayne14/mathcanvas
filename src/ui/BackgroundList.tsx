import { Highlighter, Layers, Volume2 } from "lucide-react";
import { Button } from "./base";
import { displayName, markWords, typeName } from "../doc/naming";
import { backgroundSpeech, backgroundTopLevel, marksSpeech } from "../doc/pages";
import type { WorkspaceDocument } from "../doc/types";

/**
 * The List drawer's Background section (Track D, step D2): the page's locked worksheet or template, named, so it
 * can be found and read without Tab or scanning stopping on it. Only on a page that has one. It is a plain list:
 * a student can't select or change what is in it; the words "locked" and the layers icon carry the meaning
 * together, never color alone.
 */
export function BackgroundList({
  backdrop,
  onRead,
  title = "Background, locked",
  readLabel = "Read the background",
}: {
  backdrop: WorkspaceDocument;
  onRead(text: string): void;
  /** For what else lies under the board (a student's work under a teacher's marks). */
  title?: string;
  readLabel?: string;
}) {
  return (
    <section
      aria-labelledby="background-heading"
      data-testid="background-list"
      className="flex shrink-0 flex-col gap-2 border-0 border-b border-solid border-line px-4 py-3"
    >
      <h3 id="background-heading" className="m-0 flex items-center gap-2 text-base font-bold">
        <Layers size={18} aria-hidden="true" />
        {title}
      </h3>
      <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[0.9375rem]">
        {backgroundTopLevel(backdrop).map((id) => {
          const obj = backdrop.objects[id]!;
          const name = displayName(obj);
          const kind = typeName(obj);
          return (
            <li key={id} className="flex items-center gap-2.5">
              <span className="min-w-0 truncate">{name}</span>
              {name !== kind ? (
                <span className="ms-auto shrink-0 text-(length:--mc-text-sm) text-muted">{kind}</span>
              ) : null}
            </li>
          );
        })}
      </ul>
      <Button
        icon={<Volume2 size={18} />}
        onClick={() => onRead(backgroundSpeech(backdrop).replace(/^Background/, title.split(",")[0]!))}
      >
        {readLabel}
      </Button>
    </section>
  );
}

/**
 * The List drawer's group for a teacher's marks over a student's work (Phase 3, Q4b): what is in them, in words. Like
 * the background it is a plain list: nothing in it can be selected or changed.
 */
export function MarksList({ marks, onRead }: { marks: WorkspaceDocument; onRead(text: string): void }) {
  return (
    <section
      aria-labelledby="marks-heading"
      className="flex shrink-0 flex-col gap-2 border-0 border-b border-solid border-line px-4 py-3"
    >
      <h3 id="marks-heading" className="m-0 flex items-center gap-2 text-base font-bold">
        <Highlighter size={18} aria-hidden="true" />
        Your teacher's marks
      </h3>
      <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[0.9375rem]">
        {marks.order.map((id) => {
          const words = markWords(marks.objects[id]!);
          return (
            <li key={id} className="min-w-0 [overflow-wrap:anywhere]">
              {words[0]!.toUpperCase() + words.slice(1)}
            </li>
          );
        })}
      </ul>
      <Button icon={<Volume2 size={18} />} onClick={() => onRead(marksSpeech(marks))}>
        Read the marks
      </Button>
    </section>
  );
}
