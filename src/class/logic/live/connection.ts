/**
 * The socket to the class's room (docs/pm/phase3-handoff.md, step L1b), kept open: it is opened again after it closes
 * (the server closes each after an hour), waiting longer each time it doesn't come to anything, and not at all while
 * there is no internet. It says whether the page shows; nothing else goes up it.
 */
import { parseServerMessage, PING, type ClientMessage, type ServerMessage } from "../../../../shared/live";

export const RETRY_FIRST = 1000;
export const RETRY_MOST = 30_000;
/** How often the other end is asked whether it is still there; no word by the next time, and the socket is dropped. */
export const PING_EVERY = 30_000;

export type SocketLike = Pick<WebSocket, "send" | "close" | "onopen" | "onmessage" | "onclose">;

export interface ConnectionOptions {
  url: string;
  onMessage(message: ServerMessage): void;
  /** True once the room has answered, false once the socket is gone. */
  onConnected(connected: boolean): void;
  connect?: (url: string) => SocketLike;
}

/** The address of a path of the API as a socket's. */
export function socketUrl(path: string, base = window.location.href): string {
  const url = new URL(`/api/${path}`, base);
  url.protocol = url.protocol === "http:" ? "ws:" : "wss:";
  return url.href;
}

/** Opens at once; returns what closes it for good. */
export function liveConnection({
  url,
  onMessage,
  onConnected,
  connect = (to) => new WebSocket(to),
}: ConnectionOptions): () => void {
  let socket: SocketLike | null = null;
  let open = false;
  let heard = false;
  let stopped = false;
  let wait = RETRY_FIRST;
  let retry: ReturnType<typeof setTimeout> | undefined;

  const shows = () => document.visibilityState === "visible";
  const say = (message: ClientMessage) => {
    if (socket && open) socket.send(JSON.stringify(message));
  };

  /** Lets go of the socket, whatever state it is in. */
  const drop = () => {
    const old = socket;
    if (!old) return;
    socket = null;
    open = false;
    old.onopen = old.onmessage = old.onclose = null;
    old.close();
    onConnected(false);
  };
  const again = () => {
    drop();
    clearTimeout(retry);
    if (stopped || !navigator.onLine) return;
    retry = setTimeout(start, wait);
    wait = Math.min(wait * 2, RETRY_MOST);
  };
  const start = () => {
    clearTimeout(retry);
    if (stopped || socket || !navigator.onLine) return;
    const next = connect(url);
    socket = next;
    heard = true;
    next.onopen = () => {
      open = true;
      say({ type: "visible", here: shows() });
    };
    next.onmessage = (event) => {
      let message: ServerMessage;
      try {
        message = parseServerMessage(event.data);
      } catch {
        again();
        return;
      }
      heard = true;
      // Only an answer counts as having got through: a socket that opens and shuts keeps waiting longer.
      if (message.type === "state") {
        wait = RETRY_FIRST;
        onMessage(message);
        onConnected(true);
      } else onMessage(message);
    };
    next.onclose = again;
  };

  const now = () => {
    wait = RETRY_FIRST;
    start();
  };
  const offline = () => {
    clearTimeout(retry);
    drop();
  };
  const seen = () => {
    if (socket) say({ type: "visible", here: shows() });
    else if (shows()) now();
  };
  const beat = setInterval(() => {
    if (!socket) return;
    if (!heard) return again();
    heard = false;
    if (open) socket.send(PING);
  }, PING_EVERY);
  window.addEventListener("online", now);
  window.addEventListener("offline", offline);
  document.addEventListener("visibilitychange", seen);
  start();

  return () => {
    stopped = true;
    clearTimeout(retry);
    clearInterval(beat);
    window.removeEventListener("online", now);
    window.removeEventListener("offline", offline);
    document.removeEventListener("visibilitychange", seen);
    drop();
  };
}
