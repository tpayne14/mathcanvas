/**
 * A pretend network for tests: stores that send each other their Yjs updates
 * (docs/yjs-plan.md, section 9, step 4), with control over when updates arrive.
 *
 * Each store's own updates (any origin but REMOTE_ORIGIN) are queued for every
 * other store. While the network is live and both ends are online, they're
 * delivered at once. `hold()` keeps them back (batched), `offline(store)`
 * cuts one store off, and `deliver()` sends what's waiting, in order, in a
 * given order (to test arrival out of order), or merged into one update.
 */
import * as Y from "yjs";
import { createWorkspaceStore, type WorkspaceStore } from "../doc/store";
import type { WorkspaceDocument } from "../doc/types";

/** The origin of updates that came from another store. */
export const REMOTE_ORIGIN = Symbol("remote");

export interface Message {
  readonly from: WorkspaceStore;
  readonly to: WorkspaceStore;
  readonly update: Uint8Array;
}

export interface DeliverOptions {
  /** Rearranges the messages to send (all of them, or some to send now and leave the rest waiting). */
  readonly choose?: (messages: readonly Message[]) => readonly Message[];
  /** Sends each store what's waiting for it as one update made with Y.mergeUpdates. */
  readonly merge?: boolean;
}

export class Network {
  readonly stores: WorkspaceStore[] = [];
  /** Updates not delivered yet, oldest first. */
  waiting: Message[] = [];
  private live = true;
  private readonly away = new Set<WorkspaceStore>();

  /**
   * A new store on the network: the first starts from `doc`, the others from a copy of the first's Y.Doc.
   * `clientID` fixes its Y.Doc's client id, which decides which of two concurrent changes wins, so a random
   * test can replay a merge from its seed.
   */
  join(doc?: WorkspaceDocument, clientID?: number): WorkspaceStore {
    const first = this.stores[0];
    const store = createWorkspaceStore(first ? undefined : doc, { clientID });
    if (first) Y.applyUpdate(store.getState().ydoc, Y.encodeStateAsUpdate(first.getState().ydoc), REMOTE_ORIGIN);
    store.getState().ydoc.on("update", (update: Uint8Array, origin: unknown) => {
      if (origin === REMOTE_ORIGIN) return;
      for (const to of this.stores) if (to !== store) this.waiting.push({ from: store, to, update });
      if (this.live) this.deliver();
    });
    this.stores.push(store);
    // What the store wrote before it was listened to (its own `meta`, made at creation): later
    // updates build on it, and Yjs holds back an update until what it builds on has arrived.
    const own = Y.encodeStateAsUpdate(store.getState().ydoc);
    for (const to of this.stores) if (to !== store) this.waiting.push({ from: store, to, update: own });
    if (this.live) this.deliver();
    return store;
  }

  /** Keeps updates back until `deliver` or `release`. */
  hold(): void {
    this.live = false;
  }

  /** Delivers what's waiting, and from now on delivers at once. */
  release(): void {
    this.live = true;
    this.deliver();
  }

  /** Cuts a store off: nothing reaches it or leaves it until it's back online. */
  offline(store: WorkspaceStore): void {
    this.away.add(store);
  }

  /** Brings a store back; what's waiting is delivered now if the network is live. */
  online(store: WorkspaceStore): void {
    this.away.delete(store);
    if (this.live) this.deliver();
  }

  /** Delivers the waiting updates whose two ends are online (chosen and ordered by `choose`). */
  deliver(options: DeliverOptions = {}): void {
    const ready = this.waiting.filter(({ from, to }) => !this.away.has(from) && !this.away.has(to));
    const chosen = options.choose ? options.choose(ready) : ready;
    const sent = new Set(chosen);
    this.waiting = this.waiting.filter((message) => !sent.has(message));
    if (options.merge) {
      for (const to of this.stores) {
        const updates = chosen.filter((message) => message.to === to).map(({ update }) => update);
        if (updates.length) Y.applyUpdate(to.getState().ydoc, Y.mergeUpdates(updates), REMOTE_ORIGIN);
      }
    } else {
      for (const { to, update } of chosen) Y.applyUpdate(to.getState().ydoc, update, REMOTE_ORIGIN);
    }
  }
}
