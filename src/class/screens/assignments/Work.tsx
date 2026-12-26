/** A class's Work tab: the grid of marks, then what was given and what can still be done about it. */
import { useEffect, useState } from "react";
import type { MeBody } from "../../../../shared/auth";
import type { ClassBody } from "../../../../shared/classes";
import type { Question } from "../../../../shared/questions";
import type { GivenDetail, GivenSummary } from "../../../../shared/replies";
import { announce } from "../../../a11y/announcer";
import { Button, Dialog, Switch } from "../../../ui/base";
import { dateOf, endOf } from "../../logic/assignments/dates";
import { api } from "../../logic/endpoints";
import { may } from "../../logic/permissions";
import { watchGrid } from "../../logic/marking/watch";
import { createQuestionSet } from "../../logic/questions/set";
import { useAction, useLoad } from "../hooks";
import { Grid } from "../marking/Grid";
import { useReadOnly } from "../keeping/useReadOnly";
import { Editor } from "../questions/Editor";
import { CHECK, CHECKBOX, Confirm, Go, LIST, Problem, ROW, WRAP } from "../ui";
import { dayOf } from "../words";
import { DateField } from "./DateField";

type Open =
  | { what: "menu" | "due" | "back"; given: GivenSummary }
  | { what: "release" | "add" | "correct"; given: GivenSummary; detail: GivenDetail }
  | {
      what: "fix";
      given: GivenSummary;
      detail: GivenDetail;
      question: Question;
      set: ReturnType<typeof createQuestionSet>;
    };

const state = (given: GivenSummary) =>
  [
    given.due === null ? "No due date" : `Due ${dayOf(given.due)}`,
    given.test ? "Test" : "",
    given.releasedAt === null ? "" : "Answers released",
  ]
    .filter(Boolean)
    .join(". ");

function DueDialog({
  given,
  detail,
  onSave,
  onClose,
  busy,
  failure,
}: {
  given: GivenSummary;
  detail: boolean;
  onSave(due: number | null, lock: boolean): void;
  onClose(): void;
  busy: boolean;
  failure: Parameters<typeof Problem>[0]["failure"];
}) {
  const [due, setDue] = useState(dateOf(given.due));
  const [lock, setLock] = useState(detail);
  return (
    <Dialog
      open
      title="Due date and lock"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" aria-disabled={busy} onClick={() => !busy && onSave(endOf(due), lock)}>
            Save
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-(--mc-size-gap)">
        <DateField label="Due date" value={due} onChange={setDue} />
        <Switch label="Lock after the due date" checked={lock} onCheckedChange={setLock} />
        <Problem failure={failure} />
      </div>
    </Dialog>
  );
}

function AddDialog({
  detail,
  classId,
  onAdd,
  onClose,
  busy,
  failure,
}: {
  detail: GivenDetail;
  classId: string;
  onAdd(ids: string[]): void;
  onClose(): void;
  busy: boolean;
  failure: Parameters<typeof Problem>[0]["failure"];
}) {
  const roster = useLoad(classId, () => api.students(classId));
  const [ids, setIds] = useState<string[]>([]);
  const without = roster.data?.students.filter((s) => !detail.students.some((d) => d.studentId === s.id)) ?? [];
  return (
    <Dialog
      open
      title="Add students"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            aria-disabled={busy || !ids.length}
            onClick={() => !busy && ids.length && onAdd(ids)}
          >
            Give it to them
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-1">
        {roster.data && !without.length ? <p className="m-0">Everyone in the class has it.</p> : null}
        {without.map((s) => (
          <label key={s.id} className={CHECK}>
            <input
              type="checkbox"
              className={CHECKBOX}
              checked={ids.includes(s.id)}
              onChange={(e) => setIds(e.target.checked ? [...ids, s.id] : ids.filter((id) => id !== s.id))}
            />
            <span className={WRAP}>{s.name}</span>
          </label>
        ))}
        <Problem failure={roster.failure ?? failure} />
      </div>
    </Dialog>
  );
}

export function Work({ me, c }: { me: MeBody; c: ClassBody }) {
  const userId = me.user.id;
  const { data, failure, reload } = useLoad(c.id, () => api.given(c.id));
  const [open, setOpen] = useState<Open | null>(null);
  const [notice, setNotice] = useState("");
  const [locks, setLocks] = useState(false);
  const action = useAction();
  const { off } = useReadOnly();
  const [watch] = useState(() =>
    watchGrid({ students: () => api.students(c.id), given: () => api.given(c.id), detail: api.givenDetail }),
  );
  useEffect(() => watch.start(), [watch]);
  const close = () => {
    setOpen(null);
    action.clear();
  };
  const done = (said: string) => {
    close();
    setNotice(said);
    announce(said);
    void reload();
    void watch.reload();
  };
  const withDetail = (given: GivenSummary, what: "release" | "add" | "correct") =>
    void action.run(async () => setOpen({ what, given, detail: await api.givenDetail(given.id) }));
  const manage = may(c).change;
  const given = open?.given;
  return (
    <div className="flex flex-col gap-3">
      {notice ? (
        <p role="note" className="m-0 rounded-(--mc-radius) bg-ok-bg p-3 font-bold">
          {notice}
        </p>
      ) : null}
      <Problem failure={failure ?? (open ? null : action.failure)} onRetry={() => void reload()} />
      {data && !data.given.length ? <p>Nothing has been given to this class yet.</p> : null}
      {manage ? (
        <p className="m-0">
          <Go to={{ name: "assignments" }}>Your assignments</Go>
        </p>
      ) : null}
      <Grid classId={c.id} watch={watch} />
      <ul className={LIST} aria-label="Given to this class">
        {data?.given.map((g) => (
          <li key={g.id} className={ROW}>
            <span className={`font-bold ${WRAP}`}>{g.title}</span>
            <span className={`text-muted ${WRAP}`}>{state(g)}</span>
            {manage ? (
              <Button aria-haspopup="dialog" onClick={() => setOpen({ what: "menu", given: g })}>
                Options<span className="sr-only"> for {g.title}</span>
              </Button>
            ) : null}
          </li>
        ))}
      </ul>

      {open?.what === "menu" && given ? (
        <Dialog open title="Given work" onClose={close}>
          <div className="flex flex-col items-start gap-(--mc-size-gap)">
            <p className={`m-0 font-bold ${WRAP}`}>{given.title}</p>
            <Button
              onClick={() =>
                void action.run(async () => {
                  setLocks((await api.givenDetail(given.id)).settings.lockAfterDue);
                  setOpen({ what: "due", given });
                })
              }
              {...off}
            >
              Change due date or lock
            </Button>
            {given.releasedAt === null ? (
              <Button onClick={() => withDetail(given, "release")} {...off}>
                Release the answers
              </Button>
            ) : null}
            <Button onClick={() => withDetail(given, "correct")} {...off}>
              Correct a question
            </Button>
            <Button onClick={() => withDetail(given, "add")} {...off}>
              Add students
            </Button>
            <Button variant="danger" onClick={() => setOpen({ what: "back", given })}>
              Take it back
            </Button>
            <Problem failure={action.failure} />
          </div>
        </Dialog>
      ) : null}
      {open?.what === "due" && given ? (
        <DueDialog
          given={given}
          detail={locks}
          busy={action.busy}
          failure={action.failure}
          onClose={close}
          onSave={(due, lockAfterDue) =>
            void action.run(async () => {
              await api.changeGiven(userId, given.id, { due, lockAfterDue });
              done("Due date saved");
            })
          }
        />
      ) : null}
      {open?.what === "release" ? (
        <Confirm
          heading="Release the answers?"
          confirm="Release"
          keep="Not yet"
          busy={action.busy}
          failure={action.failure}
          onClose={close}
          onConfirm={() =>
            void action.run(async () => {
              await api.changeGiven(userId, open.given.id, { released: true });
              done("Answers released");
            })
          }
        >
          <p>
            The answers show to a student once they have handed in{open.given.test ? " or their time has run out" : ""}.
          </p>
          <p>
            {open.detail.students.filter((s) => s.status === "handed_in").length} of {open.detail.students.length} have
            handed in now. The others see them after they do.
          </p>
          <p>This can't be taken back.</p>
        </Confirm>
      ) : null}
      {open?.what === "add" ? (
        <AddDialog
          detail={open.detail}
          classId={c.id}
          busy={action.busy}
          failure={action.failure}
          onClose={close}
          onAdd={(ids) =>
            void action.run(async () => {
              await api.addToGiven(userId, open.given.id, ids, {});
              done(`Given to ${ids.length} more`);
            })
          }
        />
      ) : null}
      {open?.what === "correct" ? (
        <Dialog open title="Correct a question" onClose={close}>
          <div className="flex flex-col items-start gap-(--mc-size-gap)">
            <p className="m-0">Answers already handed in are checked again. Marks you typed stay.</p>
            {open.detail.questions.map((question, i) => (
              <Button
                key={question.id}
                aria-label={`Correct question ${i + 1}: ${question.prompt}`}
                onClick={() =>
                  void action.run(async () => {
                    const keys = await api.givenKeys(open.given.id, open.detail.questions);
                    const set = createQuestionSet({ mode: "make", questions: open.detail.questions, keys });
                    setOpen({ what: "fix", given: open.given, detail: open.detail, question, set });
                  })
                }
              >
                Question {i + 1}
              </Button>
            ))}
            <Problem failure={action.failure} />
          </div>
        </Dialog>
      ) : null}
      {open?.what === "fix" ? (
        <Editor
          set={open.set}
          id={open.question.id}
          name="Correction"
          onClose={close}
          onSave={(question, key) => {
            void action.run(async () => {
              await api.correctGiven(userId, open.given.id, [question], key ? { [question.id]: key } : {});
              done("Correction sent");
            });
            return true;
          }}
        />
      ) : null}
      {open?.what === "fix" ? <Problem failure={action.failure} /> : null}
      {open?.what === "back" ? (
        <Confirm
          heading="Take it back?"
          confirm="Take it back"
          busy={action.busy}
          failure={action.failure}
          onClose={close}
          onConfirm={() =>
            void action.run(async () => {
              await api.takeBack(userId, open.given.id);
              done("Taken back");
            })
          }
        >
          <p className={WRAP}>
            <b>{open.given.title}</b> is removed from this class, and every student's work on it goes too. It can't be
            brought back.
          </p>
        </Confirm>
      ) : null}
    </div>
  );
}
