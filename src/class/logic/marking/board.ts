/**
 * A student's board opened to mark it (docs/pm/phase3-handoff.md, step Q4b): the teacher's marks are the board being
 * edited, saved to the work's `marks` layer through F3's queue, and the student's own board lies under it, read and
 * never written. Who may look but not mark gets both read and nothing sent. Their answers, hand-in and typed marks are
 * asked for again with each look. Logic only.
 */
import { createWorkspace, type Workspace } from "../../../doc/workspace";
import type { WorkspaceDocument } from "../../../doc/types";
import type { ClassBody } from "../../../../shared/classes";
import type { StaffWork } from "../../../../shared/replies";
import { ApiFailure } from "../api";
import { api } from "../endpoints";
import { marksBoard, workAddress, workTransport } from "../boards/device";
import { LOOK_EVERY, openBoard, type OpenBoard } from "../boards/open";
import { readOnly } from "../keeping";
import { may } from "../permissions";
import { useSession } from "../session";
import type { QuestionSetStore } from "../questions/set";
import { onNews, watchLive, type Watch } from "../sync/live";
import { createReader } from "../sync/reader";
import type { Transport } from "../sync/transport";
import { lookSet } from "./open";
import { samePages } from "./samePages";
import { keepFresh } from "./watch";

export interface BoardState {
  /** The student's board; null when it holds nothing or hasn't been read. */
  under: WorkspaceDocument | null;
  /** The help written on their board (its own layer), read like it; null when there is none. */
  help: WorkspaceDocument | null;
  /** The last try to read the student's board failed. */
  unread: boolean;
  /** Their answers, hand-in and the typed marks, as last asked. */
  work: StaffWork;
}

export interface MarkingBoard {
  c: ClassBody;
  studentName: string;
  /** The same as `state().work`. */
  readonly work: StaffWork;
  /** Holds the answers of `work`, changed in place when they change. */
  set: QuestionSetStore;
  /** False for someone who may look and not mark: the board is read-only and nothing is sent. */
  canMark: boolean;
  workspace: Workspace;
  /** The queue of marks; null when they are only looked at. */
  sync: OpenBoard | null;
  state(): BoardState;
  subscribe(listener: () => void): () => void;
  /** Reads the student's board and work (and, for a viewer, the marks) again. */
  refresh(): Promise<void>;
  close(): Promise<void>;
}

export interface BoardParts {
  api?: Pick<typeof api, "class" | "students" | "staffWork">;
  /** The student's board, the help on it and the marks. */
  work?: Transport;
  help?: Transport;
  marks?: Transport;
  open?: typeof openBoard;
  /** The live sockets. Missing with a transport given: none for it. */
  live?: Watch | null;
  lookEvery?: number;
}

export async function openMarkingBoard(
  userId: string,
  classId: string,
  workId: string,
  parts: BoardParts = {},
): Promise<MarkingBoard> {
  const calls = parts.api ?? api;
  const [c, { students }, work] = await Promise.all([
    calls.class(classId),
    calls.students(classId),
    calls.staffWork(userId, workId),
  ]);
  // A class without a live license takes no marks (the server refuses them).
  const session = useSession.getState().session;
  const canMark = may(c).mark && !(session.status === "signed-in" && readOnly(session.me, c.organizationId));
  // Marks are the teacher's, whatever mode the app is in.
  const workspace = createWorkspace(() => false);
  const marksTransport = parts.marks ?? workTransport(userId, workId, "marks");
  const theirs = createReader(parts.work ?? workTransport(userId, workId));
  // With the board's transport given and none for help, there is none.
  const helpTransport = parts.help ?? (parts.work ? null : workTransport(userId, workId, "help"));
  const helped = helpTransport && createReader(helpTransport);
  const viewed = canMark ? null : createReader(marksTransport);
  const watching = (given: Transport | undefined) => (parts.live !== undefined ? parts.live : given ? null : watchLive);
  const sync = canMark
    ? (parts.open ?? openBoard)(userId, marksBoard(workId), workspace, marksTransport, watching(parts.marks))
    : null;

  let now: BoardState = { under: null, help: null, unread: false, work };
  const set = lookSet(work);
  let asked = 0;

  /** A newer copy of the work, or the one held when it can't be had or says nothing new. */
  async function latestWork(): Promise<StaffWork> {
    const mine = ++asked;
    const fresh = await calls.staffWork(userId, workId, true).catch(() => null);
    // An older answer never replaces a newer one.
    if (closed || mine !== asked || !fresh || JSON.stringify(fresh) === JSON.stringify(now.work)) return now.work;
    const { questions, keys, order, answers, results, showPoints } = lookSet(fresh).getState();
    set.setState({ questions, keys, order, answers, results, showPoints });
    return fresh;
  }
  const listeners = new Set<() => void>();
  let closed = false;

  let shownMarks: WorkspaceDocument | null = null;

  async function refresh({ first = false } = {}) {
    const [readWork, readHelp, latest] = await Promise.all([
      theirs.pull(),
      helped ? helped.pull() : true,
      first ? work : latestWork(),
    ]);
    const read = readWork && readHelp;
    if (closed) return;
    if (viewed) {
      await viewed.pull();
      const marks = viewed.doc();
      if (!closed && marks && marks !== shownMarks) {
        shownMarks = marks;
        workspace.store.getState().load(marks);
      }
    }
    if (closed) return;
    const under = theirs.doc();
    if (under) samePages(workspace, under);
    const help = helped ? helped.doc() : null;
    if (under !== now.under || help !== now.help || read === now.unread || latest !== now.work) {
      now = { under, help, unread: !read, work: latest };
      listeners.forEach((listener) => listener());
    }
  }

  if (sync && !(await sync.arrive())) {
    await sync.close();
    throw new ApiFailure("offline");
  }
  await refresh({ first: true });
  if (!canMark) workspace.actions.setReadOnly(true);

  const stopLooking = keepFresh(() => refresh(), parts.lookEvery ?? LOOK_EVERY);
  // Their board, the help on it and, for someone who only looks, the marks: read again when there is something new.
  const layers = [
    { watch: watching(parts.work), layer: undefined },
    { watch: helped ? watching(parts.help ?? parts.work) : null, layer: "help" as const },
    { watch: canMark ? null : watching(parts.marks), layer: "marks" as const },
  ];
  const stops = layers.flatMap(({ watch, layer }) =>
    watch ? [onNews(watch, workAddress(userId, workId, layer), () => refresh())] : [],
  );

  return {
    c,
    studentName: students.find((s) => s.id === work.studentId)?.name ?? "A student",
    get work() {
      return now.work;
    },
    set,
    canMark,
    workspace,
    sync,
    state: () => now,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    refresh: () => refresh(),
    async close() {
      if (closed) return;
      closed = true;
      stopLooking();
      stops.forEach((stop) => stop());
      listeners.clear();
      await sync?.close();
    },
  };
}
