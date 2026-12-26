/** A class's Goals tab: each student's goals at a glance, and adding one. */
import { useState } from "react";
import { CircleCheck, CircleHelp, TrendingUp, TriangleAlert } from "lucide-react";
import type { MeBody } from "../../../../shared/auth";
import type { ClassBody } from "../../../../shared/classes";
import type { GoalBody } from "../../../../shared/goals";
import { Button, Dialog } from "../../../ui/base";
import { failureOf, type Failure } from "../../logic/api";
import { emptyGoal } from "../../logic/goals/form";
import { loadClassGoals, summarize, type StudentGoals } from "../../logic/goals/load";
import { api } from "../../logic/endpoints";
import { may } from "../../logic/permissions";
import { localDay } from "../../logic/reports/fromGoals";
import type { Status } from "../../logic/reports/numbers";
import { formatDate } from "../../logic/reports/dates";
import { navigate } from "../../logic/router";
import { useLoad } from "../hooks";
import { useReadOnly } from "../keeping/useReadOnly";
import { Go, LIST, Problem, ROW, Select, WRAP } from "../ui";
import { Hint } from "./fields";
import { GoalFields } from "./GoalForm";
import { STATUS_WORDS } from "./words";

const HINT = { kind: "mode", mode: "goals" } as const;
const ICONS = { met: CircleCheck, onTrack: TrendingUp, notOnTrack: TriangleAlert, noData: CircleHelp };

export function StatusWords({ status }: { status: Status }) {
  const Icon = ICONS[status];
  return (
    <span className="inline-flex items-center gap-1">
      <Icon size={20} aria-hidden="true" className="shrink-0" />
      {STATUS_WORDS[status]}
    </span>
  );
}

function AddGoal({
  me,
  classId,
  rows,
  onClose,
}: {
  me: MeBody;
  classId: string;
  rows: StudentGoals[];
  onClose(): void;
}) {
  const [studentId, setStudentId] = useState(rows[0]?.student.id ?? "");
  const [start] = useState(() => emptyGoal(localDay(Date.now())));
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const make = async (body: GoalBody) => {
    if (busy) return;
    setBusy(true);
    try {
      const made = await api.makeGoal(me.user.id, studentId, body);
      onClose();
      navigate({ name: "goal", classId, studentId, goalId: made.id });
    } catch (caught) {
      setFailure(failureOf(caught));
      setBusy(false);
    }
  };
  return (
    <Dialog open title="Add a goal" onClose={onClose}>
      <div className="flex flex-col gap-4">
        <Select
          label="Student"
          value={studentId}
          onChange={setStudentId}
          options={rows.map(({ student }) => ({ value: student.id, label: student.name }))}
        />
        <GoalFields start={start} submit="Save the goal" busy={busy} onSubmit={(b) => void make(b)} />
        <Problem failure={failure} />
      </div>
    </Dialog>
  );
}

export function GoalsTab({ me, c }: { me: MeBody; c: ClassBody }) {
  const { data, failure, reload } = useLoad(c.id, () => loadClassGoals(me.user.id, c.id));
  const [adding, setAdding] = useState(false);
  const { off } = useReadOnly();
  if (!data) return <Problem failure={failure} onRetry={() => void reload()} />;
  return (
    <div className="flex flex-col items-start gap-4">
      <Hint context={HINT} />
      <Problem failure={failure} onRetry={() => void reload()} />
      {may(c).goalsChange && data.length ? (
        <Button variant="primary" aria-haspopup="dialog" onClick={() => setAdding(true)} {...off}>
          Add a goal
        </Button>
      ) : null}
      {data.length === 0 ? <p className="m-0">No students to show.</p> : null}
      <ul className={`${LIST} w-full`} aria-label="Students and their goals">
        {data.map(({ student, goals }) => (
          <li key={student.id} className="flex flex-col gap-2">
            <h2 className={`m-0 text-(length:--mc-text-lg) ${WRAP}`}>{student.name}</h2>
            {goals.length === 0 ? <p className="m-0 text-muted">No goals yet.</p> : null}
            <ul className={LIST} aria-label={`${student.name}'s goals`}>
              {goals.map((goal) => {
                const now = summarize(goal);
                return (
                  <li key={goal.id} className={ROW}>
                    <div className={`flex flex-col gap-1 ${WRAP}`}>
                      <span className="font-bold">{goal.body.text}</span>
                      <span className="text-muted">
                        {[
                          goal.endedAt === null ? "" : "Ended.",
                          `${now.points} data ${now.points === 1 ? "point" : "points"}.`,
                          now.latest ? `Latest: ${now.latest.value}, ${formatDate(now.latest.on)}.` : "No results yet.",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      </span>
                      <StatusWords status={now.status} />
                    </div>
                    <Go
                      to={{ name: "goal", classId: c.id, studentId: student.id, goalId: goal.id }}
                      label={`Open ${student.name}'s goal: ${goal.body.text}`}
                    >
                      Open
                    </Go>
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ul>
      {adding ? <AddGoal me={me} classId={c.id} rows={data} onClose={() => setAdding(false)} /> : null}
    </div>
  );
}
