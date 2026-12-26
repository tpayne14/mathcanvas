/**
 * The class's room as this device knows it: a store fed by the socket. Staff change things with the calls in
 * endpoints.ts and see the result here. What a student says (stuck, an answer) is said again after a reconnect, because
 * the room keeps neither.
 */
import { createStore } from "zustand/vanilla";
import type { ServerMessage, StaffState, StudentState } from "../../../../shared/live";
import type { Answer } from "../../../../shared/questions";
import { onSignedOut } from "../api";
import { api } from "../endpoints";
import { liveConnection, socketUrl, type SocketLike } from "./connection";

export interface LiveStore {
  connected: boolean;
  /** How many times the room has been reached: on a new one, fetch again what pokes may have missed. */
  joined: number;
  /** The last state heard, kept while reconnecting. */
  room: StaffState | StudentState | null;
  /** Staff: the latest change number of each student's work poked about. */
  pokes: Record<string, number>;
  /** Staff: how many times each student's work has been said to have new answers. */
  answered: Record<string, number>;
  /** Staff: how many times each student's work has been said to have new help on it. */
  helped: Record<string, number>;
  /** The number of the latest change to what is shown: read it again when this moves. */
  shownSeq: number | null;
}

const sinceOf = (room: LiveStore["room"]) =>
  room?.role === "staff" ? (room.shown?.since ?? null) : (room?.shown ?? null);

export interface LiveOptions {
  classId: string;
  /** Who is signed in: the teacher's or aide's user id, or the student's id. */
  as: string;
  calls?: Pick<typeof api, "liveStuck" | "liveAnswer">;
  connect?: (url: string) => SocketLike;
}

export function openLive({ classId, as, calls = api, connect }: LiveOptions) {
  const store = createStore<LiveStore>(() => ({
    connected: false,
    joined: 0,
    room: null,
    pokes: {},
    answered: {},
    helped: {},
    shownSeq: null,
  }));
  // What this student has said, to say again.
  let stuck = false;
  let answered: { asked: number; answer: Answer } | null = null;
  /** The next state is the first of a new socket. */
  let fresh = true;

  const sendStuck = (value: boolean) => calls.liveStuck(as, classId, value);
  const sendAnswer = (asked: number, answer: Answer) => calls.liveAnswer(as, classId, asked, answer);

  const student = (next: StudentState) => {
    const before = store.getState().room;
    if (fresh) {
      // A failure here is put right by the next reconnect; the screen shows what the room says.
      if (stuck && !next.stuck)
        void sendStuck(true).then(
          () => patch({ stuck: true }),
          () => {},
        );
      if (answered && next.question?.asked === answered.asked) {
        void sendAnswer(answered.asked, answered.answer).catch(() => {});
      }
    } else if (before?.role === "student" && before.stuck && !next.stuck) {
      // Cleared, by the teacher or from another page of theirs.
      stuck = false;
    }
    if (next.question?.asked !== answered?.asked) answered = null;
  };

  const patch = (change: Partial<StudentState>) =>
    store.setState(({ room }) => (room?.role === "student" ? { room: { ...room, ...change } } : {}));

  const heard = (message: ServerMessage) => {
    if (message.type === "state") {
      if (message.role === "student") student(message);
      store.setState(({ joined, room }) => ({
        room: message,
        ...(fresh && { joined: joined + 1 }),
        // Something else is shown now: its changes are numbered afresh.
        ...(sinceOf(room) !== sinceOf(message) && { shownSeq: null }),
      }));
      fresh = false;
    } else if (message.type === "student") {
      store.setState(({ room }) => {
        if (room?.role !== "staff") return {};
        const others = room.students.filter((s) => s.id !== message.id);
        return { room: { ...room, students: message.student ? [...others, message.student] : others } };
      });
    } else if (message.type === "shown") {
      store.setState({ shownSeq: message.seq });
    } else if (message.type === "helped") {
      const { workId } = message;
      store.setState(({ helped }) => ({ helped: { ...helped, [workId]: (helped[workId] ?? 0) + 1 } }));
    } else if (message.type === "answers") {
      const { workId } = message;
      store.setState(({ answered }) => ({ answered: { ...answered, [workId]: (answered[workId] ?? 0) + 1 } }));
    } else if (message.type === "poke") {
      store.setState(({ pokes }) => ({ pokes: { ...pokes, [message.workId]: message.seq } }));
    }
  };

  const close = liveConnection({
    url: socketUrl(`classes/${encodeURIComponent(classId)}/live?as=${encodeURIComponent(as)}`),
    onMessage: heard,
    onConnected(connected) {
      if (!connected) fresh = true;
      store.setState({ connected });
    },
    ...(connect && { connect }),
  });

  /** Nothing of the class stays behind (a shared device). */
  const stop = () => {
    unlisten();
    close();
    stuck = false;
    answered = null;
    store.setState({ connected: false, joined: 0, room: null, pokes: {}, answered: {}, helped: {}, shownSeq: null });
  };
  const unlisten = onSignedOut(() => stop());

  return {
    store,
    stop,
    /** For a student: rejects if the server didn't take it. It is said again on reconnecting either way. */
    async setStuck(value: boolean) {
      stuck = value;
      await sendStuck(value);
      patch({ stuck: value });
    },
    async answer(asked: number, answer: Answer) {
      answered = { asked, answer };
      await sendAnswer(asked, answer);
    },
  };
}
