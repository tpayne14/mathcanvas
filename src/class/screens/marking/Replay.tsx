/**
 * /class/:classId/work/:workId/replay: a student's board as it was after each change, to watch and not to change.
 * The board is one of its own that nothing saves or sends; each step's document is put on it (logic/marking/replay.ts).
 */
import { useEffect, useId, useMemo, useState } from "react";
import { useStore } from "zustand";
import { ClipboardCheck, PenLine, Play, Pause, StepBack, StepForward } from "lucide-react";
import { App, type BoardKeeper } from "../../../App";
import { announce } from "../../../a11y/announcer";
import { LiveRegions } from "../../../a11y/LiveRegions";
import { useApplySettings, useResolvedSettings } from "../../../settings/settings";
import { setQuestionSlot } from "../../../doc/questionSlot";
import { deepEqual } from "../../../doc/equality";
import { createWorkspace } from "../../../doc/workspace";
import { Button, ToggleButton } from "../../../ui/base";
import { TARGET, FOCUS_RING } from "../../../ui/base/styles";
import { FIELD_LOOK } from "../../../ui/fields";
import { lookSet } from "../../logic/marking/open";
import { openReplay, type OpenedReplay } from "../../logic/marking/openReplay";
import { showOn, SPEEDS, type Speed } from "../../logic/marking/replay";
import { pathOf } from "../../logic/router";
import { useLoad } from "../hooks";
import { createQuestionSlot } from "../questions/slot";
import { Go, Problem, Screen, WRAP } from "../ui";
import { stepWords } from "./replayWords";
import { teacherMarkWords } from "./words";

/** A button that wraps its words rather than run off a narrow screen at the largest text. */
const FITS = "max-w-full [overflow-wrap:anywhere] whitespace-normal";

function Watched({ opened, classId }: { opened: OpenedReplay; classId: string }) {
  const { replay, work, studentName, names } = opened;
  const { n, total, playing, speed } = useStore(replay.store);
  const sliderId = useId();
  const [workspace] = useState(() => {
    const board = createWorkspace(() => false);
    showOn(board, replay.at(0));
    board.actions.setReadOnly(true);
    return board;
  });
  const set = useMemo(() => lookSet(work), [work]);

  useEffect(() => {
    setQuestionSlot(createQuestionSlot(set, { theirs: true, note: (id) => teacherMarkWords(work.marks[id]) }));
    return () => setQuestionSlot(null);
  }, [set, work]);
  useEffect(() => () => replay.stop(), [replay]);
  useEffect(() => showOn(workspace, replay.at(n)), [workspace, replay, n]);
  // The boxes show the answers as they were; a verdict is said only of the answer it was made about.
  useEffect(() => {
    const answers = replay.answersAt(n);
    const results = Object.fromEntries(
      Object.entries(work.results).filter(([id, r]) => r.answer && deepEqual(r.answer, answers[id])),
    );
    set.setState({ answers, results });
  }, [set, work, replay, n]);

  const words = useMemo(() => {
    if (!total) return "Nothing has been done on their work yet.";
    const step = replay.steps[n - 1];
    if (!step) return "The board as it was given.";
    return stepWords(step, {
      started: work.openedAt ?? replay.steps[0]!.at,
      kind: replay.kind(n),
      by: step.by === work.studentId ? null : (names[step.by] ?? "a teacher"),
      ...(step.answer && { question: work.questions.findIndex((q) => q.id === step.answer!.questionId) + 1 }),
    });
  }, [replay, n, total, work, names]);

  // Said when it stops or a step is chosen, not at each step while it plays; a moment later, so a slider being
  // dragged says only where it ends up.
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    if (!touched || playing) return;
    const timer = setTimeout(() => announce(`Step ${n} of ${total}. ${words}`), 500);
    return () => clearTimeout(timer);
  }, [touched, playing, n, total, words]);
  const go = (to: number) => {
    setTouched(true);
    replay.seek(to);
  };

  const label = `Step ${n} of ${total}`;
  const keeper: BoardKeeper = {
    viewOnly: true,
    note: (
      <div className={`flex min-w-0 flex-col gap-1 ${WRAP}`}>
        <span className="font-bold">
          Replay of {studentName}'s work: {work.title}
        </span>
        <span>The answers in the question boxes are as they were at this step.</span>
      </div>
    ),
    warning: null,
    controls: (
      <div
        role="group"
        aria-label="Replay"
        className="pointer-events-auto flex min-w-0 max-w-[min(100%,calc(100vw_-_3rem))] flex-wrap items-center gap-(--mc-size-gap) rounded-(--mc-radius) bg-bg p-1"
      >
        <Button
          className={FITS}
          icon={<StepBack size={20} />}
          aria-disabled={n <= 0 || undefined}
          onClick={() => go(n - 1)}
        >
          Back one step
        </Button>
        <ToggleButton
          icon={playing ? <Pause size={20} /> : <Play size={20} />}
          pressed={playing}
          aria-disabled={!total || undefined}
          onPressedChange={(on) => {
            setTouched(true);
            if (on) replay.play();
            else replay.pause();
          }}
        >
          Play
        </ToggleButton>
        <Button
          className={FITS}
          icon={<StepForward size={20} />}
          aria-disabled={n >= total || undefined}
          onClick={() => go(n + 1)}
        >
          Forward one step
        </Button>
        <label htmlFor={sliderId} className="font-bold">
          {label}
        </label>
        <input
          id={sliderId}
          type="range"
          min={0}
          max={total}
          step={1}
          value={n}
          onChange={(e) => go(Number(e.target.value))}
          className={`w-[min(12rem,100%)] min-w-0 accent-(--mc-accent) ${TARGET} ${FOCUS_RING}`}
        />
        <label className="flex items-center gap-2">
          Speed
          <select
            value={speed}
            onChange={(e) => replay.setSpeed(Number(e.target.value) as Speed)}
            className={`px-2 ${TARGET} ${FIELD_LOOK}`}
          >
            {SPEEDS.map((s) => (
              <option key={s} value={s}>
                {s}×
              </option>
            ))}
          </select>
        </label>
        <p className={`m-0 basis-full ${WRAP}`}>{words}</p>
      </div>
    ),
    menuItems: [
      {
        label: "Marking",
        icon: <ClipboardCheck size={20} />,
        onSelect: () => window.location.assign(pathOf({ name: "marking", classId, workId: work.id })),
      },
      {
        label: "Their board",
        icon: <PenLine size={20} />,
        onSelect: () => window.location.assign(pathOf({ name: "work-board", classId, workId: work.id })),
      },
    ],
  };
  return <App workspace={workspace} keeper={keeper} />;
}

export function ReplayBoard({ userId, classId, workId }: { userId: string; classId: string; workId: string }) {
  useApplySettings(useResolvedSettings());
  const { data, failure, reload } = useLoad(`${classId}/${workId}`, () => openReplay(userId, classId, workId));
  useEffect(() => {
    document.title = "Replay · MathCanvas";
  }, []);
  if (data) return <Watched key={data.work.id} opened={data} classId={classId} />;
  return (
    <main className="flex min-h-dvh flex-col items-start gap-(--mc-size-gap) bg-bg p-4 font-sans text-(length:--mc-text-base) leading-(--mc-leading) text-fg">
      <Screen heading={failure ? "This work couldn't be replayed" : "Opening the replay…"}>
        <Problem failure={failure} onRetry={() => void reload()} />
        <Go to={{ name: "marking", classId, workId }}>Back to marking</Go>
      </Screen>
      <LiveRegions />
    </main>
  );
}
