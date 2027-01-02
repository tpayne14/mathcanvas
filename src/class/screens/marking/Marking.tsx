/** One student's work, for the teacher: what they answered, what the computer made of it, and the marks to type. */
import { ArrowLeft, ChevronLeft, ChevronRight, History, PenLine, Timer, Undo2 } from "lucide-react";
import { useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { useStore } from "zustand";
import type { MeBody } from "../../../../shared/auth";
import type { ClassBody } from "../../../../shared/classes";
import type { StaffWork } from "../../../../shared/replies";
import { COMMENT_MAX } from "../../../../shared/work";
import { Button, Field, SegmentedControl } from "../../../ui/base";
import { FIELD } from "../../../ui/base/styles";
import { api } from "../../logic/endpoints";
import { hasPoints, offers, pointsMax, WHOLE, type Marking } from "../../logic/marking/editor";
import { hold } from "../../logic/leave";
import { lookSet, openMarking } from "../../logic/marking/open";
import { keepFresh } from "../../logic/marking/watch";
import { shownMark } from "../../logic/marking/grid";
import { loadRound } from "../../logic/marking/round";
import { may } from "../../logic/permissions";
import { useAction, useLoad } from "../hooks";
import { QuestionContent } from "../questions/QuestionCard";
import { TypeIcon } from "../questions/TypeIcon";
import { TYPE_NAMES } from "../questions/words";
import { CARD, Confirm, CONTROL_LINK, Go, Problem, QUIET_LINK, Said, Screen, WRAP } from "../ui";
import { ReadOnly, ReadOnlyNotice } from "../keeping/readOnly";
import { useReadOnly } from "../keeping/useReadOnly";
import { SaveMark } from "./SaveMark";
import { FLAGS, markText, NOT_COUNTED, saveWords, STATUS, teacherMarkWords, typedSaveMark, when } from "./words";

const DONE = [
  { value: "none", label: "No mark" },
  { value: "done", label: "Done" },
  { value: "not-yet", label: "Not yet" },
] as const;
const LABEL = "text-(length:--mc-text-sm) leading-tight font-medium text-fg";

/** Done or not yet, points, and a comment, for one question or for the whole: on one line where it fits. */
function Fields({ marking, id }: { marking: Marking; id: string }) {
  const { work, drafts, problems } = useStore(marking.store);
  const draft = drafts[id]!;
  const { ro, describedBy } = useReadOnly();
  const max = pointsMax(work, id);
  const commentId = useId();
  return (
    <div className="flex w-full flex-wrap items-start tgap-x-4 tgap-y-3">
      <div className="flex flex-col gap-1.5">
        <span aria-hidden="true" className={LABEL}>
          Your mark
        </span>
        <SegmentedControl
          // Its parts are one control (docs/design-system.md, section 5).
          className="seg"
          label="Your mark"
          aria-describedby={describedBy}
          disabled={ro}
          options={DONE}
          value={draft.done === null ? "none" : draft.done ? "done" : "not-yet"}
          onValueChange={(value) => marking.edit(id, { done: value === "none" ? null : value === "done" })}
        />
      </div>
      {hasPoints(work, id) ? (
        <Field
          label={max === null ? "Points for the whole work" : `Points (0 to ${max})`}
          containerClassName={max === null ? "w-full" : "w-32"}
          className="tabular-nums"
          inputMode="decimal"
          autoComplete="off"
          data-text-entry=""
          value={draft.points}
          readOnly={ro}
          aria-describedby={describedBy}
          error={problems.includes(id) ? (max === null ? "Type a number." : `Type a number from 0 to ${max}.`) : ""}
          onChange={(e) => marking.edit(id, { points: e.target.value })}
        />
      ) : null}
      <div className="flex min-w-0 flex-[1_1_11rem] flex-col gap-1.5">
        <label htmlFor={commentId} className={LABEL}>
          Comment
        </label>
        <textarea
          id={commentId}
          data-text-entry=""
          rows={1}
          readOnly={ro}
          aria-describedby={describedBy}
          maxLength={COMMENT_MAX}
          value={draft.comment}
          onChange={(e) => marking.edit(id, { comment: e.target.value })}
          // Grows with what is typed where the browser can, so large text on a narrow screen isn't cut off.
          className={`field-sizing-content min-h-(--mc-size-target) w-full resize-none px-3 py-2 leading-(--mc-leading) ${FIELD}`}
        />
      </div>
    </div>
  );
}

/** For who may look but not mark (a case manager, or a class that has ended). */
function Written({ work, id }: { work: StaffWork; id: string }) {
  const words = teacherMarkWords(work.marks[id]);
  return words ? <p className={`m-0 leading-snug font-medium ${WRAP}`}>{words}</p> : null;
}

/** Answers that don't count, and why (they are kept). */
function NotCounted({ work, id }: { work: StaffWork; id: string }) {
  const counts = new Map<keyof typeof NOT_COUNTED, number>();
  for (const why of Object.values(work.results[id]?.notCounted ?? {})) counts.set(why, (counts.get(why) ?? 0) + 1);
  return [...counts].map(([why, n]) => (
    <p key={why} className="m-0 text-(length:--mc-text-sm) leading-snug text-muted">
      {n === 1 ? "1 answer that doesn't count" : `${n} answers that don't count`}: {n === 1 ? "it" : "they"}{" "}
      {NOT_COUNTED[why]}.
    </p>
  ));
}

function facts(work: StaffWork): string[] {
  const mark = shownMark(work);
  return [
    `Status: ${STATUS[work.status].words}.`,
    work.handedInAt === null ? "" : `Handed in ${when(work.handedInAt)}.`,
    work.returnedAt !== null && work.status === "returned" ? `Sent back to fix ${when(work.returnedAt)}.` : "",
    mark ? `Mark now: ${markText(mark)}.` : "",
    work.late ? "Handed in late." : "",
    work.offline ? `${FLAGS.offline.words}: some of it reached us later.` : "",
    work.afterTime
      ? `Something came after the test's time ran out. It ${work.acceptLate ? "is" : "isn't"} counted.`
      : "",
    work.mark.needsLook ? "Needs a look: the computer couldn't check something." : "",
  ].filter(Boolean);
}

function Marked({
  c,
  classId,
  marking,
  studentName,
  can,
}: {
  c: ClassBody;
  classId: string;
  marking: Marking;
  studentName: string;
  can: ReturnType<typeof may>;
}) {
  const { work, save, problems } = useStore(marking.store);
  // Leaving with marks the server doesn't have asks first (LeaveGuard).
  useEffect(
    () =>
      hold({
        what: () => (marking.store.getState().dirty ? marking.store.getState().drafts : null),
        save: () => marking.save(),
        why: () => {
          const now = marking.store.getState();
          return saveWords(
            now.save,
            now.problems,
            now.work.questions.map((q) => q.id),
          );
        },
        subscribe: (listener) => marking.store.subscribe(listener),
      }),
    [marking],
  );
  const set = useMemo(() => lookSet(work), [work]);
  const offered = offers(work, { mark: can.mark, change: can.mark });
  const [asking, setAsking] = useState<"back" | "late" | null>(null);
  const [said, setSaid] = useState("");
  const action = useAction();
  const { off } = useReadOnly();
  useEffect(() => () => marking.stop(), [marking]);
  useEffect(() => keepFresh(() => marking.refresh()), [marking]);
  const close = () => {
    setAsking(null);
    action.clear();
  };
  const ask = (what: "back" | "late") => {
    setSaid("");
    setAsking(what);
  };
  const savedLine = saveWords(
    save,
    problems,
    work.questions.map((q) => q.id),
  );
  const part = (id: string) => (offered.mark ? <Fields marking={marking} id={id} /> : <Written work={work} id={id} />);
  return (
    <Screen heading={studentName} page={work.title} actions={<Others classId={classId} work={work} />}>
      <ReadOnlyNotice c={c} />
      <div className="mb-1 flex flex-wrap items-center justify-between tgap-x-4 tgap-y-2">
        <Go to={{ name: "work", classId }} className={`-ms-[min(1rem,4vw)] ${QUIET_LINK}`}>
          <ArrowLeft size={18} aria-hidden="true" className="rtl:-scale-x-100" />
          Back to the class's work
        </Go>
        <span className="flex flex-wrap tgap-2">
          <Go to={{ name: "work-board", classId, workId: work.id }} className={CONTROL_LINK}>
            <PenLine size={18} aria-hidden="true" />
            Open their board
          </Go>
          <Go to={{ name: "work-replay", classId, workId: work.id }} className={CONTROL_LINK}>
            <History size={18} aria-hidden="true" />
            Replay their work
          </Go>
        </span>
      </div>
      {/* The questions, and what is about all of them beside them, in sight all the way down. On a narrow screen that comes
          after them, and the quiet mark has a column of its own, so it stays in sight and lies over nothing. */}
      <div
        className={`grid items-start tgap-4 lg:grid-cols-[minmax(0,1fr)_19rem] ${offered.mark ? "max-lg:grid-cols-[minmax(0,1fr)_auto]" : "max-lg:grid-cols-1"}`}
      >
        <div className="flex min-w-0 flex-col tgap-3">
          {work.questions.map((q, i) => (
            <section key={q.id} aria-label={`Question ${i + 1}`} className={`flex flex-col tgap-3 ${CARD}`}>
              <div className="flex items-center gap-3">
                <TypeIcon type={q.type} tile />
                <h2 className="m-0 text-(length:--mc-text-base) leading-snug font-semibold">
                  Question {i + 1}
                  <span className="font-normal text-muted"> · {TYPE_NAMES[q.type]}</span>
                </h2>
              </div>
              <QuestionContent set={set} id={q.id} name={`Question ${i + 1}`} theirs />
              <NotCounted work={work} id={q.id} />
              <div className="border-0 border-t border-solid border-line pt-3 empty:hidden">{part(q.id)}</div>
            </section>
          ))}
        </div>
        {offered.mark ? (
          <div className="sticky top-2 z-1 shrink-0 self-start lg:top-22 lg:col-start-2 lg:row-start-1 lg:me-2 lg:justify-self-end">
            <SaveMark state={typedSaveMark(save.kind)} trouble={savedLine} />
          </div>
        ) : null}
        <section
          aria-label="The whole work"
          className={`flex flex-col tgap-4 max-lg:col-start-1 lg:sticky lg:top-20 lg:col-start-2 lg:row-start-1 ${CARD}`}
        >
          <div className="lg:pe-10">
            <h2 className="m-0 text-(length:--mc-text-lg) leading-snug font-semibold">The whole work</h2>
            <p className={`m-0 mt-0.5 text-muted ${WRAP}`}>{work.title}</p>
          </div>
          <ul
            className="m-0 flex list-none flex-col gap-1 p-0 text-(length:--mc-text-sm) leading-snug"
            aria-label="About this work"
          >
            {facts(work).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          {part(WHOLE)}
          {offered.mark ? null : <p className="m-0 text-muted">You can look at this work, not mark it.</p>}
          {offered.mark ? (
            <div className="flex flex-wrap items-center tgap-x-3 tgap-y-2">
              {/* Not read out at each save: SaveMark says when something is wrong, and when it is right again. */}
              <p
                role="status"
                aria-live="off"
                className={`m-0 text-(length:--mc-text-sm) leading-snug ${typedSaveMark(save.kind) === "unsaved" ? "font-medium text-danger" : "text-muted"}`}
              >
                {savedLine}
              </p>
              {save.kind === "signed_out" || save.kind === "refused" ? (
                <Button onClick={() => void marking.save()}>Try again</Button>
              ) : null}
            </div>
          ) : null}
          <Said>{said}</Said>
          {offered.sendBack ? (
            <Button icon={<Undo2 size={18} />} onClick={() => ask("back")} {...off}>
              Send back to fix
            </Button>
          ) : null}
          {offered.late ? (
            <Button icon={<Timer size={18} />} onClick={() => ask("late")} {...off}>
              {offered.late === "count" ? "Count what came after the time" : "Stop counting what came late"}
            </Button>
          ) : null}
        </section>
      </div>
      {asking === "back" ? (
        <Confirm
          heading="Send it back to fix?"
          confirm="Send back"
          keep="Not yet"
          busy={action.busy}
          failure={action.failure === "conflict" ? null : action.failure}
          onClose={close}
          onConfirm={() =>
            void action.run(async () => {
              await marking.sendBack();
              setSaid("Sent back to fix.");
              setAsking(null);
            })
          }
        >
          <p className={WRAP}>
            {studentName} can change it and hand it in again. Your marks and comments are saved first.
          </p>
          {action.failure === "conflict" ? (
            <p role="alert">It isn't handed in any more, so it can't be sent back. Close this and look again.</p>
          ) : null}
        </Confirm>
      ) : null}
      {asking === "late" ? (
        <Confirm
          heading={offered.late === "stop" ? "Stop counting it?" : "Count what came after the time?"}
          confirm={offered.late === "stop" ? "Stop counting" : "Count it"}
          keep="Not now"
          busy={action.busy}
          failure={action.failure}
          onClose={close}
          onConfirm={() =>
            void action.run(async () => {
              const accept = offered.late !== "stop";
              await marking.acceptLate(accept);
              setSaid(accept ? "Counted." : "No longer counted.");
              setAsking(null);
            })
          }
        >
          <p>
            For a student who lost the internet: answers that arrived after the test's time are{" "}
            {offered.late === "stop" ? "no longer counted" : "checked and counted like the others"}.
          </p>
        </Confirm>
      ) : null}
    </Screen>
  );
}

/** From one student's work to the next one's, in the order of the grid. What is typed is saved on the way (LeaveGuard). */
function Others({ classId, work }: { classId: string; work: StaffWork }) {
  const { data: round } = useLoad(`round:${work.id}`, () => loadRound(api, classId, work));
  if (!round) return null;
  const { at, all } = round;
  const step = (by: -1 | 1, label: string, icon: ReactNode) => {
    const to = all[at + by];
    return to ? (
      <Go to={{ name: "marking", classId, workId: to.workId }} className={CONTROL_LINK}>
        {by < 0 ? icon : null}
        <span className="sr-only">{label}: </span>
        {to.name}
        {by > 0 ? icon : null}
      </Go>
    ) : null;
  };
  return (
    <nav aria-label="Students with this work" className="flex flex-wrap items-center tgap-2">
      <span className="px-2 text-(length:--mc-text-sm) text-muted tabular-nums">
        {at + 1} of {all.length}
      </span>
      {step(-1, "Student before", <ChevronLeft size={18} aria-hidden="true" className="rtl:-scale-x-100" />)}
      {step(1, "Next student", <ChevronRight size={18} aria-hidden="true" className="rtl:-scale-x-100" />)}
    </nav>
  );
}

export function MarkingPage({ me, classId, workId }: { me: MeBody; classId: string; workId: string }) {
  const { data, failure, reload } = useLoad(`${classId}/${workId}`, () => openMarking(me.user.id, classId, workId));
  if (!data)
    return (
      <Screen heading={failure ? "This work couldn't be opened" : null}>
        <Problem failure={failure} onRetry={() => void reload()} />
        <Go to={{ name: "work", classId }}>Back to the class's work</Go>
      </Screen>
    );
  return (
    <ReadOnly organizationId={data.c.organizationId}>
      <Marked
        key={data.marking.store.getState().work.id}
        c={data.c}
        classId={classId}
        marking={data.marking}
        studentName={data.studentName}
        can={may(data.c)}
      />
    </ReadOnly>
  );
}
