/**
 * A student's board opened from the live screens to help: what the teacher or aide writes goes on the work's `help`
 * layer, their own, saved through F3's queue, and the student's board lies under it, read and never written. The
 * student sees it at once and can't change it. Their answers are read (never written) so the question boxes show them.
 * Logic only.
 */
import { createStore, type StoreApi } from "zustand/vanilla";
import { createWorkspace, type Workspace } from "../../../doc/workspace";
import type { WorkspaceDocument } from "../../../doc/types";
import type { StaffWork } from "../../../../shared/replies";
import { ApiFailure } from "../api";
import { api } from "../endpoints";
import { helpBoard, workAddress, workTransport } from "../boards/device";
import { openBoard, type OpenBoard } from "../boards/open";
import { lookSet } from "../marking/open";
import { samePages } from "../marking/samePages";
import { keepFresh } from "../marking/watch";
import type { QuestionSetStore } from "../questions/set";
import { onNews, watchLive } from "../sync/live";
import { createReader } from "../sync/reader";
import type { Transport } from "../sync/transport";

/** Why the board can only be looked at; null while it can be written on. */
export type Shut = "handed_in" | "time" | null;

const shutOf = (work: StaffWork): Shut => (!work.locked ? null : work.status === "handed_in" ? "handed_in" : "time");

export interface HelpBoard {
  studentName: string;
  work: StaffWork;
  shut: StoreApi<{ why: Shut }>;
  /** The student's board (null when it holds nothing), and whether the last read of it failed. */
  under: StoreApi<{ doc: WorkspaceDocument | null; unread: boolean }>;
  set: QuestionSetStore;
  workspace: Workspace;
  sync: OpenBoard;
  close(): Promise<void>;
}

export interface HelpParts {
  api?: Pick<typeof api, "students" | "staffWork">;
  /** The help layer, written. */
  transport?: Transport;
  /** The student's board, read. */
  work?: Transport;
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
  // What the teacher adds is not the student's: it is on the teacher's own layer.
  const workspace = createWorkspace(() => false);
  const transport = parts.transport ?? workTransport(userId, workId, "help");
  const sync = (parts.open ?? openBoard)(
    userId,
    helpBoard(workId),
    workspace,
    transport,
    parts.transport ? null : watchLive,
  );
  const theirs = createReader(parts.work ?? workTransport(userId, workId));
  const [arrived, read] = await Promise.all([sync.arrive(), theirs.pull()]);
  if (!arrived || !read) {
    await sync.close();
    throw new ApiFailure("offline");
  }
  const under = createStore(() => ({ doc: theirs.doc(), unread: false }));
  const readUnder = async () => {
    const ok = await theirs.pull();
    const doc = theirs.doc();
    if (closed) return;
    if (doc) samePages(workspace, doc);
    under.setState({ doc, unread: !ok });
  };
  let closed = false;
  const first = theirs.doc();
  if (first) samePages(workspace, first);
  const set = lookSet(work);
  // The server takes nothing more on locked work (409), so the board doesn't offer to draw on it.
  const shut = createStore(() => ({ why: shutOf(work) }));
  if (work.locked) workspace.actions.setReadOnly(true);
  const stopLooking = keepFresh(async () => {
    await readUnder();
    const now = await calls.staffWork(userId, workId, true);
    shut.setState({ why: shutOf(now) });
    workspace.actions.setReadOnly(now.locked);
    const { questions, keys, order, answers, results, showPoints } = lookSet(now).getState();
    set.setState({ questions, keys, order, answers, results, showPoints });
  });
  // Their board as they work on it.
  const watch = parts.transport || parts.work ? null : watchLive;
  const stopNews = watch ? onNews(watch, workAddress(userId, workId), readUnder) : null;
  return {
    studentName: students.find((s) => s.id === work.studentId)?.name ?? "A student",
    work,
    shut,
    under,
    set,
    workspace,
    sync,
    async close() {
      if (closed) return;
      closed = true;
      stopLooking();
      stopNews?.();
      await sync.close();
    },
  };
}
