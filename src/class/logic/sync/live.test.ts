// The live socket and what a poke does, with a made-up socket and made-up time.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PONG, pokeMessage } from "../../../../shared/pokes";
import { AGAIN_MOST, liveUrl, onNews, pokedFetches, watchLive, type LiveSocket } from "./live";

class FakeSocket implements LiveSocket {
  onopen: LiveSocket["onopen"] = null;
  onmessage: LiveSocket["onmessage"] = null;
  onclose: LiveSocket["onclose"] = null;
  closed = false;
  constructor(readonly url: string) {}
  close() {
    this.closed = true;
  }
  open = () => this.onopen?.({});
  say = (data: unknown) => this.onmessage?.({ data });
  end = () => this.onclose?.({});
}

function world() {
  const sockets: FakeSocket[] = [];
  const window = new EventTarget();
  const document = Object.assign(new EventTarget(), { visibilityState: "visible" as DocumentVisibilityState });
  const state = { online: true };
  return {
    sockets,
    window,
    document,
    state,
    last: () => sockets.at(-1)!,
    parts: {
      socket: (url: string) => {
        const socket = new FakeSocket(url);
        sockets.push(socket);
        return socket;
      },
      origin: "https://app.test",
      online: () => state.online,
      window,
      document,
    },
  };
}

const ADDRESS = { path: "boards/b1", as: "teacher-kim" };
const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("the socket's address", () => {
  it("is the site's own, with the path the updates are read from", () => {
    expect(liveUrl(ADDRESS, "https://app.test")).toBe("wss://app.test/api/boards/b1/live?as=teacher-kim");
    expect(liveUrl({ path: "work/w1", as: "s1", layer: "marks" }, "http://localhost:4475")).toBe(
      "ws://localhost:4475/api/work/w1/live?as=s1&layer=marks",
    );
  });
});

describe("keeping a socket open", () => {
  it("says to look when it opens and hands on the numbers", () => {
    const w = world();
    const poke = vi.fn();
    watchLive(ADDRESS, poke, w.parts);
    w.last().open();
    w.last().say(pokeMessage(7));
    w.last().say(PONG);
    expect(poke.mock.calls).toEqual([[null], [7]]);
    expect(w.last().closed).toBe(false);
  });

  it("closes on anything else, and opens another", async () => {
    const w = world();
    watchLive(ADDRESS, vi.fn(), w.parts);
    w.last().open();
    w.last().say('{"content":"no"}');
    expect(w.sockets[0]!.closed).toBe(true);
    await tick(1000);
    expect(w.sockets).toHaveLength(2);
  });

  it("waits longer after each failure, up to half a minute, and afresh after one that opened", async () => {
    const w = world();
    watchLive(ADDRESS, vi.fn(), w.parts);
    for (const wait of [1000, 2000, 4000, 8000, 16_000, AGAIN_MOST, AGAIN_MOST]) {
      const before = w.sockets.length;
      w.last().end();
      await tick(wait - 1);
      expect(w.sockets).toHaveLength(before);
      await tick(1);
      expect(w.sockets).toHaveLength(before + 1);
    }
    w.last().open();
    w.last().end();
    const before = w.sockets.length;
    await tick(1000);
    expect(w.sockets).toHaveLength(before + 1);
  });

  it("stops while offline and opens again on coming back", async () => {
    const w = world();
    watchLive(ADDRESS, vi.fn(), w.parts);
    w.last().open();
    w.state.online = false;
    w.window.dispatchEvent(new Event("offline"));
    expect(w.sockets[0]!.closed).toBe(true);
    await tick(120_000);
    expect(w.sockets).toHaveLength(1);
    w.state.online = true;
    w.window.dispatchEvent(new Event("online"));
    expect(w.sockets).toHaveLength(2);
  });

  it("opens at once when the page is shown, if there is none", async () => {
    const w = world();
    watchLive(ADDRESS, vi.fn(), w.parts);
    w.document.dispatchEvent(new Event("visibilitychange"));
    expect(w.sockets).toHaveLength(1);
    w.last().end();
    w.document.dispatchEvent(new Event("visibilitychange"));
    expect(w.sockets).toHaveLength(2);
    // The wait that was running opens no second one.
    await tick(5000);
    expect(w.sockets).toHaveLength(2);
  });

  it("is closed for good when asked", async () => {
    const w = world();
    const stop = watchLive(ADDRESS, vi.fn(), w.parts);
    stop();
    w.window.dispatchEvent(new Event("online"));
    await tick(60_000);
    expect(w.sockets).toHaveLength(1);
    expect(w.sockets[0]!.closed).toBe(true);
  });
});

describe("what a poke does", () => {
  it("fetches only for a newer number, or when the socket has just opened", async () => {
    const run = vi.fn();
    const { poke } = pokedFetches(run);
    poke(3);
    await tick(1000);
    poke(3);
    poke(2);
    await tick(1000);
    expect(run).toHaveBeenCalledTimes(1);
    poke(null);
    await tick(1000);
    poke(4);
    await tick(1000);
    expect(run).toHaveBeenCalledTimes(3);
  });

  it("fetches one at a time, at most every quarter of a second, and once more for what came meanwhile", async () => {
    const started: number[] = [];
    let finish = () => {};
    const { poke } = pokedFetches(() => {
      started.push(Date.now());
      return new Promise<void>((done) => (finish = done));
    });
    const zero = Date.now();
    poke(1);
    await tick(0);
    poke(2);
    poke(3);
    await tick(5000);
    expect(started).toHaveLength(1);
    finish();
    await tick(0);
    expect(started).toHaveLength(2);
    finish();
    await tick(0);
    poke(4);
    await tick(100);
    expect(started).toHaveLength(2);
    await tick(150);
    expect(started.map((t) => t - zero)).toEqual([0, 5000, 5250]);
  });

  it("goes on after a fetch that failed, and stops when asked", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const run = vi.fn().mockRejectedValueOnce(new Error("no"));
    const fetches = pokedFetches(run);
    fetches.poke(1);
    await tick(1000);
    fetches.poke(2);
    await tick(1000);
    expect(run).toHaveBeenCalledTimes(2);
    fetches.stop();
    fetches.poke(3);
    await tick(1000);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("is wired from a socket to the fetch, and unwired", async () => {
    const w = world();
    const run = vi.fn();
    const stop = onNews((a, poke) => watchLive(a, poke, w.parts), ADDRESS, run);
    w.last().open();
    w.last().say(pokeMessage(1));
    await tick(1000);
    expect(run.mock.calls.length).toBeGreaterThan(0);
    stop();
    expect(w.last().closed).toBe(true);
  });
});
