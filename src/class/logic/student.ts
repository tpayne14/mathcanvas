/** The student's side of /join: who is here, the ways of joining, waiting to be let in, and signing out. */
import { create } from "zustand";
import { CLASS_CODE_LENGTH, normalizeCode, PERSONAL_CODE_LENGTH } from "../../../shared/join";
import type { StudentMe } from "../../../shared/replies";
import { checkName, type NameProblem } from "../../../shared/roster";
import { noteStudent, settingsNow, studentRecord, wipeStudent } from "../../persistence/studentDevice";
import { failureOf, type Failure } from "./api";
import { takeCardFromAddress, type Card } from "./cardLink";
import { sendWaiting } from "./boards/outbox";
import { browserParts, studentNames } from "./boards/device";
import { api } from "./endpoints";
import { poll } from "./poll";
import { noteSite, startFailure } from "./session";
import { transportTo } from "./sync/transport";
import { sendWaitingAnswers } from "./work/answers";

export type StudentState =
  | { status: "loading" }
  | { status: "unavailable" }
  | { status: "failed"; failure: Failure }
  /** `teacher`: a teacher signed in on this browser, whom joining would sign out. */
  | { status: "out"; teacher: string | null; ended: boolean }
  /** Asked to join by class code, and not answered yet. `me`: already signed in, asking to join another class. */
  | { status: "waiting"; me: StudentMe | null }
  | { status: "in"; me: StudentMe };

export interface Joining {
  state: StudentState;
  /** A card from the address or the camera, waiting for the student to say go. In memory only. */
  card: Card | null;
  /** What to say after something happened ("refused", "expired", "signed-out"). */
  said: "refused" | "expired" | "signed-out" | "unreadable-card" | null;
}

export const useStudent = create<Joining>(() => ({ state: { status: "loading" }, card: null, said: null }));
const set = (part: Partial<Joining>) => useStudent.setState(part);

/** The settings as they were before this student changed any. */
let settingsBefore: string | null = null;
/** Set on leaving a page: "signed out" is said once by the page that follows. */
const SAID = "mathcanvas-join-said";

/** Reads the card out of the address. Called first, and whenever the part after `#` changes. */
export function takeCard(): void {
  const found = takeCardFromAddress();
  if (found.kind === "card") set({ card: found.card, said: null });
  else if (found.kind === "unreadable") set({ said: "unreadable-card" });
}

async function signedIn(me: StudentMe) {
  await noteStudent(me.student.id, me.sharedDevice, settingsBefore);
  sendWhatWaits(me.student.id);
}

/**
 * Whatever this student left unsent on this device (changes to their boards, answers, a hand-in) goes now, not when
 * the work happens to be opened. Never waited for: the page doesn't stand still for it, and a failure only means it is
 * tried again when the work is opened or this page is next opened.
 */
function sendWhatWaits(studentId: string): void {
  void sendWaiting(
    studentNames(studentId),
    (board) => transportTo({ path: `work/${encodeURIComponent(board)}`, as: studentId, clocks: true }),
    browserParts(),
  ).catch(() => {});
  void sendWaitingAnswers(studentId).catch(() => {});
}

/** Nobody is signed in: what a student left here goes, if their time is over. */
async function signedOut(): Promise<boolean> {
  const record = studentRecord();
  if (!record) return false;
  await wipeStudent(record);
  // Whoever signs in next on this same page leaves the device as it is now.
  settingsBefore = settingsNow();
  return true;
}

/** Who is here now. */
async function who(): Promise<{ me: StudentMe } | { teacher: string | null }> {
  try {
    return { me: await api.studentMe() };
  } catch (caught) {
    const failure = failureOf(caught);
    if (failure === "signed_out") return { teacher: null };
    // Signed in, but not a student: a teacher.
    if (failure === "not_found") {
      try {
        return { teacher: (await api.me()).user.name };
      } catch {
        return { teacher: null };
      }
    }
    throw caught;
  }
}

/** A request this browser made that is still waiting, or has just been answered. */
async function askedBefore(): Promise<"waiting" | "admitted" | "refused" | null> {
  try {
    return (await api.waitingAnswer()).status;
  } catch (caught) {
    if (failureOf(caught) === "not_found") return null;
    throw caught;
  }
}

export async function loadStudent(): Promise<void> {
  takeCard();
  if (!studentRecord()) settingsBefore = settingsNow();
  try {
    const said = sessionStorage.getItem(SAID);
    sessionStorage.removeItem(SAID);
    if (said === "signed-out") set({ said: "signed-out" });
  } catch {
    // Without storage nothing is said.
  }
  try {
    noteSite(await api.providers());
  } catch (caught) {
    const session = startFailure(failureOf(caught));
    set({
      state: session.status === "unavailable" ? session : { status: "failed", failure: failureOf(caught) },
    });
    return;
  }
  await refresh();
}

let looking: Promise<void> = Promise.resolve();

/**
 * Looks again at who is here and whether anything is waiting. One look at a time: several parts of the page notice a
 * sign-in ending at once (the sign-in check, the work list), and a second look must not undo what the first said.
 */
export function refresh(): Promise<void> {
  looking = looking.then(look);
  return looking;
}

async function look(): Promise<void> {
  try {
    let found = await who();
    const answer = await askedBefore();
    if (answer === "admitted") found = await who();
    if (answer === "refused") set({ said: "refused" });
    if ("me" in found) {
      await signedIn(found.me);
      set({
        state: answer === "waiting" ? { status: "waiting", me: found.me } : { status: "in", me: found.me },
      });
      return;
    }
    // The first look cleared the device; one straight after it still says the sign-in ended.
    const before = useStudent.getState().state;
    const ended = (await signedOut()) || (before.status === "out" && before.ended);
    set({
      state: answer === "waiting" ? { status: "waiting", me: null } : { status: "out", teacher: found.teacher, ended },
    });
  } catch (caught) {
    set({ state: { status: "failed", failure: failureOf(caught) } });
  }
}

/** Why a try didn't work. */
export type JoinProblem = "wrong-card" | "wrong-code" | "no-such-class" | "not-a-code" | NameProblem | Failure;

const problem = (caught: unknown, notFound: JoinProblem): JoinProblem => {
  const failure = failureOf(caught);
  return failure === "not_found" ? notFound : failure;
};

/**
 * `shared` is the student's answer for an own-device card. A shared card is never asked about: it is a shared sign-in.
 */
export async function joinWithCard(card: Card, shared: boolean): Promise<JoinProblem | null> {
  try {
    await api.joinWithCard(card.secret, card.own ? shared : true);
  } catch (caught) {
    return problem(caught, "wrong-card");
  }
  set({ card: null, said: null });
  await refresh();
  return null;
}

export async function joinWithCode(typed: string, shared: boolean): Promise<JoinProblem | null> {
  const code = normalizeCode(typed, PERSONAL_CODE_LENGTH);
  if (!code) return "not-a-code";
  try {
    await api.joinWithCode(code, shared);
  } catch (caught) {
    return problem(caught, "wrong-code");
  }
  set({ said: null });
  await refresh();
  return null;
}

/** `name` null: a signed-in student asking to join another class as themselves. */
export async function joinWithClassCode(
  typed: string,
  name: string | null,
  shared: boolean,
): Promise<JoinProblem | null> {
  const code = normalizeCode(typed, CLASS_CODE_LENGTH);
  if (!code) return "not-a-code";
  let checked: string | undefined;
  if (name !== null) {
    const result = checkName(name);
    if ("problem" in result) return result.problem;
    checked = result.name;
  }
  try {
    await api.askToJoin(code, shared, checked);
  } catch (caught) {
    return problem(caught, "no-such-class");
  }
  const { state } = useStudent.getState();
  set({ said: null, state: { status: "waiting", me: state.status === "in" ? state.me : null } });
  return null;
}

/** While waiting: asks for the teacher's answer every few seconds the page is on screen. */
export function watchWaiting(): () => void {
  return poll(
    async () => {
      const answer = await askedBefore();
      if (answer === "waiting") return;
      if (answer === null) set({ said: "expired" });
      if (answer === "refused") set({ said: "refused" });
      await refresh();
    },
    { every: 3000 },
  );
}

export async function stopWaiting(): Promise<void> {
  await api.stopWaiting();
  await refresh();
}

/** While signed in: notices a sign-in that has run out or been ended by a teacher. */
export function watchSignedIn(): () => void {
  return poll(
    async () => {
      try {
        await api.studentMe();
      } catch (caught) {
        const failure = failureOf(caught);
        if (failure !== "signed_out" && failure !== "not_found") throw caught;
        await refresh();
      }
    },
    { every: 30_000 },
  );
}

export async function confirmNotice(): Promise<Failure | null> {
  try {
    await api.confirmNotice();
  } catch (caught) {
    return failureOf(caught);
  }
  await refresh();
  return null;
}

/** Ends the sign-in, clears this student's things, and starts the page afresh so nothing stays in memory. */
export async function signOutStudent(): Promise<Failure | null> {
  try {
    await api.signOut();
  } catch (caught) {
    // Still signed in: saying otherwise would leave the next person signed in as them.
    return failureOf(caught);
  }
  const record = studentRecord();
  if (record) await wipeStudent(record);
  try {
    sessionStorage.setItem(SAID, "signed-out");
  } catch {
    // Without storage nothing is said.
  }
  window.location.replace("/join");
  return null;
}

/** Another tab cleared this device: if it was this tab's student, this page is stale. */
export function staleHere(): boolean {
  const { state } = useStudent.getState();
  const me = state.status === "in" || state.status === "waiting" ? state.me : null;
  return me !== null && studentRecord()?.id !== me.student.id;
}
