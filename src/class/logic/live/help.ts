/**
 * A student's board opened from the live screens to help: the work itself, written by the teacher or aide through F3's
 * queue, so what they write is the student's work and the server records who wrote it. The student's answers are read
 * (never written) so the question boxes show them. Logic only.
 */
import { createStore, type StoreApi } from "zustand/vanilla";
import { createWorkspace, type Workspace } from "../../../doc/workspace";
import type { StaffWork } from "../../../../shared/replies";
import { ApiFailure } from "../api";
import { api } from "../endpoints";
import { helpBoard, workTransport } from "../boards/device";
import { openBoard, type OpenBoard } from "../boards/open";
import { lookSet } from "../marking/open";
import { keepFresh } from "../marking/watch";
import type { QuestionSetStore } from "../questions/set";
import { watchLive } from "../sync/live";
import type { Transport } from "../sync/transport";

/** Why the board can only be looked at; null while it can be written on. */
export type Shut = "handed_in" | "time" | null;

const shutOf = (work: StaffWork): Shut => (!work.locked ? null : work.status === "handed_in" ? "handed_in" : "time");

export interface HelpBoard {
  studentName: string;
  work: StaffWork;
  shut: StoreApi<{ why: Shut }>;
  set: QuestionSetStore;
  workspace: Workspace;
  sync: OpenBoard;
  close(): Promise<void>;
}

export interface HelpParts {
  api?: Pick<typeof api, "students" | "staffWork">;
  transport?: Transport;
  open?: typeof openBoard;
}

export async function openHelpBoard(
  userId: string,
  classId: string,
  workId: string,
  parts: HelpParts = {},
): Promise<HelpBoard> {
  const calls = parts.api ?? api;
  const [{ students }, work] = await Promise.all([calls.students(classId), calls.staffWork(userId, workId)]);
  // What the teacher adds is not marked as the student's: it stays put for them, like what was on the page when given.
  const workspace = createWorkspace(() => false);
  const transport = parts.transport ?? workTransport(userId, workId);
  const sync = (parts.open ?? openBoard)(
    userId,
    helpBoard(workId),
    workspace,
    transport,
    parts.transport ? null : watchLive,
  );
  if (!(await sync.arrive())) {
    await sync.close();
    throw new ApiFailure("offline");
  }
  const set = lookSet(work);
  // The server takes nothing more on locked work (409), so the board doesn't offer to draw on it.
  const shut = createStore(() => ({ why: shutOf(work) }));
  if (work.locked) workspace.actions.setReadOnly(true);
  const stopLooking = keepFresh(async () => {
    const now = await calls.staffWork(userId, workId, true);
    shut.setState({ why: shutOf(now) });
    workspace.actions.setReadOnly(now.locked);
    const { questions, keys, order, answers, results, showPoints } = lookSet(now).getState();
    set.setState({ questions, keys, order, answers, results, showPoints });
  });
  let closed = false;
  return {
    studentName: students.find((s) => s.id === work.studentId)?.name ?? "A student",
    work,
    shut,
    set,
    workspace,
    sync,
    async close() {
      if (closed) return;
      closed = true;
      stopLooking();
      await sync.close();
    },
  };
}
