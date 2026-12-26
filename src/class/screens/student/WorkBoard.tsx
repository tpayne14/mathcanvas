/** /join/work/:id: a student's piece of work, the app's own board with the work's questions in its boxes. */
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { useStore } from "zustand";
import { ArrowLeft, ArrowRight, ClipboardList, Clock, Eye, EyeOff, MonitorPlay, Pause, Send } from "lucide-react";
import { App, type BoardKeeper } from "../../../App";
import { announce } from "../../../a11y/announcer";
import { LiveRegions } from "../../../a11y/LiveRegions";
import { useApplySettings, useResolvedSettings } from "../../../settings/settings";
import { setQuestionSlot } from "../../../doc/questionSlot";
import { Button, Dialog, ToggleButton } from "../../../ui/base";
import { changesLocked } from "../../../../shared/marking";
import { objectOfQuestion } from "../../logic/work/view";
import { worthSaying } from "../../logic/work/timer";
import type { OpenWork } from "../../logic/work/open";
import { showingIn, studentRooms } from "../../logic/live/rooms";
import { allowedTools } from "../../logic/live/tools";
import { watchSignedIn } from "../../logic/student";
import { createQuestionSlot } from "../questions/slot";
import { Go, Problem, Screen, WRAP } from "../ui";
import { useTimeLeft, useWork, useWorkState } from "./useWork";
import { QuestionButton } from "./QuickQuestion";
import { ShownBoard } from "./ShownBoard";
import { StuckButtons } from "./StuckButton";
import { sayStuck, useEndedNote, useRooms, useSaidOfLesson } from "./useRooms";
import { PAUSED, PAUSED_WORK_SAFE, SEE_SHOWN } from "./words";
import {
  HELP_SHOWN,
  HIDE_TEACHER,
  MARKS_SHOWN,
  NOTHING_OF_TEACHERS,
  SHOW_IT,
  SHOW_TEACHER,
  TEACHER_ADDED,
  TEACHER_HIDDEN,
  TIMES_UP,
  timeSaid,
  timeWords,
  workWords,
} from "./workWords";

function Kept({ open, studentId }: { open: OpenWork; studentId: string }) {
  const state = useWorkState(open);
  const board = useSyncExternalStore(open.board.sync.subscribe, open.board.sync.status);
  const doc = useStore(open.board.workspace.store, (s) => s.doc);
  const { time, ranOut } = useTimeLeft(open);
  const [asking, setAsking] = useState(false);
  const [handing, setHanding] = useState(false);
  const [timeShown, setTimeShown] = useState(true);
  const [show, setShow] = useState<{ id: string; seq: number } | null>(null);
  const goes = useRef(0);

  // The live lesson: a pause, what is shown, the tools the class has.
  const rooms = useRooms();
  const timed = state.view.settings.test?.minutes != null && state.view.status !== "handed_in" && !ranOut;
  const { paused, words: pausedWords, showing: viewing } = useSaidOfLesson(timed);
  const ended = useEndedNote();
  const stepped = !viewing && Boolean(showingIn(rooms));
  const isPaused = Boolean(paused);
  // Before the board's own effects, which take the keyboard to the pause's words.
  useLayoutEffect(() => {
    // What is being typed on the board is finished first, or the pause would lose it.
    if (isPaused && document.activeElement instanceof HTMLElement) document.activeElement.blur();
    open.setPaused(isPaused);
  }, [open, isPaused]);
  if (isPaused && asking) setAsking(false);

  useEffect(() => {
    if (viewing) return;
    setQuestionSlot(createQuestionSlot(open.set));
    return () => setQuestionSlot(null);
  }, [open, viewing]);

  // "Back online. Sent." once what waited has gone, until something is sent again.
  const offline = state.offline || board.server === "offline";
  const sending = state.sending.pending.entries > 0 || state.sending.pending.handIn || board.unsent > 0;
  const [phase, setPhase] = useState<"ok" | "off" | "back">("ok");
  if (offline && phase !== "off") setPhase("off");
  else if (!offline && phase === "off" && !sending) setPhase("back");
  else if (phase === "back" && sending) setPhase("ok");
  const back = phase === "back";

  const { shows, supports, view } = state;
  const test = view.settings.test !== null;
  const said = workWords(state, board, back);
  const words = ranOut ? TIMES_UP : said.words;
  // The teacher's help and marks, unless the student put them out of view.
  const hidden = state.teacherHidden;
  const theirs = Boolean(state.marks || state.help);
  const marked = state.marks && !hidden ? MARKS_SHOWN : null;
  // Said once, when they first appear.
  useEffect(() => {
    if (marked) announce(marked);
  }, [marked]);
  const helped = state.help && !hidden ? HELP_SHOWN : null;
  useEffect(() => {
    if (helped) announce(helped);
  }, [helped]);
  const added = hidden && state.teacherNew;
  useEffect(() => {
    if (added) announce(TEACHER_ADDED);
  }, [added]);
  const hide = (on: boolean) => {
    open.setTeacherHidden(on);
    announce(on ? TEACHER_HIDDEN : "Your teacher's marks are shown.");
  };

  // What the screen reader hears: each change of the words, politely, but not the first.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    announce(words, said.warn ? "assertive" : "polite");
  }, [words, said.warn]);

  // The time: now and then, not every second. Nothing while it stands still, or again when it goes on.
  const saidAt = useRef<number | null>(null);
  useEffect(() => {
    if (!time || time.total === saidAt.current) return;
    saidAt.current = time.total;
    if (!isPaused && worthSaying(time.total)) announce(timeSaid(time));
  }, [time, isPaused]);

  // Going to a question when one at a time (and not on opening).
  useEffect(() => {
    if (!goes.current) return;
    const id = state.at === null ? null : objectOfQuestion(doc, state.at);
    if (id) setShow({ id, seq: goes.current });
    // `doc` is read when the place moves, not each time the board changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.at, state.one]);

  const move = (delta: number) => {
    goes.current += 1;
    open.go(delta);
  };

  const extra = (supports?.extraTime ?? 1) > 1;
  const handLabel = test ? "Hand in the test" : shows.handInAgain ? "Hand in again" : "Hand in";
  const locks = changesLocked(view.settings);
  const may = !isPaused && (shows.handIn || shows.handInAgain);
  const [classId] = Object.keys(rooms.classes);
  const tools = allowedTools(
    test,
    supports,
    Object.values(rooms.classes).flatMap((now) => now.room?.tools ?? []),
  );

  const hand = async () => {
    setHanding(true);
    try {
      await open.handIn();
    } finally {
      setHanding(false);
      setAsking(false);
    }
  };

  const keeper: BoardKeeper = {
    work: true,
    over: hidden ? null : state.marks,
    helpLayer: hidden ? null : state.help,
    ...(hidden && theirs && { teacherHidden: TEACHER_HIDDEN }),
    teacherMarks: (show: boolean) => {
      if (!theirs) return NOTHING_OF_TEACHERS;
      open.setTeacherHidden(!show);
      return show ? "Your teacher's marks are shown." : TEACHER_HIDDEN;
    },
    show,
    hideAdd: tools.calculator ? [] : ["calculator"],
    hints: tools.hints,
    ...(classId && { stuck: (on: boolean) => sayStuck(classId, on) }),
    ...(pausedWords && {
      paused: (
        <>
          <Pause size={32} aria-hidden="true" className="shrink-0" />
          <p className="m-0 font-bold">{pausedWords}</p>
          {pausedWords === PAUSED ? null : <p className="m-0">{PAUSED}</p>}
          <p className="m-0">{PAUSED_WORK_SAFE}</p>
        </>
      ),
    }),
    note: (
      <div className={`flex min-w-0 flex-col gap-1 ${WRAP}`}>
        <span className="font-bold">{view.title}</span>
        <span>{words}</span>
        {ended ? <span>{ended}</span> : null}
        {helped ? <span>{helped}</span> : null}
        {marked ? <span>{marked}</span> : null}
        {time && !ranOut && timeShown ? <span>{timeWords(time, extra, isPaused)}</span> : null}
      </div>
    ),
    warning: null,
    controls: (
      <div
        role="group"
        aria-label="Your work"
        className="flex min-w-0 max-w-full flex-wrap items-center gap-(--mc-size-gap) rounded-(--mc-radius) bg-bg p-1"
      >
        <span className={`min-w-0 font-bold ${WRAP}`}>{view.title}</span>
        <span className={`min-w-0 ${WRAP}`}>{words}</span>
        {ended ? <span className={`min-w-0 ${WRAP}`}>{ended}</span> : null}
        {marked ? <span className={`min-w-0 ${WRAP}`}>{marked}</span> : null}
        {/* Its name says what a press does, so it isn't also a pressed toggle: read out, that would be both. */}
        {theirs ? (
          <Button
            iconOnly
            aria-label={hidden ? SHOW_TEACHER : HIDE_TEACHER}
            icon={hidden ? <EyeOff size={20} /> : <Eye size={20} />}
            onClick={() => hide(!hidden)}
          />
        ) : null}
        {added ? (
          <>
            <span className={`min-w-0 ${WRAP}`}>{TEACHER_ADDED}</span>
            <Button onClick={() => hide(false)}>{SHOW_IT}</Button>
          </>
        ) : null}
        {time && !ranOut ? (
          <>
            {timeShown ? <span>{timeWords(time, extra, isPaused)}</span> : <span>Time hidden</span>}
            <Button icon={<Clock size={20} />} onClick={() => setTimeShown(!timeShown)}>
              {timeShown ? "Hide the time" : "Show the time"}
            </Button>
          </>
        ) : null}
        {state.order.length > 1 && !isPaused ? (
          <ToggleButton pressed={state.one} onPressedChange={(on) => open.setOne(on)}>
            One at a time
          </ToggleButton>
        ) : null}
        {state.one && state.order.length > 1 && !isPaused ? (
          <>
            <Button icon={<ArrowLeft size={20} />} disabled={state.place.n <= 1} onClick={() => move(-1)}>
              Previous question
            </Button>
            <span>
              Question {state.place.n} of {state.place.of}
            </span>
            <Button icon={<ArrowRight size={20} />} disabled={state.place.n >= state.place.of} onClick={() => move(1)}>
              Next question
            </Button>
          </>
        ) : null}
        {may && !ranOut ? (
          <Button variant="primary" icon={<Send size={20} />} aria-haspopup="dialog" onClick={() => setAsking(true)}>
            {handLabel}
          </Button>
        ) : null}
      </div>
    ),
    // The lesson's buttons, at the top: the strip below has the work's own, and no room for more.
    banner: classId ? (
      <div
        role="group"
        aria-label="Your lesson"
        className="flex min-w-0 flex-wrap items-center justify-center gap-(--mc-size-gap)"
      >
        {stepped ? (
          <Button
            className="max-w-full whitespace-normal"
            icon={<MonitorPlay size={20} />}
            onClick={() => studentRooms.lookAgain()}
          >
            {SEE_SHOWN}
          </Button>
        ) : null}
        {isPaused ? null : <QuestionButton />}
        <StuckButtons />
      </div>
    ) : null,
    menuItems: [
      { label: "My work", icon: <ClipboardList size={20} />, onSelect: () => window.location.assign("/join") },
    ],
  };

  if (viewing) return <ShownBoard studentId={studentId} />;
  return (
    <>
      <App workspace={open.board.workspace} keeper={keeper} />
      <Dialog
        open={asking}
        title="Hand in now?"
        onClose={() => !handing && setAsking(false)}
        footer={
          <>
            <Button onClick={() => setAsking(false)} disabled={handing}>
              Not yet
            </Button>
            <Button variant="primary" onClick={() => void hand()} disabled={handing}>
              {handing ? "Handing in…" : "Yes, hand in"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <p className="m-0">{locks ? "You can't change it after." : "You can still change it after."}</p>
          <p className={`m-0 ${WRAP}`}>{view.title}</p>
        </div>
      </Dialog>
    </>
  );
}

export function WorkBoard({
  studentId,
  workId,
  onClass,
}: {
  studentId: string;
  workId: string;
  /** Told whose class the work is, once it is open (undefined: a copy kept by an older version doesn't say). */
  onClass(classId: string | undefined): void;
}) {
  useApplySettings(useResolvedSettings());
  const { open, failure, retry } = useWork(studentId, workId);
  useEffect(() => watchSignedIn(), []);
  const ready = Boolean(open);
  const classId = open?.state().view.classId;
  useEffect(() => {
    if (ready) onClass(classId);
  }, [ready, classId, onClass]);
  if (open) return <Kept open={open} studentId={studentId} />;
  return (
    <main className="flex min-h-dvh flex-col items-start gap-(--mc-size-gap) bg-bg p-4 font-sans text-(length:--mc-text-base) leading-(--mc-leading) text-fg">
      <Screen heading={failure ? "This work couldn't be opened" : "Opening your work…"}>
        <Problem failure={failure} onRetry={failure ? retry : undefined} />
        <Go to={{ name: "join" }}>My work</Go>
      </Screen>
      <LiveRegions />
    </main>
  );
}
