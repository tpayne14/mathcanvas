/** What a student reads about where their work is. Short, everyday words. */
import type { Status } from "../../logic/sync/sync";
import type { WorkState } from "../../logic/work/open";
import type { TimeLeft } from "../../logic/work/timer";
import { markWords } from "./words";

export const TIMES_UP = "Time's up. Your test was handed in.";

/** Where the work is: saved, sending, offline, handed in. `back`: it was offline a moment ago and is sent now. */
export function workWords(state: WorkState, board: Status, back: boolean): { words: string; warn: boolean } {
  const { shows, view } = state;
  if (board.device === "failed")
    return { words: "Not saved. This device can't keep it. Keep this page open.", warn: true };
  const late = shows.late && (shows.handIn || shows.handInAgain) ? " Late." : "";
  const offline = state.offline || board.server === "offline";
  if (state.handingIn)
    return {
      words: offline
        ? "No internet. Your hand-in is saved on this device and goes when you're back online."
        : "Handing in…",
      warn: offline,
    };
  if (shows.status === "handed_in")
    return {
      words: shows.locked ? "Handed in. You can look but not change it." : "Handed in. You can still change it.",
      warn: false,
    };
  if (offline) return { words: `No internet. Saved on this device.${late}`, warn: true };
  const sending = state.sending.status === "sending" || state.sending.pending.entries > 0 || board.unsent > 0;
  if (sending && board.server !== "locked") return { words: `Sending…${late}`, warn: false };
  if (shows.status === "returned")
    return {
      words: `Sent back to fix${view.mark && shows.mark ? `: ${markWords(view.mark)}` : ""}.${late}`,
      warn: false,
    };
  if (back) return { words: `Back online. Sent.${late}`, warn: false };
  return { words: `Saved${late ? "." : ""}${late}`, warn: false };
}

export const CLOCK_PAUSED = "Your test's clock is paused.";
export const CLOCK_GOES_ON = "Your test's clock is going again.";

/** The test's time, for the screen: "18 minutes left, with your extra time", "Paused: …" while the clock stands. */
export function timeWords(time: TimeLeft, extra: boolean, paused = false): string {
  const left =
    time.total >= 60
      ? `${Math.ceil(time.total / 60)} ${Math.ceil(time.total / 60) === 1 ? "minute" : "minutes"} left`
      : `${time.total} ${time.total === 1 ? "second" : "seconds"} left`;
  const words = extra ? `${left}, with your extra time` : left;
  return paused ? `Paused: ${words}` : words;
}

/** What is read out as the time goes (only now and then: see `worthSaying`). */
export function timeSaid(time: TimeLeft): string {
  return time.total >= 60
    ? `${time.total / 60} ${time.total === 60 ? "minute" : "minutes"} left`
    : `${time.total} seconds left`;
}

export const MARKS_SHOWN = "Your teacher's marks are shown on your board.";
export const HELP_SHOWN = "Your teacher wrote on your board to help.";
export const HIDE_TEACHER = "Hide your teacher's marks";
export const SHOW_TEACHER = "Show your teacher's marks";
export const TEACHER_HIDDEN = "Your teacher's marks are hidden.";
export const TEACHER_ADDED = "Your teacher added something. Show it?";
export const SHOW_IT = "Show it";
export const NOTHING_OF_TEACHERS = "Your teacher hasn't written anything on your board.";
