/** One student's work, for the teacher: what they answered, what the computer made of it, and the marks to type. */
import { useEffect, useId, useMemo, useState } from "react";
import { useStore } from "zustand";
import type { MeBody } from "../../../../shared/auth";
import type { ClassBody } from "../../../../shared/classes";
import type { StaffWork } from "../../../../shared/replies";
import { COMMENT_MAX } from "../../../../shared/work";
import { Button, Field } from "../../../ui/base";
import { FIELD_LOOK } from "../../../ui/fields";
import { hasPoints, offers, pointsMax, WHOLE, type Marking } from "../../logic/marking/editor";
import { hold } from "../../logic/leave";
import { lookSet, openMarking } from "../../logic/marking/open";
import { keepFresh } from "../../logic/marking/watch";
import { shownMark } from "../../logic/marking/grid";
import { may } from "../../logic/permissions";
import { useAction, useLoad } from "../hooks";
import { QuestionContent } from "../questions/QuestionCard";
import { CHECK, CHECKBOX, Confirm, Go, Problem, Screen, STACK, WRAP } from "../ui";
import { ReadOnly, ReadOnlyNotice } from "../keeping/readOnly";
import { useReadOnly } from "../keeping/useReadOnly";
import { SaveMark } from "./SaveMark";
import { FLAGS, markText, NOT_COUNTED, saveWords, STATUS, teacherMarkWords, typedSaveMark, when } from "./words";

const DONE: [value: boolean | null, words: string][] = [
  [null, "No mark"],
  [true, "Done"],
  [false, "Not yet"],
];

/** Done or not yet, points, and a comment, for one question or for the whole. */
function Fields({ marking, id }: { marking: Marking; id: string }) {
  const { work, drafts, problems } = useStore(marking.store);
  const draft = drafts[id]!;
  const group = useId();
  const { ro, describedBy } = useReadOnly();
  const max = pointsMax(work, id);
  return (
    <div className="flex w-full flex-col items-start gap-(--mc-size-gap)">
      <fieldset
        disabled={ro}
        aria-describedby={describedBy}
        className="m-0 flex flex-wrap items-center gap-(--mc-size-gap) border-0 p-0"
      >
        <legend className="mb-1 p-0">Your mark</legend>
        {DONE.map(([value, words]) => (
          <label key={words} className={CHECK}>
            <input
              type="radio"
              name={group}
              className={CHECKBOX}
              checked={draft.done === value}
              onChange={() => marking.edit(id, { done: value })}
            />
            {words}
          </label>
        ))}
      </fieldset>
      {hasPoints(work, id) ? (
        <Field
          label={max === null ? "Points for the whole work" : `Points (0 to ${max})`}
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
      <label className="flex w-full flex-col gap-1">
        <span>Comment</span>
        <textarea
          data-text-entry=""
          rows={2}
          readOnly={ro}
          aria-describedby={describedBy}
          maxLength={COMMENT_MAX}
          value={draft.comment}
          onChange={(e) => marking.edit(id, { comment: e.target.value })}
          // Grows with what is typed where the browser can, so large text on a narrow screen isn't cut off.
          className={`min-h-[calc(2lh+1rem)] w-full px-3 py-2 [field-sizing:content] ${FIELD_LOOK}`}
        />
      </label>
    </div>
  );
}

/** For who may look but not mark (a case manager, or a class that has ended). */
function Written({ work, id }: { work: StaffWork; id: string }) {
  const words = teacherMarkWords(work.marks[id]);
  return words ? <p className={`m-0 ${WRAP}`}>{words}</p> : null;
}

/** Answers that don't count, and why (they are kept). */
function NotCounted({ work, id }: { work: StaffWork; id: string }) {
  const counts = new Map<keyof typeof NOT_COUNTED, number>();
  for (const why of Object.values(work.results[id]?.notCounted ?? {})) counts.set(why, (counts.get(why) ?? 0) + 1);
  return [...counts].map(([why, n]) => (
    <p key={why} className="m-0 text-muted">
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
  const offered = offers(work, can);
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
  const page = (
    <Screen heading={studentName} page={work.title}>
      <ReadOnlyNotice c={c} />
      <p className={`m-0 font-bold ${WRAP}`}>{work.title}</p>
      <ul className="m-0 flex list-none flex-col gap-1 p-0" aria-label="About this work">
        {facts(work).map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <Go to={{ name: "work-board", classId, workId: work.id }}>Open their board</Go>
      <Go to={{ name: "work-replay", classId, workId: work.id }}>Replay their work</Go>
      {work.questions.map((q, i) => (
        <section
          key={q.id}
          aria-label={`Question ${i + 1}`}
          className="flex flex-col items-start gap-(--mc-size-gap) rounded-(--mc-radius) border-(length:--mc-border-width) border-solid border-line p-3"
        >
          <h2 className="m-0 text-(length:--mc-text-lg)">Question {i + 1}</h2>
          <QuestionContent set={set} id={q.id} name={`Question ${i + 1}`} theirs />
          <NotCounted work={work} id={q.id} />
          {part(q.id)}
        </section>
      ))}
      <section aria-label="The whole work" className={STACK}>
        <h2 className="m-0 text-(length:--mc-text-lg)">The whole work</h2>
        {part(WHOLE)}
      </section>
      {offered.mark ? (
        <div className="flex flex-wrap items-center gap-(--mc-size-gap)">
          {/* Not read out at each save: SaveMark says when something is wrong, and when it is right again. */}
          <p role="status" aria-live="off" className="m-0 font-bold">
            {savedLine}
          </p>
          {save.kind === "signed_out" || save.kind === "refused" ? (
            <Button onClick={() => void marking.save()}>Try again</Button>
          ) : null}
        </div>
      ) : (
        <p className="m-0">You can look at this work, not mark it.</p>
      )}
      <p role="status" className="m-0 font-bold">
        {said}
      </p>
      {offered.sendBack ? (
        <Button onClick={() => ask("back")} {...off}>
          Send back to fix
        </Button>
      ) : null}
      {offered.late ? (
        <Button onClick={() => ask("late")} {...off}>
          {offered.late === "count" ? "Count what came after the time" : "Stop counting what came late"}
        </Button>
      ) : null}
      <Go to={{ name: "work", classId }}>Back to the class's work</Go>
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
  if (!offered.mark) return page;
  // The quiet mark has a column of its own, so it stays on screen at any scroll and lies over nothing.
  return (
    <div className="flex items-start gap-(--mc-size-gap)">
      <div className="min-w-0 flex-1">{page}</div>
      <div className="sticky top-2 shrink-0">
        <SaveMark state={typedSaveMark(save.kind)} trouble={savedLine} />
      </div>
    </div>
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
