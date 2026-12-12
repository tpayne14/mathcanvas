import { Layers, Volume2 } from "lucide-react";
import { Button } from "./base";
import { displayName, typeName } from "../doc/naming";
import { backgroundSpeech, backgroundTopLevel } from "../doc/pages";
import type { WorkspaceDocument } from "../doc/types";

/**
 * The List drawer's Background section (Track D, step D2): the page's locked worksheet or template, named, so it
 * can be found and read without Tab or scanning stopping on it. Only on a page that has one. It is a plain list:
 * a student can't select or change what is in it; the words "locked" and the layers icon carry the meaning
 * together, never color alone.
 */
export function BackgroundList({ backdrop, onRead }: { backdrop: WorkspaceDocument; onRead(text: string): void }) {
  return (
    <section
      aria-labelledby="background-heading"
      data-testid="background-list"
      className="flex shrink-0 flex-col gap-2 border-0 border-b border-solid border-line px-4 py-3"
    >
      <h3 id="background-heading" className="m-0 flex items-center gap-2 text-base font-bold">
        <Layers size={18} aria-hidden="true" />
        Background, locked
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
      <Button icon={<Volume2 size={18} />} onClick={() => onRead(backgroundSpeech(backdrop))}>
        Read the background
      </Button>
    </section>
  );
}
