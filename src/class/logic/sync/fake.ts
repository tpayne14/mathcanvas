/** A server standing in for tests: keeps each change once, in order, and answers as it is told to. Not in the app. */
import * as Y from "yjs";
import type { Problem, Transport } from "./transport";

export class FakeServer {
  /** The changes kept, in order, by id. */
  readonly kept = new Map<string, Uint8Array>();
  /** Each request to keep something, as it arrived. */
  readonly asked: { as: string; id: string; bytes: Uint8Array }[] = [];
  /** Who is signed in on the browser that asks; null: nobody. */
  signedIn: string | null;
  full = false;
  gone = false;
  locked = false;
  offline = false;
  broken = false;
  /** Answers lost on the way back: the next this many requests are kept, and answered as not arrived. */
  lose = 0;
  /** Ids of changes to call bad. */
  refuses: (bytes: Uint8Array) => boolean = () => false;

  constructor(readonly owner: string) {
    this.signedIn = owner;
  }

  private problem(as: string): Problem | null {
    if (this.offline) return "offline";
    if (this.broken) return "server";
    if (this.signedIn !== as || as !== this.owner) return "signed_out";
    if (this.gone) return "gone";
    return null;
  }

  /** The board as the server holds it. */
  doc(): Y.Doc {
    const doc = new Y.Doc();
    for (const bytes of this.kept.values()) Y.applyUpdate(doc, bytes);
    return doc;
  }

  transport(as: string): Transport {
    return {
      send: async ({ id, bytes }) => {
        const problem = this.problem(as);
        if (problem) return { kind: problem };
        this.asked.push({ as, id, bytes: bytes.slice() });
        if (!this.kept.has(id)) {
          if (this.locked) return { kind: "locked" };
          if (this.full) return { kind: "full" };
          if (this.refuses(bytes)) return { kind: "bad" };
          this.kept.set(id, bytes.slice());
        }
        if (this.lose > 0) {
          this.lose--;
          return { kind: "offline" };
        }
        return { kind: "kept" };
      },
      pull: async (after) => {
        const problem = this.problem(as);
        if (problem) return { kind: problem };
        const all = [...this.kept.values()];
        return {
          kind: "updates",
          updates: {
            latest: all.length,
            more: false,
            updates: all.slice(after).map((data, i) => ({ seq: after + i + 1, data })),
          },
        };
      },
    };
  }
}
