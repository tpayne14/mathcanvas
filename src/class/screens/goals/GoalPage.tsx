/** One goal of one student: its words and target, its graph, its data points and the questions linked to it. */
import { useState } from "react";
import { announce } from "../../../a11y/announcer";
import { Button, Dialog } from "../../../ui/base";
import { goalForm } from "../../logic/goals/form";
import { summarize } from "../../logic/goals/load";
import { may } from "../../logic/permissions";
import { formatDate } from "../../logic/reports/dates";
import { goalInput, pointInput } from "../../logic/reports/fromGoals";
import { formatValue, series } from "../../logic/reports/numbers";
import { navigate } from "../../logic/router";
import { setNotice } from "../notice";
import { Confirm, Go, PRIMARY_LINK, Problem, Screen, WRAP } from "../ui";
import { Hint } from "./fields";
import { useReadOnly } from "../keeping/useReadOnly";
import { ReadOnlyNotice } from "../keeping/readOnly";
import { GoalFields } from "./GoalForm";
import { StatusWords } from "./GoalsTab";
import { Graph, GraphWords } from "./Graph";
import { Links } from "./Links";
import { Points } from "./Points";
import type { OpenGoal } from "./useGoal";
import { MEASURES } from "./words";

const HINT = { kind: "mode", mode: "goal" } as const;

export function GoalPage({ open }: { open: OpenGoal }) {
  const { off } = useReadOnly();
  const { c, student, goal, goals } = open;
  const [editing, setEditing] = useState(false);
  const [asking, setAsking] = useState<"end" | "delete" | null>(null);
  const [busy, setBusy] = useState(false);
  const allowed = may(c);
  const change = allowed.goalsChange;
  const { measure, start, target, text, notes } = goal.body;
  const input = goalInput(goal);
  const data = series(
    goal.points.map((p) => pointInput(p, measure)),
    measure,
    { from: "0001-01-01", to: "9999-12-31" },
  );
  const graph = { goal: input, data, range: { from: start.at, to: target.by } };

  const act = async (run: Promise<unknown>, after: () => void) => {
    setBusy(true);
    const failure = await run;
    setBusy(false);
    if (!failure) after();
  };

  return (
    <Screen heading={student.name} page="Goal">
      <ReadOnlyNotice c={c} />
      <Hint context={HINT} />
      <Go to={{ name: "goals", classId: c.id }}>All goals</Go>
      <div className={`flex flex-col gap-1 ${WRAP}`}>
        <p className="m-0 font-bold">{text}</p>
        <p className="m-0">Measured by: {MEASURES[measure.kind]}</p>
        {measure.rubric?.rows.length ? (
          <ul className="m-0">
            {measure.rubric.rows.map((row) => (
              <li key={row}>{row}</li>
            ))}
          </ul>
        ) : null}
        <p className="m-0">
          Start: {formatValue(input.measure, start.value)}, {formatDate(start.at)}. Target:{" "}
          {formatValue(input.measure, target.value)}, by {formatDate(target.by)}.
        </p>
        {notes ? <p className="m-0 text-muted">Notes: {notes}</p> : null}
        <p className="m-0">
          {goal.endedAt === null ? null : <b>Ended. </b>}
          <StatusWords status={summarize(goal).status} />
        </p>
      </div>
      <div className="flex flex-wrap gap-(--mc-size-gap)">
        <Go to={{ name: "report", classId: c.id, studentId: student.id, goalId: goal.id }} className={PRIMARY_LINK}>
          Make a report
        </Go>
        {change ? (
          <>
            <Button aria-haspopup="dialog" onClick={() => setEditing(true)} {...off}>
              Change the goal
            </Button>
            {goal.endedAt === null ? (
              <Button aria-haspopup="dialog" onClick={() => setAsking("end")} {...off}>
                End the goal
              </Button>
            ) : null}
            <Button variant="danger" aria-haspopup="dialog" onClick={() => setAsking("delete")}>
              Delete the goal
            </Button>
          </>
        ) : null}
      </div>
      <Problem failure={goals.store.getState().failure} />
      <section aria-label="Graph" className="flex min-w-0 flex-col gap-(--mc-size-gap)">
        <Graph data={graph} />
        <GraphWords data={graph} />
      </section>
      <Links open={open} canChange={change} />
      <Points open={open} canAdd={allowed.goalsAdd} />
      {editing ? (
        <Dialog open title="Change the goal" onClose={() => setEditing(false)}>
          <GoalFields
            start={goalForm(goal.body)}
            fixedKind={goal.points.length > 0 || goal.links.length > 0}
            submit="Save"
            busy={busy}
            onSubmit={(body) =>
              void act(goals.change(goal.id, body, goal.version), () => {
                setEditing(false);
                announce("Goal saved.");
              })
            }
          />
          <Problem failure={goals.store.getState().failure} />
        </Dialog>
      ) : null}
      {asking === "end" ? (
        <Confirm
          heading="End this goal?"
          confirm="End the goal"
          busy={busy}
          onClose={() => setAsking(null)}
          onConfirm={() =>
            void act(goals.end(goal.id, goal.version), () => {
              setAsking(null);
              announce("Goal ended.");
            })
          }
        >
          <p>The goal and its data stay. Linked questions add no more data points.</p>
        </Confirm>
      ) : null}
      {asking === "delete" ? (
        <Confirm
          heading="Delete this goal?"
          confirm="Delete the goal"
          busy={busy}
          onClose={() => setAsking(null)}
          onConfirm={() =>
            void act(goals.remove(goal.id), () => {
              setNotice("Goal deleted.");
              navigate({ name: "goals", classId: c.id }, { replace: true });
            })
          }
        >
          <p>
            This deletes {student.name}'s goal, its {goal.points.length} data{" "}
            {goal.points.length === 1 ? "point" : "points"} and its linked questions. Reports and files already
            downloaded stay with you. It can't be undone.
          </p>
        </Confirm>
      ) : null}
    </Screen>
  );
}
