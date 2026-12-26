/** The questions linked to a goal, and linking more from what this class was given. */
import { useState } from "react";
import { announce } from "../../../a11y/announcer";
import { Button, Dialog } from "../../../ui/base";
import { loadGivenTo, type GivenToStudent } from "../../logic/goals/load";
import { formatDate } from "../../logic/reports/dates";
import { useLoad } from "../hooks";
import { CHECK, CHECKBOX, LIST, Problem, ROW, Select, WRAP } from "../ui";
import { useReadOnly } from "../keeping/useReadOnly";
import type { OpenGoal } from "./useGoal";

function LinkDialog({ open, given, onClose }: { open: OpenGoal; given: GivenToStudent[]; onClose(): void }) {
  const { goal, goals } = open;
  const [givenId, setGivenId] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const picked = given.find((g) => g.givenId === givenId);
  const linked = (id: string) => goal.links.some((l) => l.givenId === givenId && l.questionId === id);
  return (
    <Dialog
      open
      title="Link questions"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            aria-disabled={busy || !chosen.length}
            onClick={() => {
              if (busy || !chosen.length) return;
              setBusy(true);
              void goals.link(goal.id, { givenId, questionIds: chosen }).then((failure) => {
                setBusy(false);
                if (failure) return;
                announce("Questions linked.");
                onClose();
              });
            }}
          >
            Link them
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-(--mc-size-gap)">
        {given.length === 0 ? <p className="m-0">This student has no work from this class yet.</p> : null}
        <Select
          label="Work"
          value={givenId}
          onChange={(value) => {
            setGivenId(value);
            setChosen([]);
          }}
          options={[
            { value: "", label: "Choose a work" },
            ...given.map((g) => ({ value: g.givenId, label: `${g.title}, given ${formatDate(g.on)}` })),
          ]}
        />
        {picked ? (
          <fieldset className="m-0 flex flex-col gap-(--mc-size-gap) border-0 p-0">
            <legend className="p-0">Questions</legend>
            {picked.questions.map((q, i) => (
              <label key={q.id} className={CHECK}>
                <input
                  type="checkbox"
                  className={CHECKBOX}
                  checked={linked(q.id) || chosen.includes(q.id)}
                  disabled={linked(q.id)}
                  onChange={(e) =>
                    setChosen((now) => (e.target.checked ? [...now, q.id] : now.filter((id) => id !== q.id)))
                  }
                />
                <span className={WRAP}>
                  Question {i + 1}: {q.prompt}
                  {linked(q.id) ? " (linked)" : ""}
                </span>
              </label>
            ))}
          </fieldset>
        ) : null}
        <Problem failure={goals.store.getState().failure} />
      </div>
    </Dialog>
  );
}

export function Links({ open, canChange }: { open: OpenGoal; canChange: boolean }) {
  const { off } = useReadOnly();
  const { c, student, goal, goals } = open;
  const loaded = useLoad(`${c.id}/${student.id}`, () => loadGivenTo(c.id, student.id));
  const [linking, setLinking] = useState(false);
  if (goal.body.measure.kind === "help") return null;
  const given = loaded.data ?? [];
  const describe = (givenId: string, questionId: string) => {
    const work = given.find((g) => g.givenId === givenId);
    const at = work?.questions.findIndex((q) => q.id === questionId) ?? -1;
    return work && at >= 0
      ? `${work.title}, question ${at + 1}: ${work.questions[at]!.prompt}`
      : "A question from another class";
  };
  return (
    <section aria-labelledby="links-heading" className="flex min-w-0 flex-col items-start gap-(--mc-size-gap)">
      <h2 id="links-heading" className="m-0 text-(length:--mc-text-lg)">
        Linked questions
      </h2>
      <p className="m-0">A linked question adds a data point when it is marked or checked.</p>
      <Problem failure={loaded.failure} onRetry={() => void loaded.reload()} />
      {goal.links.length === 0 ? <p className="m-0">None linked.</p> : null}
      <ul className={`${LIST} w-full`} aria-label="Linked questions">
        {goal.links.map((l) => (
          <li key={`${l.givenId} ${l.questionId}`} className={ROW}>
            <span className={WRAP}>{describe(l.givenId, l.questionId)}</span>
            {canChange ? (
              <Button
                aria-label={`Unlink ${describe(l.givenId, l.questionId)}`}
                onClick={() =>
                  void goals.unlink(goal.id, { givenId: l.givenId, questionIds: [l.questionId] }).then((failure) => {
                    if (!failure) announce("Unlinked. Its data points are gone.");
                  })
                }
              >
                Unlink
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      {canChange && goal.endedAt === null ? (
        <Button
          aria-haspopup="dialog"
          aria-disabled={!loaded.data}
          onClick={() => loaded.data && setLinking(true)}
          {...off}
        >
          Link questions
        </Button>
      ) : null}
      {linking ? <LinkDialog open={open} given={given} onClose={() => setLinking(false)} /> : null}
    </section>
  );
}
