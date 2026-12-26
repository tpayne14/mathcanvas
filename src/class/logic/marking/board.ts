/**
 * A student's board opened to mark it (docs/pm/phase3-handoff.md, step Q4b): the teacher's marks are the board being
 * edited, saved to the work's `marks` layer through F3's queue, and the student's own board lies under it, read and
 * never written. Who may look but not mark gets both read and nothing sent. Logic only.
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

export interface BoardState {
  /** The student's board; null when it holds nothing or hasn't been read. */
  under: WorkspaceDocument | null;
  /** The last try to read the student's board failed. */
  unread: boolean;
}

export interface MarkingBoard {
  c: ClassBody;
  studentName: string;
  work: StaffWork;
  set: QuestionSetStore;
  /** False for someone who may look and not mark: the board is read-only and nothing is sent. */
  canMark: boolean;
  workspace: Workspace;
  /** The queue of marks; null when they are only looked at. */
  sync: OpenBoard | null;
  state(): BoardState;
  subscribe(listener: () => void): () => void;
  /** Reads the student's board (and, for a viewer, the marks) again. */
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

  let now: BoardState = { under: null, unread: false };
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

  async function refresh() {
    const read = await theirs.pull();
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
    if (under !== now.under || read === now.unread) {
      now = { under, unread: !read };
      listeners.forEach((listener) => listener());
    }
  }

  if (sync && !(await sync.arrive())) {
    await sync.close();
    throw new ApiFailure("offline");
  }
  await refresh();
  if (!canMark) workspace.actions.setReadOnly(true);

  const inView = () => typeof document === "undefined" || document.visibilityState === "visible";
  const again = () => {
    if (inView()) void refresh();
  };
  const page = typeof window === "undefined" ? null : window;
  page?.addEventListener("focus", again);
  page?.addEventListener("online", again);
  page?.document.addEventListener("visibilitychange", again);
  const look = setInterval(again, parts.lookEvery ?? LOOK_EVERY);
  // Their board, and for someone who only looks, the marks: read again when there is something new.
  const layers = [
    { watch: watching(parts.work), layer: undefined },
    { watch: canMark ? null : watching(parts.marks), layer: "marks" as const },
  ];
  const stops = layers.flatMap(({ watch, layer }) =>
    watch ? [onNews(watch, workAddress(userId, workId, layer), refresh)] : [],
  );

  return {
    c,
    studentName: students.find((s) => s.id === work.studentId)?.name ?? "A student",
    work,
    set: lookSet(work),
    canMark,
    workspace,
    sync,
    state: () => now,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    refresh,
    async close() {
      if (closed) return;
      closed = true;
      clearInterval(look);
      stops.forEach((stop) => stop());
      page?.removeEventListener("focus", again);
      page?.removeEventListener("online", again);
      page?.document.removeEventListener("visibilitychange", again);
      listeners.clear();
      await sync?.close();
    },
  };
}
