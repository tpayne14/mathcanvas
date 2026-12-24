/** The words about boards saved online. */
import type { Status } from "../../logic/sync/sync";
import { nearlyFull } from "../../logic/boards/library";

export function size(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${Math.round((bytes / 1024 ** 3) * 10) / 10} GB`;
  if (bytes >= 1024 ** 2) return `${Math.round((bytes / 1024 ** 2) * 10) / 10} MB`;
  return `${Math.ceil(bytes / 1024)} KB`;
}

export interface Said {
  words: string;
  /** It needs saying on the board too, not only in the menu. */
  warn: boolean;
}

/** Where the work is, from what the queue knows. */
export function where({ device, server, unsent }: Status): Said {
  if (device === "failed")
    return {
      words: "Not saved: this device can't save it (it may be full). Keep this page open and save a copy to a file.",
      warn: true,
    };
  const here = unsent ? "Saved on this device, waiting to send." : "Saved on this device.";
  switch (server) {
    case "synced":
      return { words: "Saved online.", warn: false };
    case "waiting":
      return { words: device === "saving" ? "Saving on this device…" : here, warn: false };
    case "checking":
      return { words: `${here} Checking online…`, warn: false };
    case "offline":
      return { words: `No internet. ${here}`, warn: unsent > 0 };
    case "server":
      return { words: `The server isn't answering. ${here} Trying again.`, warn: unsent > 0 };
    case "signed_out":
      return { words: `Not signed in. ${here} Sign in again as the same person to send it.`, warn: true };
    case "full":
      return {
        words: `No room left online. ${here} A board can hold 20 MB, pictures included, and all your boards 1 GB. Delete what you don't need, then try again.`,
        warn: true,
      };
    case "gone":
      return { words: "This board isn't online any more. It's kept on this device.", warn: true };
    case "locked":
      return { words: `Locked: changes aren't sent. ${here}`, warn: true };
  }
}

/** What else needs saying: changes the server couldn't take, and room running out. */
export function also({ bad, usage }: Status): string[] {
  const said: string[] = [];
  if (bad)
    said.push(
      `The server couldn't take ${bad === 1 ? "1 change" : `${bad} changes`}. ${bad === 1 ? "It is" : "They are"} kept on this device.`,
    );
  if (usage && nearlyFull(usage)) said.push(roomWords(usage.used, usage.limit));
  else if (usage && nearlyFull({ used: usage.boardUsed, limit: usage.boardLimit }))
    said.push(`This board is nearly full: ${size(usage.boardUsed)} of ${size(usage.boardLimit)}.`);
  return said;
}

export function roomWords(used: number, limit: number): string {
  if (used >= limit) return `Your online room is full: ${size(used)} of ${size(limit)}.`;
  return `Your online room is almost full: ${size(used)} of ${size(limit)}.`;
}
