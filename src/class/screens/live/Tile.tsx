/** One student on the wall: their board small, their name, and what they are doing in words and an icon. */
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Hand, LogOut, UserCheck } from "lucide-react";
import { BoardStill } from "../../../canvas";
import { referenceOn } from "../../../doc/pages";
import type { QuestionSlot } from "../../../doc/questionSlot";
import { pageOf, pagesOf } from "../../../doc/types";
import { Button } from "../../../ui/base";
import { FOCUS_RING, TARGET } from "../../../ui/base/styles";
import { answerWords } from "../../logic/live/answerWords";
import { answerLines } from "../../logic/live/latest";
import type { Answered, Thumbs } from "../../logic/live/thumbs";
import type { Tile as TileData } from "../../logic/live/wall";
import { createQuestionSlot } from "../questions/slot";
import { THEIR_VERDICTS } from "../questions/words";
import { WRAP } from "../ui";
import { useReadOnly } from "../keeping/useReadOnly";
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

const useThumb = <T,>(thumbs: Thumbs, workId: string, get: () => T): T =>
  useSyncExternalStore((listener) => thumbs.subscribe(workId, listener), get);

/** The page the newest thing is on, with its background: what the student is working on. */
function Picture({ thumbs, workId, theme }: { thumbs: Thumbs; workId: string; theme: "light" | "dark" }) {
  const doc = useThumb(thumbs, workId, () => thumbs.doc(workId));
  const answered = useThumb<Answered | null>(thumbs, workId, () => thumbs.answered(workId));
  const set = answered?.set;
  const slot: QuestionSlot | null = useMemo(() => (set ? createQuestionSlot(set, { theirs: true }) : null), [set]);
  if (!doc) return <span className="text-muted">Nothing yet</span>;
  const last = doc.order.at(-1);
  const page = last ? pageOf(doc, doc.objects[last]!) : pagesOf(doc)[0]!.id;
  const shown = referenceOn(doc, doc, page);
  return shown ? (
    <BoardStill document={shown} theme={theme} slot={slot} />
  ) : (
    <span className="text-muted">Nothing yet</span>
  );
}

/** Their answers in words: the picture is too small to read them in. */
function AnswerList({ thumbs, workId, name }: { thumbs: Thumbs; workId: string; name: string }) {
  const answered = useThumb<Answered | null>(thumbs, workId, () => thumbs.answered(workId));
  const lines = answered ? answerLines(answered.work) : [];
  if (!lines.length) return null;
  return (
    <ul className="m-0 flex list-none flex-col gap-1 p-0" aria-label={`${name}'s answers`}>
      {lines.map((line) => {
        const question = answered!.work.questions[line.number - 1]!;
        const verdict = line.verdict && line.verdict !== "none" ? THEIR_VERDICTS[line.verdict] : null;
        return (
          <li key={line.questionId} className={WRAP}>
            Question {line.number}: {answerWords(question, line.answer) || "nothing written"}
            {verdict ? (
              <>
                {" "}
                <span aria-hidden="true">{verdict.sign}</span>
                <span className="sr-only">{verdict.words}</span>
              </>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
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
  const { off } = useReadOnly();
  return (
    <li ref={here} className="flex min-w-0 flex-col gap-1" data-student={tile.studentId} data-presence={tile.presence}>
      {tile.workId ? (
        // The whole card opens the board: the button's words are the name, and its hit area covers the picture.
        <div className="relative flex min-w-0 flex-col gap-1 rounded-(--mc-radius) border-(length:--mc-border-width) border-solid border-border bg-bg p-2">
          <button
            type="button"
            onClick={onOpen}
            {...off}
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
          <AnswerList thumbs={thumbs} workId={tile.workId} name={tile.name} />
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
