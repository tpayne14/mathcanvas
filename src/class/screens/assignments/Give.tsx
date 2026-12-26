/**
 * Giving it out: to a class or some of its students, with a due date, who answers fewer questions, and a look at what a
 * student will see. Nothing is given until this device's work is all saved online.
 */
import { useState } from "react";
import { useStore } from "zustand";
import type { MeBody } from "../../../../shared/auth";
import type { ClassBody, StudentBody } from "../../../../shared/classes";
import type { Question } from "../../../../shared/questions";
import { Button, Dialog, ToggleButton } from "../../../ui/base";
import { announce } from "../../../a11y/announcer";
import { everyOther, leaveOut, notReady, previewFor, type NotReady } from "../../logic/assignments/give";
import type { OpenAssignment } from "../../logic/assignments/open";
import { dateOf, endOf } from "../../logic/assignments/dates";
import { api } from "../../logic/endpoints";
import { may } from "../../logic/permissions";
import { createQuestionSet } from "../../logic/questions/set";
import { navigate } from "../../logic/router";
import { useAction, useLoad } from "../hooks";
import { ReadOnly, ReadOnlyNotice } from "../keeping/readOnly";
import { useReadOnly } from "../keeping/useReadOnly";
import { setNotice } from "../notice";
import { QuestionContent } from "../questions/QuestionCard";
import { CHECK, CHECKBOX, Problem, Select, WRAP } from "../ui";
import { DateField } from "./DateField";

const WHY: Record<NotReady, string> = {
  "no-questions": "Add a question first.",
  clash: "Something was changed in two places. Choose which to keep, above.",
  unplaced: "A question has no box on the board. Put it on the board or delete it, above.",
  "empty-box": "A box has no question. Remove it, above.",
  "missing-key": "A question has no right answer. Edit it.",
  "questions-not-saved": "The questions aren't saved online yet.",
  "board-not-saved": "The board isn't saved online yet.",
};

const CARD =
  "flex flex-col items-start gap-(--mc-size-gap) rounded-(--mc-radius) border-(length:--mc-border-width) border-solid border-line p-2";

/** Questions as one student might see them: no key is here to show. */
function Example({ questions, showPoints }: { questions: Question[]; showPoints: boolean }) {
  const [set] = useState(() => createQuestionSet({ mode: "answer", questions, showPoints }));
  return (
    <ol className="m-0 flex list-none flex-col gap-4 p-0">
      {questions.map((q, i) => (
        <li key={q.id} className={CARD}>
          <h3 className="m-0 text-(length:--mc-text-base)">Question {i + 1}</h3>
          <QuestionContent set={set} id={q.id} name={`Question ${i + 1}`} />
        </li>
      ))}
    </ol>
  );
}

const hash = (text: string) => [...text].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);

export function Give({ me, open }: { me: MeBody; open: OpenAssignment }) {
  const saved = open.state().saved;
  const content = saved.mine;
  useStore(open.board.workspace.store, (s) => s.doc);
  const classes = useLoad<ClassBody[]>("classes", async () =>
    (await api.classes()).classes.filter(
      (c) => c.organizationId === saved.organizationId && c.status === "active" && may(c).change,
    ),
  );
  const [classId, setClassId] = useState("");
  const chosenClass = classes.data?.find((c) => c.id === classId) ?? classes.data?.[0];
  const students = useLoad<StudentBody[]>(chosenClass?.id ?? "", async () =>
    chosenClass ? (await api.students(chosenClass.id)).students : [],
  );
  const supports = useLoad<string[]>(`supports:${students.data?.map((s) => s.id).join()}`, async () => {
    const found = await Promise.all(
      (students.data ?? []).map(async (s) => ((await api.profile(s.id)).fewerQuestions ? s.id : null)),
    );
    return found.filter((id): id is string => id !== null);
  });
  const [who, setWho] = useState<"all" | "some">("all");
  const [some, setSome] = useState<string[]>([]);
  const [due, setDue] = useState(() => dateOf(content.settings.due));
  const [chosen, setChosen] = useState<Record<string, string[]>>({});
  const [added, setAdded] = useState("");
  const [preview, setPreview] = useState<string | null>(null);
  const [why, setWhy] = useState<NotReady[]>([]);
  const action = useAction();

  const all = students.data ?? [];
  const going = who === "all" ? all : all.filter((s) => some.includes(s.id));
  const profiled = new Set(supports.data ?? []);
  const questions = content.order.flatMap((id) => content.items[id]?.question ?? []);
  const fewer = going.filter((s) => profiled.has(s.id) || chosen[s.id]);
  const leftFor = (studentId: string) => leaveOut([studentId], profiled, chosen, questions)[studentId] ?? [];

  const give = () =>
    void action.run(async () => {
      setWhy([]);
      await open.flush();
      await open.board.sync.send();
      const problems = notReady(open.state().saved.mine, open.audit(), open.state(), open.board.sync.status());
      if (problems.length) {
        setWhy(problems);
        announce(`Not given yet. ${WHY[problems[0]!]}`, "assertive");
        return;
      }
      const made = await api.give(me.user.id, saved.id, {
        classId: chosenClass!.id,
        ...(who === "some" && { studentIds: going.map((s) => s.id) }),
        leaveOut: leaveOut(
          going.map((s) => s.id),
          profiled,
          chosen,
          questions,
        ),
        due: endOf(due),
      });
      setNotice(`Given to ${made.students} ${made.students === 1 ? "student" : "students"} in ${chosenClass!.name}`);
      navigate({ name: "work", classId: chosenClass!.id });
    });

  if (classes.data && !classes.data.length)
    return <p>You have no class to give it to yet. Make one under Classes, and add its students.</p>;
  if (!classes.data) return <Problem failure={classes.failure} onRetry={() => void classes.reload()} />;
  return (
    <ReadOnly organizationId={chosenClass!.organizationId}>
      <div className="flex flex-col gap-4">
        <ReadOnlyNotice c={chosenClass!} />
        <div className={CARD}>
          <Select
            label="Class"
            value={chosenClass!.id}
            onChange={(id) => {
              setClassId(id);
              setSome([]);
              setChosen({});
            }}
            options={classes.data.map((c) => ({ value: c.id, label: c.name }))}
          />
          <Select
            label="To"
            value={who}
            onChange={(value) => setWho(value as "all" | "some")}
            options={[
              { value: "all", label: "The whole class" },
              { value: "some", label: "Some students" },
            ]}
          />
          {who === "some" ? (
            <fieldset className="m-0 flex flex-col gap-1 border-0 p-0">
              <legend className="p-0 font-bold">Students</legend>
              {all.map((s) => (
                <label key={s.id} className={CHECK}>
                  <input
                    type="checkbox"
                    className={CHECKBOX}
                    checked={some.includes(s.id)}
                    onChange={(e) => setSome(e.target.checked ? [...some, s.id] : some.filter((id) => id !== s.id))}
                  />
                  <span className={WRAP}>{s.name}</span>
                </label>
              ))}
            </fieldset>
          ) : null}
          <DateField label="Due date" value={due} onChange={setDue} />
        </div>
        <div className={CARD}>
          <h2 className="m-0 text-(length:--mc-text-lg)">
            Fewer questions: {fewer.length} {fewer.length === 1 ? "student" : "students"}
          </h2>
          <p className="m-0">Untick the questions to leave out. A new student starts with every other one.</p>
          {fewer.map((s) => {
            const left = chosen[s.id] ?? (profiled.has(s.id) ? everyOther(questions) : []);
            return (
              <fieldset key={s.id} className="m-0 flex flex-col gap-1 border-0 p-0">
                <legend className={`p-0 font-bold ${WRAP}`}>{s.name} answers</legend>
                <div className="flex flex-wrap gap-(--mc-size-gap)">
                  {questions.map((q, i) => {
                    const on = !left.includes(q.id);
                    return (
                      <ToggleButton
                        key={q.id}
                        pressed={on}
                        aria-label={`Question ${i + 1} for ${s.name}`}
                        onPressedChange={() =>
                          setChosen({ ...chosen, [s.id]: on ? [...left, q.id] : left.filter((id) => id !== q.id) })
                        }
                      >
                        <span aria-hidden="true">{on ? "✓ " : "○ "}</span>Question {i + 1}
                      </ToggleButton>
                    );
                  })}
                </div>
              </fieldset>
            );
          })}
          <Select
            label="Give another student fewer"
            value={added}
            onChange={(id) => {
              setAdded("");
              if (id) setChosen({ ...chosen, [id]: everyOther(questions) });
            }}
            options={[
              { value: "", label: "Choose a student" },
              ...going.filter((s) => !fewer.includes(s)).map((s) => ({ value: s.id, label: s.name })),
            ]}
          />
        </div>
        <Button className="self-start" aria-haspopup="dialog" onClick={() => setPreview(going[0]?.id ?? "")}>
          See what a student will see
        </Button>
        {why.length ? (
          <div role="alert" className="rounded-(--mc-radius) bg-warn-bg p-3">
            <p className="m-0 font-bold">Not given yet.</p>
            <ul>
              {why.map((reason) => (
                <li key={reason}>{WHY[reason]}</li>
              ))}
            </ul>
          </div>
        ) : null}
        <Problem failure={action.failure} />
        <GiveButton
          disabled={action.busy || !going.length || !supports.data}
          onClick={() => !action.busy && going.length && supports.data && give()}
        />
        {preview !== null ? (
          <Dialog
            open
            title="What a student will see"
            onClose={() => setPreview(null)}
            bodyClassName="my-(--mc-size-gap)"
          >
            <div className="flex flex-col gap-(--mc-size-gap)">
              {going.length > 1 ? (
                <Select
                  label="Student"
                  value={preview}
                  onChange={setPreview}
                  options={going.map((s) => ({ value: s.id, label: s.name }))}
                />
              ) : null}
              <p className="m-0">
                An example. Made-up numbers and any shuffled order are drawn when you give it. Students also see the
                board.
              </p>
              <Example
                key={preview}
                questions={previewFor(content, hash(preview), leftFor(preview))}
                showPoints={content.settings.points}
              />
            </div>
          </Dialog>
        ) : null}
      </div>
    </ReadOnly>
  );
}

/** Switched off for a class of a school with no live license (the notice above says why). */
function GiveButton({ disabled, onClick }: { disabled: boolean; onClick(): void }) {
  const { off } = useReadOnly();
  return (
    <Button className="self-start" variant="primary" aria-disabled={disabled} onClick={onClick} {...off}>
      Give assignment
    </Button>
  );
}
