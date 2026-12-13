import { create } from "zustand";
import { useSettings } from "../settings/settings";
import { chunkText, speak, stopSpeaking } from "./speech";

/**
 * Reading in parts (roadmap 2.18, Track I step I1): a word problem is said one part at a time, and the student
 * chooses when the next part comes, so they set the pace. A part is a sentence; a long one breaks at a comma. It
 * never starts by itself and never goes on by itself (SPEC section 7: never auto-start audio).
 */

/** The longest a part is before it is broken at a comma or space. */
export const PART_MAX = 160;

/** The parts of a text, in order, with the spaces trimmed off. Their words joined are the text's words. */
export function readingParts(text: string): string[] {
  return chunkText(text, PART_MAX)
    .map((c) => c.text.trim())
    .filter(Boolean);
}

export interface PartsState {
  readonly parts: readonly string[];
  readonly index: number;
  /** True from "read in parts" until it is stopped or the last part has been said. */
  readonly active: boolean;
}

export const usePartReading = create<PartsState>(() => ({ parts: [], index: 0, active: false }));

function say(index: number): void {
  const { parts } = usePartReading.getState();
  const part = parts[index];
  if (part === undefined) return;
  usePartReading.setState({ index });
  const { speechRate, voiceURI } = useSettings.getState();
  speak(part, { rate: speechRate, voiceURI });
}

export type PartsOutcome = { readonly ok: boolean; readonly message: string };

/** Starts reading `text` in parts, and says the first. */
export function startParts(text: string): PartsOutcome {
  const parts = readingParts(text);
  if (!parts.length) return { ok: false, message: "There's nothing to read." };
  usePartReading.setState({ parts, index: 0, active: true });
  say(0);
  return { ok: true, message: parts.length === 1 ? "Reading it, there's one part" : `Part 1 of ${parts.length}` };
}

function inactive(): PartsOutcome {
  return { ok: false, message: "Nothing is being read in parts. Say “read in parts” first." };
}

export function nextPart(): PartsOutcome {
  const { parts, index, active } = usePartReading.getState();
  if (!active) return inactive();
  if (index >= parts.length - 1) return { ok: false, message: "That was the last part." };
  say(index + 1);
  return { ok: true, message: `Part ${index + 2} of ${parts.length}` };
}

export function previousPart(): PartsOutcome {
  const { parts, index, active } = usePartReading.getState();
  if (!active) return inactive();
  if (index <= 0) return { ok: false, message: "That's the first part." };
  say(index - 1);
  return { ok: true, message: `Part ${index} of ${parts.length}` };
}

export function repeatPart(): PartsOutcome {
  const { parts, index, active } = usePartReading.getState();
  if (!active) return inactive();
  say(index);
  return { ok: true, message: `Part ${index + 1} of ${parts.length} again` };
}

/** Stops the reading and puts the controls away. */
export function endParts(): void {
  usePartReading.setState({ parts: [], index: 0, active: false });
  stopSpeaking();
}
