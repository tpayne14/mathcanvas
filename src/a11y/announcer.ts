import { create } from "zustand";

export interface Message {
  readonly text: string;
  readonly seq: number;
}

export const useAnnouncements = create<{ polite: Message; assertive: Message }>(() => ({
  polite: { text: "", seq: 0 },
  assertive: { text: "", seq: 0 },
}));

let seq = 0;

/**
 * Speaks a message through the screen reader's live region. Use "assertive"
 * only for errors the student must hear right away.
 */
export function announce(text: string, priority: "polite" | "assertive" = "polite"): void {
  useAnnouncements.setState({ [priority]: { text, seq: ++seq } });
}

const NO_BREAK_SPACE = String.fromCharCode(0xa0);

/** Alternates a trailing no-break space so repeating the same message is still announced. */
export function renderMessage(message: Message): string {
  return message.text ? `${message.text}${message.seq % 2 ? NO_BREAK_SPACE : ""}` : "";
}
