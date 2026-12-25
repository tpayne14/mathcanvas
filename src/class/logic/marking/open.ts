/** Opening one student's work to mark it, and the question set that shows it. */
import type { Answer } from "../../../../shared/questions";
import type { StaffWork } from "../../../../shared/replies";
import type { ClassBody } from "../../../../shared/classes";
import { api } from "../endpoints";
import { createQuestionSet } from "../questions/set";
import { createMarking, type Marking } from "./editor";

export interface OpenedMarking {
  c: ClassBody;
  studentName: string;
  marking: Marking;
}

export async function openMarking(userId: string, classId: string, workId: string): Promise<OpenedMarking> {
  const [c, { students }, work] = await Promise.all([
    api.class(classId),
    api.students(classId),
    api.staffWork(userId, workId),
  ]);
  const marking = createMarking({
    userId,
    work,
    api: {
      load: () => api.staffWork(userId, workId, true),
      save: (marks) => api.saveMarks(userId, workId, marks),
      sendBack: () => api.sendBack(userId, workId),
      acceptLate: (accept) => api.acceptLate(userId, workId, accept),
    },
  });
  return { c, studentName: students.find((s) => s.id === work.studentId)?.name ?? "A student", marking };
}

/** The questions with the answer each verdict is about, to look at and not change. */
export function lookSet(work: StaffWork) {
  const answers: Record<string, Answer> = {};
  for (const [id, result] of Object.entries(work.results)) if (result.answer) answers[id] = result.answer;
  return createQuestionSet({
    mode: "look",
    questions: work.questions,
    keys: work.keys ?? {},
    answers,
    results: work.results,
    showPoints: work.settings.points,
  });
}
