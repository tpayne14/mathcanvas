/**
 * The class rooms a signed-in student is in on this page: one for the class of the work that is open, or one for each of
 * their classes on their home. Fed by the live store (live.ts); it adds what the screens need to remember: whether the
 * student stepped away from what is shown, what they asked for and answered, and how that went. Logic only: the words
 * are the screens'.
 *
 * A reload or a move between the home and a work opens new sockets, and the room keeps neither "stuck" nor an answer
 * past its sockets, so both are kept in this tab's session storage and said again.
 */
import { createStore } from "zustand/vanilla";
import type { StudentState } from "../../../../shared/live";
import { parseAnswerValue, type Answer } from "../../../../shared/questions";
import { openLive } from "./live";

export type Sending = "sending" | "sent" | "waiting";

export interface ClassNow {
  connected: boolean;
  /** The last state heard, or null before the first. */
  room: StudentState | null;
  /** Moves when what is shown has a change. */
  shownSeq: number | null;
  /** What the student asked for that the room doesn't say yet (null: the room is right). */
  wanted: boolean | null;
  /** The answer to the question now asked. */
  answered: { asked: number; answer: Answer; sending: Sending } | null;
}

export interface Rooms {
  classes: Record<string, ClassNow>;
  /** The `since` of a show the student stepped back from, to look at their own work. */
  away: number | null;
  /** The class whose quick question is open as a card over a board. It opens when a question arrives. */
  dialog: string | null;
  /** Something that was here went: a show stopped, or a question was closed. Each is told once. */
  ended: { what: "show" | "question"; n: number } | null;
}

const EMPTY: ClassNow = { connected: false, room: null, shownSeq: null, wanted: null, answered: null };

type Live = ReturnType<typeof openLive>;
export type OpenLive = (options: {
  classId: string;
  as: string;
}) => Pick<Live, "store" | "stop" | "setStuck" | "answer">;

export type Memory = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const tabMemory = (): Memory | null => {
  try {
    return sessionStorage;
  } catch {
    return null;
  }
};

export const stuckOf = (now: ClassNow) => now.wanted ?? now.room?.stuck ?? false;

/** The show a student is in, if any: the first of their rooms that has one. */
export function showingIn({ classes }: Rooms) {
  for (const [classId, { room, shownSeq }] of Object.entries(classes)) {
    if (room && room.shown !== null) return { classId, since: room.shown, kind: room.shownKind, shownSeq };
  }
  return null;
}

/** Whether the screen is to show what the teacher shows, rather than the student's own. */
export const viewingShown = (rooms: Rooms) => {
  const showing = showingIn(rooms);
  return showing && showing.since !== rooms.away ? showing : null;
};

/** The pause in force, with the teacher's words ("" for none). */
export function pausedIn({ classes }: Rooms): { words: string } | null {
  for (const { room } of Object.values(classes)) if (room?.paused) return { words: room.words };
  return null;
}

export function createStudentRooms(open: OpenLive = openLive, memory: Memory | null = tabMemory()) {
  const store = createStore<Rooms>(() => ({ classes: {}, away: null, dialog: null, ended: null }));
  const lives = new Map<string, { live: ReturnType<OpenLive>; stop(): void }>();
  let as: string | null = null;

  const keyOf = (what: "stuck" | "answer", classId: string) => `mathcanvas-${what}:${as}:${classId}`;
  const kept = (key: string) => {
    try {
      return memory?.getItem(key) ?? null;
    } catch {
      return null;
    }
  };
  const keep = (key: string, value: string | null) => {
    try {
      if (value === null) memory?.removeItem(key);
      else memory?.setItem(key, value);
    } catch {
      // Blocked or full: it lasts as long as the page.
    }
  };

  const patch = (classId: string, change: Partial<ClassNow>) =>
    store.setState(({ classes }) => {
      const now = classes[classId];
      return now ? { classes: { ...classes, [classId]: { ...now, ...change } } } : {};
    });

  const gone = (what: "show" | "question") =>
    store.setState(({ ended }) => ({ ended: { what, n: (ended?.n ?? 0) + 1 } }));

  function sayStuck(classId: string, stuck: boolean) {
    const held = lives.get(classId);
    if (!held) return;
    keep(keyOf("stuck", classId), stuck ? "1" : null);
    patch(classId, { wanted: stuck });
    // A failure is put right on reconnecting; the button says what was asked until then.
    void held.live.setStuck(stuck).then(
      () => patch(classId, { wanted: null }),
      () => {},
    );
  }

  function sendAnswer(classId: string, asked: number, answer: Answer) {
    const held = lives.get(classId);
    if (!held) return;
    keep(keyOf("answer", classId), JSON.stringify({ asked, answer }));
    patch(classId, { answered: { asked, answer, sending: "sending" } });
    const after = (sending: Sending) => () => {
      if (store.getState().classes[classId]?.answered?.answer === answer)
        patch(classId, { answered: { asked, answer, sending } });
    };
    void held.live.answer(asked, answer).then(after("sent"), after("waiting"));
  }

  /** The answer given before a reload, if it is to this asking. */
  function answerBefore(classId: string, asked: number): Answer | null {
    try {
      const found = JSON.parse(kept(keyOf("answer", classId)) ?? "null") as { asked: number; answer: unknown } | null;
      return found?.asked === asked ? parseAnswerValue(found.answer) : null;
    } catch {
      return null;
    }
  }

  function hold(classId: string) {
    const live = open({ classId, as: as! });
    let joined = 0;
    const off = live.store.subscribe((state) => {
      const before = store.getState().classes[classId];
      if (!before) return;
      const room = state.room?.role === "student" ? state.room : null;
      const fresh = state.joined !== joined;
      joined = state.joined;
      patch(classId, { connected: state.connected, room, shownSeq: state.shownSeq });
      if (!room) return;
      const old = before.room;
      if (old && old.shown !== null && room.shown === null) gone("show");
      if (old?.question && !room.question) gone("question");
      if (room.question?.asked !== before.answered?.asked) patch(classId, { answered: null });
      // A new asking opens its card; a closed one takes it away.
      if (room.question && room.question.asked !== old?.question?.asked) store.setState({ dialog: classId });
      else if (!room.question && store.getState().dialog === classId) store.setState({ dialog: null });
      // Cleared by the teacher (not merely a new socket, which starts with nothing and is told again).
      if (!fresh && old?.stuck && !room.stuck) {
        keep(keyOf("stuck", classId), null);
        patch(classId, { wanted: null });
      } else if (before.wanted === room.stuck) patch(classId, { wanted: null });
      // A new page of this tab: what was said before it is said again.
      if (state.joined === 1 && fresh) {
        if (!room.stuck && kept(keyOf("stuck", classId))) sayStuck(classId, true);
        const answer = room.question && answerBefore(classId, room.question.asked);
        if (room.question && answer) sendAnswer(classId, room.question.asked, answer);
      }
    });
    lives.set(classId, {
      live,
      stop() {
        off();
        live.stop();
      },
    });
    store.setState(({ classes }) => ({ classes: { ...classes, [classId]: EMPTY } }));
  }

  function drop(classId: string) {
    lives.get(classId)?.stop();
    lives.delete(classId);
    store.setState(({ classes }) => {
      const { [classId]: _gone, ...rest } = classes;
      return { classes: rest };
    });
  }

  return {
    store,
    /** Be in exactly these classes' rooms, as this student. */
    join(studentId: string, classIds: readonly string[]) {
      if (as !== studentId) {
        for (const classId of [...lives.keys()]) drop(classId);
        store.setState({ away: null, dialog: null, ended: null });
        as = studentId;
      }
      for (const classId of [...lives.keys()]) if (!classIds.includes(classId)) drop(classId);
      for (const classId of classIds) if (!lives.has(classId)) hold(classId);
    },
    /** Out of every room. */
    leave() {
      for (const classId of [...lives.keys()]) drop(classId);
      store.setState({ away: null, dialog: null, ended: null });
      as = null;
    },
    setStuck: sayStuck,
    openQuestion(classId: string | null) {
      store.setState({ dialog: classId });
    },
    answer: sendAnswer,
    /** Back to one's own work while something is shown. */
    stepAway() {
      store.setState((state) => ({ away: showingIn(state)?.since ?? null }));
    },
    lookAgain() {
      store.setState({ away: null });
    },
  };
}

export const studentRooms = createStudentRooms();
