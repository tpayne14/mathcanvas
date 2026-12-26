/** Opening the replay of one student's work: who they are, the work, and every change kept on their board. */
import type { StaffWork } from "../../../../shared/replies";
import { api } from "../endpoints";
import { answerSteps, createReplay, loadHistory, type Replay } from "./replay";

export interface OpenedReplay {
  studentName: string;
  work: StaffWork;
  replay: Replay;
  /** Staff by user id, as far as they can be listed. */
  names: Record<string, string>;
}

export async function openReplay(userId: string, classId: string, workId: string): Promise<OpenedReplay> {
  const [{ students }, work, staff, history, help] = await Promise.all([
    api.students(classId),
    api.staffWork(userId, workId),
    // Only for names: not everyone may list the staff.
    api.staff(classId).then(
      (got) => got.staff,
      () => [],
    ),
    loadHistory((after) => api.workHistory(userId, workId, "work", after)),
    loadHistory((after) => api.workHistory(userId, workId, "help", after)),
  ]);
  return {
    studentName: students.find((s) => s.id === work.studentId)?.name ?? "A student",
    work,
    replay: createReplay(history, answerSteps(work), help),
    names: Object.fromEntries(staff.map((s) => [s.userId, s.name])),
  };
}
