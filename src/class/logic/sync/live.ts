/**
 * The live socket of one board or layer (docs/pm/phase3-handoff.md, step L1a). It carries no content: only that there
 * is something newer, which is then fetched as always. It opens again after it closes (the server closes each after an
 * hour), waiting longer each time it fails, and not while offline. The looks every so often stay as they were: they are
 * what is left when a socket can't open, or has died without saying so.
 */
import { parsePoke, PONG } from "../../../../shared/pokes";
import type { Address } from "./transport";

/** The wait before opening again: the first, and the longest (ms). */
export const AGAIN_FIRST = 1000;
export const AGAIN_MOST = 30_000;
/** Pokes closer together than this are answered by one fetch (ms). */
export const POKE_GAP = 250;

/** Just what is used of a `WebSocket`. */
export interface LiveSocket {
  onopen: ((event: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: unknown) => void) | null;
  close(): void;
}

/** What the browser gives; tests give their own. */
export interface LiveParts {
  socket?: (url: string) => LiveSocket;
  origin?: string;
  online?: () => boolean;
  window?: Pick<EventTarget, "addEventListener" | "removeEventListener">;
  document?: Pick<Document, "addEventListener" | "removeEventListener" | "visibilityState">;
}

export function liveUrl({ path, as, layer }: Address, origin: string): string {
  const query = new URLSearchParams({ as, ...(layer && { layer }) });
  return `${origin.replace(/^http/, "ws")}/api/${path}/live?${query}`;
}

/**
 * Keeps a socket open until the returned function is called. `poke` is given the number a poke says, or null when the
 * socket has just opened (something may have happened while there was none).
 */
export function watchLive(address: Address, poke: (seq: number | null) => void, parts: LiveParts = {}): () => void {
  const make =
    parts.socket ??
    (typeof WebSocket === "undefined" ? null : (url: string) => new WebSocket(url) as unknown as LiveSocket);
  const page = parts.window ?? (typeof window === "undefined" ? null : window);
  const shown = parts.document ?? (typeof document === "undefined" ? null : document);
  if (!make) return () => {};
  const url = liveUrl(address, parts.origin ?? window.location.origin);
  const online = parts.online ?? (() => typeof navigator === "undefined" || navigator.onLine !== false);
  let socket: LiveSocket | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let delay = AGAIN_FIRST;
  let stopped = false;

  function drop() {
    clearTimeout(timer);
    const old = socket;
    socket = null;
    if (!old) return;
    old.onopen = old.onmessage = old.onclose = null;
    old.close();
  }

  function later() {
    if (stopped || !online()) return;
    clearTimeout(timer);
    timer = setTimeout(connect, delay);
    delay = Math.min(delay * 2, AGAIN_MOST);
  }

  function connect() {
    clearTimeout(timer);
    if (stopped || socket || !online()) return;
    let next: LiveSocket;
    try {
      next = make!(url);
    } catch {
      later();
      return;
    }
    socket = next;
    next.onopen = () => {
      delay = AGAIN_FIRST;
      poke(null);
    };
    next.onmessage = ({ data }) => {
      const seq = parsePoke(data);
      if (seq !== null) poke(seq);
      else if (data !== PONG) {
        // Not our server's: close it, and try again later.
        drop();
        later();
      }
    };
    next.onclose = () => {
      socket = null;
      later();
    };
  }

  const fresh = () => {
    delay = AGAIN_FIRST;
    connect();
  };
  // The one there was may be dead without knowing it.
  const onOnline = () => {
    drop();
    fresh();
  };
  const onOffline = () => drop();
  const onVisibility = () => {
    if (shown?.visibilityState === "visible" && !socket) fresh();
  };
  page?.addEventListener("online", onOnline);
  page?.addEventListener("offline", onOffline);
  shown?.addEventListener("visibilitychange", onVisibility);
  connect();

  return () => {
    stopped = true;
    page?.removeEventListener("online", onOnline);
    page?.removeEventListener("offline", onOffline);
    shown?.removeEventListener("visibilitychange", onVisibility);
    drop();
  };
}

export type Watch = typeof watchLive;

/**
 * Turns pokes into fetches: only for a number newer than any said before, one fetch at a time, and at most one every
 * `gap`. A poke that comes while one is going gets another after it.
 */
export function pokedFetches(run: () => unknown, gap = POKE_GAP) {
  let seen = -1;
  let wanted = false;
  let running = false;
  let stopped = false;
  let last = Number.NEGATIVE_INFINITY;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function start() {
    if (stopped || running || timer !== undefined || !wanted) return;
    const wait = last + gap - Date.now();
    if (wait > 0) {
      timer = setTimeout(() => {
        timer = undefined;
        start();
      }, wait);
      return;
    }
    wanted = false;
    running = true;
    last = Date.now();
    void Promise.resolve()
      .then(run)
      .catch((error: unknown) => console.warn("What was new could not be fetched.", error))
      .finally(() => {
        running = false;
        start();
      });
  }

  return {
    poke(seq: number | null) {
      if (seq !== null) {
        if (seq <= seen) return;
        seen = seq;
      }
      wanted = true;
      start();
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
    },
  };
}

/** `fetch` whenever there is something new at `address`, until the returned function is called. */
export function onNews(watch: Watch, address: Address, fetch: () => unknown): () => void {
  const fetches = pokedFetches(fetch);
  const close = watch(address, fetches.poke);
  return () => {
    fetches.stop();
    close();
  };
}
