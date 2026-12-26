/** A goal's data points: every one in a table, newest first, and adding, changing and removing. */
import { useState, type FormEvent } from "react";
import type { GoalPoint } from "../../../../shared/goals";
import { announce } from "../../../a11y/announcer";
import { Button, Dialog, Field } from "../../../ui/base";
import { checkPoint, emptyPoint, pointForm, type PointForm, type PointProblem } from "../../logic/goals/form";
import { formatDate } from "../../logic/reports/dates";
import { localDay, pointInput } from "../../logic/reports/fromGoals";
import { duration, formatValue, measured } from "../../logic/reports/numbers";
import { HELP_WORDS } from "../../logic/reports/types";
import { DateField } from "../assignments/DateField";
import { Confirm, Select, STACK, WRAP } from "../ui";
import { TextBox } from "./fields";
import { useReadOnly } from "../keeping/useReadOnly";
import type { OpenGoal } from "./useGoal";
import { HELP_OPTIONS, POINT_PROBLEMS } from "./words";

const CELL = "border border-solid border-line p-2 text-start align-top";

function PointFields({
  open,
  before,
  submit: submitWords,
  onDone,
}: {
  open: OpenGoal;
  before?: GoalPoint;
  submit: string;
  onDone(): void;
}) {
  const { off } = useReadOnly();
  const { goal, goals } = open;
  const { kind } = goal.body.measure;
  const fresh = () => (before ? pointForm(before) : emptyPoint(localDay(Date.now()), goal.body));
  const [form, setForm] = useState<PointForm>(fresh);
  const [problem, setProblem] = useState<PointProblem | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (more: Partial<PointForm>) => setForm((now) => ({ ...now, ...more }));
  const wrong = (field: PointProblem) => (problem === field ? POINT_PROBLEMS[field] : undefined);
  const fromQuestion = before?.source === "question";
  const scored = kind === "percent" || kind === "count" || kind === "rubric";

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const checked = checkPoint(form, goal.body, before);
    if ("problem" in checked) return setProblem(checked.problem);
    setProblem(null);
    setBusy(true);
    const failure = before
      ? await goals.changePoint(goal.id, before.id, checked.write)
      : await goals.addPoint(goal.id, checked.write);
    setBusy(false);
    if (failure) return;
    announce(before ? "Data point changed." : "Data point added.");
    setForm(fresh());
    onDone();
  };
  return (
    <form noValidate className={STACK} onSubmit={(e) => void submit(e)}>
      {fromQuestion ? (
        <p className="m-0">This point comes from a question: only the help and the note can change.</p>
      ) : (
        <>
          <DateField label="Date" value={form.date} onChange={(date) => set({ date })} />
          {wrong("date") ? <span className="text-danger">{wrong("date")}</span> : null}
          {scored ? (
            <>
              <Field
                label={kind === "rubric" ? "Points scored" : "Number right"}
                value={form.value}
                error={wrong("value")}
                inputMode="decimal"
                onChange={(e) => set({ value: e.target.value })}
              />
              <Field
                label={kind === "rubric" ? "Out of points" : "Out of"}
                value={form.outOf}
                error={wrong("outOf")}
                inputMode="decimal"
                onChange={(e) => set({ outOf: e.target.value })}
              />
            </>
          ) : null}
          {kind === "time" ? (
            <Field
              label="Seconds taken"
              value={form.value}
              error={wrong("value")}
              inputMode="decimal"
              onChange={(e) => set({ value: e.target.value })}
            />
          ) : null}
        </>
      )}
      <Select
        label={kind === "help" ? "Help needed" : "Help given (if any)"}
        value={form.help}
        onChange={(help) => set({ help: help as PointForm["help"] })}
        options={[{ value: "", label: kind === "help" ? "Choose" : "Not recorded" }, ...HELP_OPTIONS]}
      />
      {wrong("help") ? <span className="text-danger">{wrong("help")}</span> : null}
      {kind !== "time" && !fromQuestion ? (
        <Field
          label="Time taken in seconds (if timed)"
          value={form.seconds}
          error={wrong("seconds")}
          inputMode="decimal"
          onChange={(e) => set({ seconds: e.target.value })}
        />
      ) : null}
      <TextBox label="Note" rows={2} value={form.note} error={wrong("note")} onChange={(note) => set({ note })} />
      {problem ? (
        <p role="alert" className="m-0 rounded-(--mc-radius) bg-warn-bg p-3">
          {POINT_PROBLEMS[problem]}
        </p>
      ) : null}
      <Button type="submit" variant="primary" aria-disabled={busy} {...off}>
        {submitWords}
      </Button>
    </form>
  );
}

function resultWords(point: GoalPoint, open: OpenGoal): string {
  const { measure } = open.goal.body;
  const value = measured(pointInput(point, measure), measure);
  const { value: raw, outOf } = point.body;
  const recorded = outOf === undefined ? "" : `${raw} out of ${outOf}`;
  if (value === null) return recorded || "No result for this measure";
  const result = formatValue(measure, value);
  return recorded && !result.startsWith(recorded) ? `${result} (${recorded})` : result;
}

export function Points({ open, canAdd }: { open: OpenGoal; canAdd: boolean }) {
  const { off } = useReadOnly();
  const [editing, setEditing] = useState<GoalPoint | null>(null);
  const [removing, setRemoving] = useState<GoalPoint | null>(null);
  const [busy, setBusy] = useState(false);
  const newest = [...open.goal.points].reverse();
  const what = (p: GoalPoint) => `${formatDate(localDay(p.at))}, ${resultWords(p, open)}`;
  return (
    <section aria-labelledby="points-heading" className="flex min-w-0 flex-col items-start gap-(--mc-size-gap)">
      <h2 id="points-heading" className="m-0 text-(length:--mc-text-lg)">
        Data points
      </h2>
      {newest.length === 0 ? (
        <p className="m-0">None yet.</p>
      ) : (
        <div className="w-full min-w-0 overflow-x-auto">
          <table className="border-collapse text-(length:--mc-text-sm)">
            <caption className="sr-only">Data points, newest first</caption>
            <thead>
              <tr>
                {["Date", "Result", "From", "Help, time and note", ...(canAdd ? ["Change"] : [])].map((head) => (
                  <th key={head} scope="col" className={CELL}>
                    {head}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {newest.map((p) => (
                <tr key={p.id}>
                  <th scope="row" className={CELL}>
                    {formatDate(localDay(p.at))}
                  </th>
                  <td className={CELL}>{resultWords(p, open)}</td>
                  <td className={CELL}>{p.source === "typed" ? "Typed in" : "A question"}</td>
                  <td className={`${CELL} ${WRAP}`}>
                    {[
                      p.body.help ? HELP_WORDS[p.body.help] : "",
                      p.body.seconds === undefined ? "" : duration(p.body.seconds),
                      p.body.note ?? "",
                    ]
                      .filter(Boolean)
                      .join(". ")}
                  </td>
                  {canAdd ? (
                    <td className={CELL}>
                      <div className="flex flex-wrap gap-(--mc-size-gap)">
                        <Button
                          aria-haspopup="dialog"
                          aria-label={`Change the point of ${what(p)}`}
                          onClick={() => setEditing(p)}
                          {...off}
                        >
                          Change
                        </Button>
                        <Button
                          aria-haspopup="dialog"
                          aria-label={`Remove the point of ${what(p)}`}
                          onClick={() => setRemoving(p)}
                        >
                          Remove
                        </Button>
                      </div>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {canAdd ? (
        <>
          <h3 className="m-0 text-(length:--mc-text-base)">Add a data point</h3>
          <PointFields open={open} submit="Add the point" onDone={() => {}} />
        </>
      ) : null}
      {editing ? (
        <Dialog open title="Change a data point" onClose={() => setEditing(null)}>
          <PointFields open={open} before={editing} submit="Save" onDone={() => setEditing(null)} />
        </Dialog>
      ) : null}
      {removing ? (
        <Confirm
          heading="Remove this data point?"
          confirm="Remove it"
          busy={busy}
          onClose={() => setRemoving(null)}
          onConfirm={() => {
            setBusy(true);
            void open.goals.removePoint(open.goal.id, removing.id).then((failure) => {
              setBusy(false);
              if (!failure) setRemoving(null);
            });
          }}
        >
          <p>
            {what(removing)}
            {removing.source === "question" ? ". It isn't added again from that work." : "."}
          </p>
        </Confirm>
      ) : null}
    </section>
  );
}
