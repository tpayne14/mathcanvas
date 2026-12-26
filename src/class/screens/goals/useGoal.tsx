/** One goal of a student, with the class and the student's name, for its page and its report. */
import { useEffect, useState, type ReactNode } from "react";
import { useStore } from "zustand";
import type { ClassBody, StudentBody } from "../../../../shared/classes";
import type { GoalWithData } from "../../../../shared/goals";
import type { MeBody } from "../../../../shared/auth";
import { api } from "../../logic/endpoints";
import { createGoals, goalsApi } from "../../logic/goals/goals";
import { useLoad } from "../hooks";
import { ReadOnly } from "../keeping/readOnly";
import { Go, Problem, Screen } from "../ui";

export type Goals = ReturnType<typeof createGoals>;

export interface OpenGoal {
  me: MeBody;
  c: ClassBody;
  student: StudentBody;
  goal: GoalWithData;
  goals: Goals;
}

export function GoalScreen({
  me,
  classId,
  studentId,
  goalId,
  children,
}: {
  me: MeBody;
  classId: string;
  studentId: string;
  goalId: string;
  children(open: OpenGoal): ReactNode;
}) {
  const [goals] = useState(() => createGoals(goalsApi(me.user.id, studentId)));
  useEffect(() => void goals.load(), [goals]);
  const state = useStore(goals.store);
  const who = useLoad(`${classId}/${studentId}`, async () => {
    const [c, { students }] = await Promise.all([api.class(classId), api.students(classId)]);
    return { c, student: students.find((s) => s.id === studentId) ?? null };
  });
  const goal = state.goals.find((g) => g.id === goalId);
  const gone = state.status === "ready" && !goal;
  const missing = gone || (who.data !== null && !who.data.student);
  if (who.data?.student && goal) {
    return (
      <ReadOnly organizationId={who.data.c.organizationId}>
        {children({ me, c: who.data.c, student: who.data.student, goal, goals })}
      </ReadOnly>
    );
  }
  return (
    <Screen
      heading={
        missing
          ? "That goal isn't here"
          : state.status === "failed" || who.failure
            ? "This goal couldn't be opened"
            : null
      }
    >
      <Problem
        failure={who.failure ?? (state.status === "failed" ? state.failure : null)}
        onRetry={() => void Promise.all([who.reload(), goals.load()])}
      />
      <Go to={{ name: "goals", classId }}>All goals</Go>
    </Screen>
  );
}
