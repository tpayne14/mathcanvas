/** The fields of a goal, for a new one or a change. */
import { useState, type FormEvent } from "react";
import { MEASURE_KINDS, type GoalBody, type MeasureKind } from "../../../../shared/goals";
import { Button, Field } from "../../../ui/base";
import { checkGoal, type GoalForm, type GoalProblem } from "../../logic/goals/form";
import { DateField } from "../assignments/DateField";
import { Select, STACK } from "../ui";
import { TextBox } from "./fields";
import { useReadOnly } from "../keeping/useReadOnly";
import { GOAL_PROBLEMS, HELP_VALUES, MEASURES } from "./words";

/** A start or target: a number, or a choice on the help scale. */
function Amount({
  form,
  label,
  value,
  error,
  onChange,
}: {
  form: GoalForm;
  label: string;
  value: string;
  error?: string;
  onChange(value: string): void;
}) {
  if (form.kind !== "help")
    return (
      <Field label={label} value={value} error={error} inputMode="decimal" onChange={(e) => onChange(e.target.value)} />
    );
  return (
    <>
      <Select
        label={label}
        value={value}
        onChange={onChange}
        options={[{ value: "", label: "Choose" }, ...HELP_VALUES]}
      />
      {error ? <span className="text-danger">{error}</span> : null}
    </>
  );
}

export function GoalFields({
  start,
  submit: submitWords,
  busy,
  fixedKind,
  onSubmit,
}: {
  start: GoalForm;
  submit: string;
  busy: boolean;
  /** The measure can't change once the goal has points or questions. */
  fixedKind?: boolean;
  onSubmit(body: GoalBody): void;
}) {
  const { off } = useReadOnly();
  const [form, setForm] = useState(start);
  const [problem, setProblem] = useState<GoalProblem | null>(null);
  const set = (more: Partial<GoalForm>) => setForm((now) => ({ ...now, ...more }));
  const wrong = (field: GoalProblem) => (problem === field ? GOAL_PROBLEMS[field] : undefined);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const checked = checkGoal(form);
    if ("problem" in checked) return setProblem(checked.problem);
    setProblem(null);
    onSubmit(checked.body);
  };
  const needsMax = form.kind === "count" || form.kind === "rubric";
  return (
    <form noValidate className={STACK} onSubmit={submit}>
      <TextBox label="Goal" value={form.text} error={wrong("text")} onChange={(text) => set({ text })} />
      {fixedKind ? (
        <p className="m-0">Measured by: {MEASURES[form.kind]}</p>
      ) : (
        <Select
          label="Measured by"
          value={form.kind}
          onChange={(kind) => set({ kind: kind as MeasureKind, startValue: "", targetValue: "" })}
          options={MEASURE_KINDS.map((kind) => ({ value: kind, label: MEASURES[kind] }))}
        />
      )}
      {needsMax ? (
        <Field
          label={form.kind === "rubric" ? "Most points" : "Out of"}
          value={form.max}
          error={wrong("max")}
          inputMode="numeric"
          onChange={(e) => set({ max: e.target.value })}
        />
      ) : null}
      {form.kind === "rubric" ? (
        <TextBox
          label="Rubric rows, one a line"
          value={form.rows}
          error={wrong("rows")}
          onChange={(rows) => set({ rows })}
        />
      ) : null}
      {form.kind === "time" ? <p className="m-0 text-muted">Times are in seconds. Less is better.</p> : null}
      <Amount
        form={form}
        label="Starting point"
        value={form.startValue}
        error={wrong("startValue")}
        onChange={(startValue) => set({ startValue })}
      />
      <DateField label="Start date" value={form.startAt} onChange={(startAt) => set({ startAt })} />
      {wrong("startAt") ? <span className="text-danger">{wrong("startAt")}</span> : null}
      <Amount
        form={form}
        label="Target"
        value={form.targetValue}
        error={wrong("targetValue")}
        onChange={(targetValue) => set({ targetValue })}
      />
      <DateField label="Reach it by" value={form.targetBy} onChange={(targetBy) => set({ targetBy })} />
      {wrong("targetBy") || wrong("order") ? (
        <span className="text-danger">{wrong("targetBy") ?? wrong("order")}</span>
      ) : null}
      <TextBox label="Notes (not in reports)" value={form.notes} onChange={(notes) => set({ notes })} rows={2} />
      {problem ? (
        <p role="alert" className="m-0 rounded-(--mc-radius) bg-warn-bg p-3">
          {GOAL_PROBLEMS[problem]}
        </p>
      ) : null}
      <Button type="submit" variant="primary" aria-disabled={busy} {...off}>
        {submitWords}
      </Button>
    </form>
  );
}
