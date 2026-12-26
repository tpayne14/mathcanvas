/**
 * /class/:classId/work/:workId/board: a student's board, out of reach, with the teacher's marks on top as the board
 * that is drawn on. The questions show what was answered, what the computer made of it and the marks typed.
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import { ClipboardCheck, CloudOff, History } from "lucide-react";
import { App, type BoardKeeper } from "../../../App";
import { announce } from "../../../a11y/announcer";
import { LiveRegions } from "../../../a11y/LiveRegions";
import { useApplySettings, useResolvedSettings } from "../../../settings/settings";
import { setQuestionSlot } from "../../../doc/questionSlot";
import { openMarkingBoard, type MarkingBoard } from "../../logic/marking/board";
import { STICKER_ITEMS } from "../../../ui/addObject";
import { pathOf } from "../../logic/router";
import { failureOf, type Failure } from "../../logic/api";
import { SaveNote, SaveWarning } from "../boards/SaveNote";
import { useStatus } from "../boards/status";
import { where } from "../boards/words";
import type { OpenBoard } from "../../logic/boards/open";
import { createQuestionSlot } from "../questions/slot";
import { Go, Problem, Screen, WRAP } from "../ui";
import { SaveMark } from "./SaveMark";
import { boardSaveMark, teacherMarkWords } from "./words";

/** The quiet mark that says whether the teacher's pen and notes are saved. */
function BoardSaveMark({ board }: { board: OpenBoard }) {
  const status = useStatus(board);
  // What is wrong is announced by the board already.
  return <SaveMark state={boardSaveMark(status)} trouble={null} />;
}

/** What the queue says when there is something to say. */
function useTrouble(sync: OpenBoard | null) {
  const status = useSyncExternalStore(sync?.sync.subscribe ?? (() => () => {}), sync?.sync.status ?? (() => null));
  if (!status) return null;
  const said = where(status);
  return said.warn || status.bad > 0 ? said.words : null;
}

function Kept({ board, classId }: { board: MarkingBoard; classId: string }) {
  const state = useSyncExternalStore(board.subscribe, board.state);
  const trouble = useTrouble(board.sync);
  useEffect(() => {
    setQuestionSlot(
      createQuestionSlot(board.set, { theirs: true, note: (id) => teacherMarkWords(board.work.marks[id]) }),
    );
    return () => setQuestionSlot(null);
  }, [board]);
  useEffect(() => {
    if (trouble) announce(trouble);
  }, [trouble]);

  const whole = teacherMarkWords(state.work.marks[""]);
  const about = (
    <div className={`flex min-w-0 flex-col gap-1 ${WRAP}`}>
      <span className="font-bold">
        {board.studentName}'s work: {board.canMark ? "your marks are kept apart from it." : "you can look, not mark."}
      </span>
      {whole ? <span>{whole}</span> : null}
      {state.unread ? <span>Their board couldn't be read just now. It is tried again.</span> : null}
    </div>
  );
  const keeper: BoardKeeper = {
    under: state.under,
    helpLayer: state.help,
    marks: board.canMark,
    // Stickers are a marker's to add, and only here (Q4c).
    ...(board.canMark ? { addItems: STICKER_ITEMS } : {}),
    note: (
      <div className="flex min-w-0 flex-col gap-1">
        {about}
        {board.sync ? <SaveNote board={board.sync} /> : null}
      </div>
    ),
    warning:
      board.sync && trouble ? (
        <SaveWarning board={board.sync} />
      ) : (
        <div className="flex min-w-0 flex-wrap items-center justify-center gap-(--mc-size-gap)">
          {board.sync ? <BoardSaveMark board={board.sync} /> : null}
          {state.unread ? (
            <p className="m-0 flex items-center gap-1 rounded-(--mc-radius) bg-warn-bg p-2">
              <CloudOff size={20} aria-hidden="true" />
              Their board isn't up to date
            </p>
          ) : null}
        </div>
      ),
    menuItems: [
      {
        label: "Replay their work",
        icon: <History size={20} />,
        onSelect: () => window.location.assign(pathOf({ name: "work-replay", classId, workId: board.work.id })),
      },
      {
        label: "Marking",
        icon: <ClipboardCheck size={20} />,
        onSelect: () => window.location.assign(pathOf({ name: "marking", classId, workId: board.work.id })),
      },
    ],
  };
  return <App workspace={board.workspace} keeper={keeper} />;
}

export function ReviewBoard({ userId, classId, workId }: { userId: string; classId: string; workId: string }) {
  useApplySettings(useResolvedSettings());
  const [tries, setTries] = useState(0);
  const [opened, setOpened] = useState<{ board: MarkingBoard } | { failure: Failure } | null>(null);
  useEffect(() => {
    document.title = "Their board · MathCanvas";
    let left = false;
    const opening = openMarkingBoard(userId, classId, workId);
    opening.then(
      (board) => !left && setOpened({ board }),
      (caught: unknown) => !left && setOpened({ failure: failureOf(caught) }),
    );
    return () => {
      left = true;
      setOpened(null);
      void opening.then(
        (board) => board.close(),
        () => {},
      );
    };
  }, [userId, classId, workId, tries]);

  if (opened && "board" in opened) return <Kept board={opened.board} classId={classId} />;
  return (
    <main className="flex min-h-dvh flex-col items-start gap-(--mc-size-gap) bg-bg p-4 font-sans text-(length:--mc-text-base) leading-(--mc-leading) text-fg">
      <Screen heading={opened ? "This board couldn't be opened" : "Opening their board…"}>
        {opened ? <Problem failure={opened.failure} onRetry={() => setTries((n) => n + 1)} /> : null}
        <Go to={{ name: "marking", classId, workId }}>Back to marking</Go>
      </Screen>
      <LiveRegions />
    </main>
  );
}
