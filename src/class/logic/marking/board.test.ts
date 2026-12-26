// A student's board opened to mark it: the marks are edited and sent, the student's board is only read.
import "fake-indexeddb/auto";
import { afterEach, describe, expect, it } from "vitest";
import * as Y from "yjs";
import type { ClassBody } from "../../../../shared/classes";
import type { StaffWork } from "../../../../shared/replies";
import { DEFAULT_SETTINGS } from "../../../../shared/questions";
import { createNote, createShape } from "../../../doc/factories";
import { pagesOf } from "../../../doc/types";
import { createWorkspace } from "../../../doc/workspace";
import { boardTransport, marksBoard, namesFor } from "../boards/device";
import { waitingBoards } from "../boards/outbox";
import { openBoard } from "../boards/open";
import { FakeServer } from "../sync/fake";
import { openMarkingBoard, type BoardParts, type MarkingBoard } from "./board";

const TEACHER = "teacher-kim";
const WORK = "work-1";

const aClass = (role: ClassBody["role"] = "teacher") =>
  ({
    id: "c1",
    organizationId: "o1",
    name: "Algebra 1",
    status: "active",
    role,
    endsOn: null,
    deleteOn: "2099-08-31",
  }) as ClassBody;

const staffWork = {
  id: WORK,
  studentId: "s1",
  title: "Doubles",
  settings: DEFAULT_SETTINGS,
  questions: [],
  keys: {},
  results: {},
  marks: {},
} as unknown as StaffWork;

/** A student's board on the server, with a rectangle on it, on a page of its own if asked. */
function studentBoard({ pages = false } = {}) {
  const server = new FakeServer(TEACHER);
  const workspace = createWorkspace(() => false);
  workspace.actions.addObjects([createShape({ id: "theirs", kind: "rectangle", position: { x: 0, y: 0 } })]);
  if (pages) workspace.actions.addPage("Page two");
  server.kept.set("given", Y.encodeStateAsUpdate(workspace.store.getState().ydoc));
  return { server, workspace };
}

const opened: MarkingBoard[] = [];
afterEach(async () => {
  await Promise.all(opened.splice(0).map((b) => b.close()));
  indexedDB.deleteDatabase(namesFor(TEACHER).queue);
  indexedDB.deleteDatabase(namesFor(TEACHER).cache);
});

async function open(work: FakeServer, marks: FakeServer, role?: ClassBody["role"], parts: BoardParts = {}) {
  const board = await openMarkingBoard(TEACHER, "c1", WORK, {
    api: {
      class: async () => aClass(role),
      students: async () => ({ students: [{ id: "s1", name: "Ana R." }] }) as never,
      staffWork: async () => staffWork,
    },
    work: work.transport(TEACHER),
    marks: marks.transport(TEACHER),
    lookEvery: 1e9,
    ...parts,
  });
  opened.push(board);
  return board;
}

describe("a student's board opened to mark it", () => {
  it("shows their board underneath and sends only the marks", async () => {
    const { server: work } = studentBoard();
    const marks = new FakeServer(TEACHER);
    const board = await open(work, marks);
    expect(board.studentName).toBe("Ana R.");
    expect(board.state().under?.order).toEqual(["theirs"]);
    expect(board.workspace.store.getState().doc.order).toEqual([]);

    board.workspace.actions.addObjects([createNote({ text: "Check line 2", position: { x: 0, y: 0 } })]);
    await board.sync!.sync.kept();
    await board.sync!.sync.send();
    expect(marks.kept.size).toBe(1);
    expect(work.asked).toEqual([]);
  });

  it("follows the student's board", async () => {
    const { server: work, workspace } = studentBoard();
    const board = await open(work, new FakeServer(TEACHER));
    const before = board.state().under;
    await board.refresh();
    expect(board.state().under).toBe(before);
    workspace.actions.addObjects([createShape({ id: "more", kind: "ellipse", position: { x: 9, y: 9 } })]);
    work.kept.set("later", Y.encodeStateAsUpdate(workspace.store.getState().ydoc));
    await board.refresh();
    expect(board.state().under?.order).toEqual(["theirs", "more"]);
    work.offline = true;
    await board.refresh();
    expect(board.state()).toMatchObject({ unread: true });
    expect(board.state().under?.order).toEqual(["theirs", "more"]);
  });

  it("gives the marks the pages the work has", async () => {
    const { server: work, workspace } = studentBoard({ pages: true });
    const board = await open(work, new FakeServer(TEACHER));
    const theirs = pagesOf(workspace.store.getState().doc);
    expect(theirs).toHaveLength(2);
    expect(pagesOf(board.workspace.store.getState().doc)).toEqual(theirs);
  });

  it("lets someone who may not mark look, and sends nothing", async () => {
    const { server: work } = studentBoard();
    const marks = new FakeServer(TEACHER);
    const written = createWorkspace(() => false);
    written.actions.addObjects([createNote({ text: "Good", position: { x: 0, y: 0 } })]);
    marks.kept.set("one", Y.encodeStateAsUpdate(written.store.getState().ydoc));
    const board = await open(work, marks, null);
    expect(board.canMark).toBe(false);
    expect(board.sync).toBeNull();
    expect(board.workspace.store.getState().doc.order).toHaveLength(1);
    expect(board.workspace.store.getState().readOnly).toBe(true);
    expect(marks.asked).toEqual([]);
  });

  it("can't be opened with no internet and nothing of the marks on the device", async () => {
    const { server: work } = studentBoard();
    const marks = new FakeServer(TEACHER);
    marks.offline = true;
    await expect(open(work, marks)).rejects.toMatchObject({ code: "offline" });
  });

  it("keeps unsent marks in the teacher's queue, which sends them to the work's marks layer", async () => {
    const { server: work } = studentBoard();
    const marks = new FakeServer(TEACHER);
    const board = await open(work, marks, "teacher", {
      open: (userId, id, workspace, transport) => openBoard(userId, id, workspace, transport),
    });
    marks.offline = true;
    board.workspace.actions.addObjects([createNote({ text: "Later", position: { x: 0, y: 0 } })]);
    await board.sync!.sync.kept();
    expect((await waitingBoards(namesFor(TEACHER))).get(marksBoard(WORK))).toBe(1);

    const asked: string[] = [];
    const real = globalThis.fetch;
    globalThis.fetch = (async (path: string) => {
      asked.push(path);
      return Response.json({ seq: 1 });
    }) as typeof fetch;
    try {
      await boardTransport(TEACHER, marksBoard(WORK)).send({ id: "c1", bytes: new Uint8Array([1]), deviceAt: 1 });
    } finally {
      globalThis.fetch = real;
    }
    expect(asked[0]).toMatch(/^\/api\/work\/work-1\/updates\?id=c1&as=teacher-kim&layer=marks&deviceAt=1&sentAt=\d+$/);
  });
});

describe("looking again at a board being marked", () => {
  it("brings in their new answers, their hand-in and the typed marks", async () => {
    const { server: work } = studentBoard();
    let held = staffWork;
    const board = await open(work, new FakeServer(TEACHER), undefined, {
      api: {
        class: async () => aClass(),
        students: async () => ({ students: [] }) as never,
        staffWork: async () => held,
      },
    });
    let told = 0;
    board.subscribe(() => told++);
    await board.refresh();
    expect(told).toBe(0);
    held = {
      ...staffWork,
      status: "handed_in",
      results: { q1: { verdict: "right", answer: { text: "6" } } },
      marks: { "": { done: true, points: null, comment: "Good", by: "u", at: 1 } },
    } as unknown as StaffWork;
    await board.refresh();
    expect(told).toBe(1);
    expect(board.state().work.status).toBe("handed_in");
    expect(board.work.marks[""]!.comment).toBe("Good");
    expect(board.set.getState().answers).toEqual({ q1: { text: "6" } });
  });
});
