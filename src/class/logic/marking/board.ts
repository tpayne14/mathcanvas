/**
 * A student's board opened to mark it (docs/pm/phase3-handoff.md, step Q4b): the teacher's marks are the board being
 * edited, saved to the work's `marks` layer through F3's queue, and the student's own board lies under it, read and
 * never written. Who may look but not mark gets both read and nothing sent. Their answers, hand-in and typed marks are
 * asked for again with each look. Logic only.
 */
import { createWorkspace, type Workspace } from "../../../doc/workspace";
import { pagesOf, withPages, type WorkspaceDocument } from "../../../doc/types";
import type { ClassBody } from "../../../../shared/classes";
import type { StaffWork } from "../../../../shared/replies";
import { ApiFailure } from "../api";
import { api } from "../endpoints";
import { marksBoard, workAddress, workTransport } from "../boards/device";
import { LOOK_EVERY, openBoard, type OpenBoard } from "../boards/open";
import { may } from "../permissions";
import type { QuestionSetStore } from "../questions/set";
import { onNews, watchLive, type Watch } from "../sync/live";
import { createReader } from "../sync/reader";
import type { Transport } from "../sync/transport";
import { lookSet } from "./open";
import { keepFresh } from "./watch";

export interface BoardState {
  /** The student's board; null when it holds nothing or hasn't been read. */
  under: WorkspaceDocument | null;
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
  /** The student's board and the marks on it. */
  work?: Transport;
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
  const canMark = may(c).mark;
  // Marks are the teacher's, whatever mode the app is in.
  const workspace = createWorkspace(() => false);
  const marksTransport = parts.marks ?? workTransport(userId, workId, "marks");
  const theirs = createReader(parts.work ?? workTransport(userId, workId));
  const viewed = canMark ? null : createReader(marksTransport);
  const watching = (given: Transport | undefined) => (parts.live !== undefined ? parts.live : given ? null : watchLive);
  const sync = canMark
    ? (parts.open ?? openBoard)(userId, marksBoard(workId), workspace, marksTransport, watching(parts.marks))
    : null;

  let now: BoardState = { under: null, unread: false, work };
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

  /** The marks are on the same pages as the work: those the marks don't have yet are added (not a step to undo). */
  function samePages(under: WorkspaceDocument) {
    const { doc, load } = workspace.store.getState();
    const have = new Set(pagesOf(doc).map((p) => p.id));
    const missing = pagesOf(under).filter((p) => !have.has(p.id));
    if (!missing.length) return;
    // A marks board with no pages of its own has only the default one, which theirs names.
    const own = (doc.pages ?? []).filter((p) => !pagesOf(under).some((u) => u.id === p.id));
    load(withPages(doc, [...pagesOf(under), ...own]));
  }

  let shownMarks: WorkspaceDocument | null = null;

  async function refresh({ first = false } = {}) {
    const [read, latest] = await Promise.all([theirs.pull(), first ? work : latestWork()]);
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
    if (under) samePages(under);
    if (under !== now.under || read === now.unread || latest !== now.work) {
      now = { under, unread: !read, work: latest };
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
  // Their board, and for someone who only looks, the marks: read again when there is something new.
  const layers = [
    { watch: watching(parts.work), layer: undefined },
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
