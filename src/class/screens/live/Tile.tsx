/** One student on the wall: their board small, their name, and what they are doing in words and an icon. */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Hand, LogOut, UserCheck } from "lucide-react";
import { BoardStill } from "../../../canvas";
import { referenceOn } from "../../../doc/pages";
import { pageOf, pagesOf } from "../../../doc/types";
import { Button } from "../../../ui/base";
import { FOCUS_RING, TARGET } from "../../../ui/base/styles";
import type { Thumbs } from "../../logic/live/thumbs";
import type { Tile as TileData } from "../../logic/live/wall";
import { WRAP } from "../ui";
import { PRESENCE } from "./words";

const ICONS = { stuck: Hand, here: UserCheck, away: LogOut };

export function State({ presence }: { presence: TileData["presence"] }) {
  const Icon = ICONS[presence];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-(--mc-radius) px-2 py-1 ${presence === "stuck" ? "bg-warn-bg font-bold" : "text-muted"}`}
    >
      <Icon size={20} aria-hidden="true" className="shrink-0" />
      {PRESENCE[presence]}
    </span>
  );
}

/** The page the newest thing is on, with its background: what the student is working on. */
function Picture({ thumbs, workId, theme }: { thumbs: Thumbs; workId: string; theme: "light" | "dark" }) {
  const doc = useSyncExternalStore(
    (listener) => thumbs.subscribe(workId, listener),
    () => thumbs.doc(workId),
  );
  if (!doc) return <span className="text-muted">Nothing yet</span>;
  const last = doc.order.at(-1);
  const page = last ? pageOf(doc, doc.objects[last]!) : pagesOf(doc)[0]!.id;
  const shown = referenceOn(doc, doc, page);
  return shown ? <BoardStill document={shown} theme={theme} /> : <span className="text-muted">Nothing yet</span>;
}

/** Tells the reader whether the tile is on screen, so only those are kept fresh. */
function useSeen(thumbs: Thumbs, workId: string | null) {
  const here = useRef<HTMLLIElement>(null);
  const [wanted, setWanted] = useState(false);
  useEffect(() => {
    const el = here.current;
    if (!el || !workId) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const on = entries.at(-1)!.isIntersecting;
        if (on) setWanted(true);
        thumbs.seen(workId, on);
      },
      { rootMargin: "100px" },
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      thumbs.seen(workId, false);
    };
  }, [thumbs, workId]);
  return { here, wanted };
}

export function Tile({
  tile,
  thumbs,
  theme,
  onOpen,
  onOptions,
}: {
  tile: TileData;
  thumbs: Thumbs;
  theme: "light" | "dark";
  onOpen(): void;
  onOptions(): void;
}) {
  const { here, wanted } = useSeen(thumbs, tile.workId);
  return (
    <li ref={here} className="flex min-w-0 flex-col gap-1" data-student={tile.studentId} data-presence={tile.presence}>
      {tile.workId ? (
        // The whole card opens the board: the button's words are the name, and its hit area covers the picture.
        <div className="relative flex min-w-0 flex-col gap-1 rounded-(--mc-radius) border-(length:--mc-border-width) border-solid border-border bg-bg p-2">
          <button
            type="button"
            onClick={onOpen}
            className={`flex w-full min-w-0 flex-col items-start gap-1 border-0 bg-transparent p-0 text-start font-sans text-(length:--mc-text-base) text-fg after:absolute after:inset-0 after:content-[''] ${TARGET} ${FOCUS_RING}`}
          >
            <span className={`font-bold ${WRAP}`}>{tile.name}</span>
            <State presence={tile.presence} />
            <span className="sr-only">Open their board</span>
          </button>
          <span
            aria-hidden="true"
            className="flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-(--mc-radius) border-(length:--mc-border-width) border-solid border-line"
          >
            {wanted ? <Picture thumbs={thumbs} workId={tile.workId} theme={theme} /> : null}
          </span>
        </div>
      ) : (
        <div className="flex min-w-0 flex-col gap-1 rounded-(--mc-radius) border-(length:--mc-border-width) border-dashed border-line p-2">
          <span className={`font-bold ${WRAP}`}>{tile.name}</span>
          <span className="text-muted">Doesn't have this work</span>
          <State presence={tile.presence} />
        </div>
      )}
      {tile.workId ? (
        <Button aria-haspopup="dialog" onClick={onOptions}>
          Options<span className="sr-only"> for {tile.name}</span>
        </Button>
      ) : null}
    </li>
  );
}
