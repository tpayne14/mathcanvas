/** The words of the live screens. */
import type { Presence } from "../../logic/live/wall";

export const PRESENCE: Record<Presence, string> = {
  stuck: "I'm stuck",
  here: "Here",
  away: "Away",
};

export const PAUSE_CLOCKS = "Timed tests stop their clocks while paused.";
export const PAUSED_NOTE = "All screens are paused. Students see their own board, dimmed, with your message.";
export const SUPPORTS_NOTE = "These are math tools. Access supports, like read aloud, are never switched off.";
export const CONNECTING = "Connecting to the class…";
export const CONNECTED = "Connected.";

export const HELPING = (name: string) =>
  `You are writing on ${name}'s board, on a layer of your own. ${name} sees it at once.`;
export const SHUT = {
  handed_in: "This work is handed in, so it can't be changed.",
  time: "Time is up on this work, so it can't be changed.",
};

export const ASK_KINDS = [
  { value: "short", label: "Short answer" },
  { value: "number", label: "Number or equation" },
  { value: "yes", label: "Yes or no" },
  { value: "abc", label: "A, B or C" },
] as const;
export type AskKind = (typeof ASK_KINDS)[number]["value"];
