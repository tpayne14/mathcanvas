/**
 * The property test of the queue (step F3), run against the stand-in server and against the real Worker: two devices,
 * two tabs each, editing at random while requests fail, answers are lost, tabs are closed, people sign out and in and
 * the room runs out and comes back. At the end both devices and the server must hold the same board, and nothing that
 * was called kept may be missing. Not in the app.
 */
import fc from "fast-check";
import { expect } from "vitest";
import * as Y from "yjs";
import { createSync, type Sync } from "./sync";
import type { Transport } from "./transport";

export interface World {
  /** The board's id, and whose it is. */
  board: string;
  /** A way to the server, as the owner or as someone else signed in on the same browser. */
  transport(signedInAsOwner: () => boolean): Transport;
  setFull(on: boolean): Promise<void>;
  /** The board as the server holds it. */
  doc(): Promise<Y.Doc>;
  /** Changes the server was asked to keep under anyone but the owner. */
  keptForAnyoneElse(): Promise<number>;
}

const step = fc.oneof(
  { weight: 6, arbitrary: fc.record({ what: fc.constant("set" as const), at: fc.nat(3) }) },
  // Two edits, the second made while the first is being written.
  { weight: 3, arbitrary: fc.record({ what: fc.constant("burst" as const), at: fc.nat(3), after: fc.nat(3) }) },
  { weight: 2, arbitrary: fc.record({ what: fc.constant("delete" as const), at: fc.nat(3), which: fc.nat(20) }) },
  { weight: 4, arbitrary: fc.record({ what: fc.constant("send" as const), at: fc.nat(3) }) },
  { weight: 3, arbitrary: fc.record({ what: fc.constant("pull" as const), at: fc.nat(3) }) },
  { weight: 1, arbitrary: fc.record({ what: fc.constant("together" as const), at: fc.nat(3), other: fc.nat(3) }) },
  { weight: 2, arbitrary: fc.record({ what: fc.constant("close" as const), at: fc.nat(3), lost: fc.boolean() }) },
  { weight: 2, arbitrary: fc.record({ what: fc.constant("offline" as const), device: fc.nat(1), on: fc.boolean() }) },
  { weight: 2, arbitrary: fc.record({ what: fc.constant("lose" as const), device: fc.nat(1) }) },
  { weight: 1, arbitrary: fc.record({ what: fc.constant("signedIn" as const), device: fc.nat(1), on: fc.boolean() }) },
  { weight: 1, arbitrary: fc.record({ what: fc.constant("full" as const), on: fc.boolean() }) },
);

let run = 0;

export async function holdsThroughAnything(world: () => Promise<World>, runs: number): Promise<void> {
  await fc.assert(
    fc.asyncProperty(fc.array(step, { minLength: 5, maxLength: 40 }), async (steps) => {
      const server = await world();
      const tag = `p${Date.now().toString(36)}-${++run}`;
      const devices = [0, 1].map((d) => ({
        names: { queue: `${tag}-q${d}`, cache: `${tag}-c${d}` },
        offline: false,
        lose: 0,
        signedIn: true,
        backup: memoryStorage(),
      }));
      const open = (at: number) => {
        const device = devices[at >> 1]!;
        const real = server.transport(() => device.signedIn);
        const transport: Transport = {
          send: async (change) => {
            if (device.offline) return { kind: "offline" };
            const answer = await real.send(change);
            if (device.lose > 0 && answer.kind === "kept") {
              device.lose--;
              return { kind: "offline" };
            }
            return answer;
          },
          pull: async (after) => (device.offline ? { kind: "offline" } : real.pull(after)),
        };
        const doc = new Y.Doc();
        const sync = createSync({
          board: server.board,
          names: device.names,
          doc,
          transport,
          backup: device.backup,
          auto: false,
        });
        return { doc, sync, map: doc.getMap<string>("m") };
      };
      const tabs = [0, 1, 2, 3].map(open);
      /** What was called kept: each key set, and each delete. */
      const set = new Map<string, string>();
      const deleted = new Set<string>();
      let n = 0;
      const all: Sync[] = tabs.map((t) => t.sync);

      for (const action of steps) {
        if ("on" in action && action.what === "full") {
          await server.setFull(action.on);
          continue;
        }
        if ("device" in action) {
          const device = devices[action.device]!;
          if (action.what === "offline") device.offline = action.on;
          if (action.what === "signedIn") device.signedIn = action.on;
          if (action.what === "lose") device.lose++;
          continue;
        }
        if (!("at" in action)) continue;
        const tab = tabs[action.at]!;
        await tab.sync.ready;
        if (action.what === "set") {
          const key = `k${++n}`;
          tab.map.set(key, `v${n}`);
          if (await tab.sync.kept()) set.set(key, `v${n}`);
        } else if (action.what === "burst") {
          const [first, second] = [`k${++n}`, `k${++n}`];
          tab.map.set(first, "a");
          for (let i = 0; i < action.after; i++) await new Promise((done) => setTimeout(done, 0));
          tab.map.set(second, "b");
          if (await tab.sync.kept()) {
            set.set(first, "a");
            set.set(second, "b");
          }
        } else if (action.what === "delete") {
          const keys = [...tab.map.keys()].sort();
          const key = keys[action.which % (keys.length || 1)];
          if (key === undefined) continue;
          tab.map.delete(key);
          if (await tab.sync.kept()) deleted.add(key);
        } else if (action.what === "send") await tab.sync.send();
        else if (action.what === "pull") {
          await tab.sync.pull();
          await tab.sync.refresh();
        } else if (action.what === "together") {
          await Promise.all([tab.sync.send(), tabs[action.other]!.sync.send(), tab.sync.pull()]);
        } else if (action.what === "close") {
          if (action.lost) {
            // Closed before the database had the change: only the page's last backup holds it.
            const key = `k${++n}`;
            tab.map.set(key, `v${n}`);
            tab.sync.backup();
            set.set(key, `v${n}`);
          }
          await tab.sync.close();
          tabs[action.at] = open(action.at);
          all.push(tabs[action.at]!.sync);
        }
      }

      // Everything comes right again: internet, sign-in, room. Each device sends what it has, then both fetch.
      await server.setFull(false);
      for (const device of devices) Object.assign(device, { offline: false, lose: 0, signedIn: true });
      await Promise.all(all.map((sync) => sync.close()));
      const last = [open(0), open(2)];
      for (const tab of last) await tab.sync.send();
      for (const tab of last) {
        await tab.sync.pull();
        expect(tab.sync.status()).toMatchObject({ server: "synced", unsent: 0, bad: 0 });
      }
      const held = (await server.doc()).getMap("m").toJSON();
      for (const tab of last) expect(tab.map.toJSON()).toEqual(held);
      for (const [key, value] of set) if (!deleted.has(key)) expect(held[key], `kept ${key}`).toBe(value);
      for (const key of deleted) expect(held[key], `deleted ${key}`).toBeUndefined();
      expect(await server.keptForAnyoneElse()).toBe(0);
      await Promise.all(last.map((t) => t.sync.close()));
      // Opened again without internet, each device has it all.
      for (const d of [0, 2]) {
        devices[d >> 1]!.offline = true;
        const again = open(d);
        await again.sync.ready;
        expect(again.map.toJSON()).toEqual(held);
        await again.sync.close();
      }
    }),
    { numRuns: runs },
  );
}

/** `localStorage` for one device. */
function memoryStorage() {
  const held = new Map<string, string>();
  return {
    getItem: (key: string) => held.get(key) ?? null,
    setItem: (key: string, value: string) => void held.set(key, value),
    removeItem: (key: string) => void held.delete(key),
    key: (i: number) => [...held.keys()][i] ?? null,
    get length() {
      return held.size;
    },
  };
}
