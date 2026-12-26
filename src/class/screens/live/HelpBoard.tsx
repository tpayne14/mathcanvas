/**
 * /class/:classId/live/:workId: one student's board, opened to help. What is drawn or typed is the student's work, and
 * they see it as it is written; the server records who wrote it. Nothing tells the student the teacher is only looking.
 */
import { useEffect, useState } from "react";
import { LayoutGrid, ClipboardCheck } from "lucide-react";
import { App, type BoardKeeper } from "../../../App";
import { announce } from "../../../a11y/announcer";
import { LiveRegions } from "../../../a11y/LiveRegions";
import { useApplySettings, useResolvedSettings } from "../../../settings/settings";
import { setQuestionSlot } from "../../../doc/questionSlot";
import { Button } from "../../../ui/base";
import { openHelpBoard, type HelpBoard as Opened } from "../../logic/live/help";
import { failureOf, type Failure } from "../../logic/api";
import { navigate, pathOf } from "../../logic/router";
import { SaveNote } from "../boards/SaveNote";
import { useStatus } from "../boards/status";
import { SaveMark } from "../marking/SaveMark";
import { boardSaveMark, teacherMarkWords } from "../marking/words";
import { createQuestionSlot } from "../questions/slot";
import { Go, Problem, Screen, WRAP } from "../ui";
import { HELPING, LOCKED } from "./words";

function Kept({ board, classId, workId }: { board: Opened; classId: string; workId: string }) {
  const status = useStatus(board.sync);
  const locked = status.server === "locked";
  useEffect(() => {
    setQuestionSlot(
      createQuestionSlot(board.set, { theirs: true, note: (id) => teacherMarkWords(board.work.marks[id]) }),
    );
    return () => setQuestionSlot(null);
  }, [board]);
  const banner = HELPING(board.studentName);
  useEffect(() => announce(banner), [banner]);
  useEffect(() => {
    if (locked) announce(LOCKED);
  }, [locked]);
  const back = () => navigate({ name: "live", classId });
  const keeper: BoardKeeper = {
    help: true,
    banner: (
      <div
        data-help-banner=""
        role="group"
        aria-label="Helping"
        className="pointer-events-auto flex flex-wrap items-center justify-center gap-(--mc-size-gap) self-center rounded-(--mc-radius) border-(length:--mc-border-width) border-solid border-border bg-warn-bg p-2"
      >
        <p className={`m-0 font-bold ${WRAP}`}>{locked ? LOCKED : banner}</p>
        <Button onClick={back}>Back to all boards</Button>
      </div>
    ),
    note: <SaveNote board={board.sync} />,
    warning: <SaveMark state={boardSaveMark(status)} trouble={null} />,
    menuItems: [
      { label: "All boards", icon: <LayoutGrid size={20} />, onSelect: back },
      {
        label: "Marking",
        icon: <ClipboardCheck size={20} />,
        onSelect: () => window.location.assign(pathOf({ name: "marking", classId, workId })),
      },
    ],
  };
  return <App workspace={board.workspace} keeper={keeper} />;
}

export function HelpBoard({ userId, classId, workId }: { userId: string; classId: string; workId: string }) {
  useApplySettings(useResolvedSettings());
  const [tries, setTries] = useState(0);
  const [opened, setOpened] = useState<{ board: Opened } | { failure: Failure } | null>(null);
  useEffect(() => {
    document.title = "Helping on a board · MathCanvas";
    let left = false;
    const opening = openHelpBoard(userId, classId, workId);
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

  if (opened && "board" in opened) return <Kept board={opened.board} classId={classId} workId={workId} />;
  return (
    <main className="flex min-h-dvh flex-col items-start gap-(--mc-size-gap) bg-bg p-4 font-sans text-(length:--mc-text-base) leading-(--mc-leading) text-fg">
      <Screen heading={opened ? "This board couldn't be opened" : "Opening their board…"}>
        {opened ? <Problem failure={opened.failure} onRetry={() => setTries((n) => n + 1)} /> : null}
        <Go to={{ name: "live", classId }}>Back to all boards</Go>
      </Screen>
      <LiveRegions />
    </main>
  );
}
