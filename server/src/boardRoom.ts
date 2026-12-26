/**
 * One Durable Object for each board, reached only through the Worker, after the access rules have said yes. It holds
 * the board's updates (boardLog.ts), or for a student's work their whole history (historyLog.ts), and about people
 * only the ids of who made each change there.
 *
 * It also keeps the board's live sockets (step L1a): each is told the latest number after an update is kept, and
 * nothing else. The Worker asks the access rules before it opens one, and every one closes after an hour, so they are
 * asked again. A student's marks have a room of their own, so their pokes are apart from the board's by construction.
 * Nothing about a socket is logged.
 */
import { DurableObject } from "cloudflare:workers";
import { PING, PONG, pokeMessage } from "../../shared/pokes";
import { BoardLog, type Appended, type Read } from "./boardLog";
import type { Env } from "./env";
import { HistoryLog, type History, type Origin } from "./historyLog";

/** How long a socket stays open before it is closed, and the access rules are asked again (ms). */
export const SOCKET_LIFE = 3_600_000;

/** What is kept with a socket through hibernation: ids and when it opened. */
interface Held {
  who: string;
  openedAt: number;
}

export class BoardRoom extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Answered without waking the room. Anything else a socket sends closes it (webSocketMessage).
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
  }

  private get log(): BoardLog {
    return new BoardLog(this.ctx.storage);
  }

  has(id: string): number | null {
    return this.log.has(id);
  }

  append(id: string, update: Uint8Array): Appended {
    return this.poked(this.log.append(id, update));
  }

  read(after: number, maxBytes: number): Read {
    return this.log.read(after, maxBytes);
  }

  private get kept(): HistoryLog {
    return new HistoryLog(this.ctx.storage);
  }

  hasKept(id: string): number | null {
    return this.kept.has(id);
  }

  appendKept(id: string, update: Uint8Array, from: Origin): Appended {
    return this.poked(this.kept.append(id, update, from));
  }

  readKept(after: number, maxBytes: number): Read {
    return this.kept.read(after, maxBytes);
  }

  history(after: number, maxBytes: number): History {
    return this.kept.history(after, maxBytes);
  }

  /** The upgrade of one socket, from the Worker only (sockets.ts). */
  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade") !== "websocket") return new Response(null, { status: 426 });
    const query = new URL(request.url).searchParams;
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server, [query.get("layer") ?? "work"]);
    const openedAt = Date.now();
    server.serializeAttachment({ who: query.get("who") ?? "", openedAt } satisfies Held);
    // The oldest socket's hour ends first; one already set is kept.
    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(openedAt + SOCKET_LIFE);
    return new Response(null, { status: 101, webSocket: client });
  }

  override webSocketMessage(socket: WebSocket): void {
    socket.close(1008, "not allowed");
  }

  /** Answers a close the device began, so that it isn't left waiting. */
  override webSocketClose(socket: WebSocket): void {
    try {
      socket.close(1000);
    } catch {
      // Already answered.
    }
  }

  override async alarm(): Promise<void> {
    const next = this.closeOld(Date.now());
    if (next !== null) await this.ctx.storage.setAlarm(next);
  }

  /**
   * Closes the sockets whose hour is over at `now`, and says when the next one's is. Only the Worker could call this,
   * and doesn't: the tests use it as a clock they can move.
   */
  closeOld(now: number): number | null {
    let next: number | null = null;
    for (const socket of this.ctx.getWebSockets()) {
      const held = socket.deserializeAttachment() as Held | null;
      const until = (held?.openedAt ?? 0) + SOCKET_LIFE;
      if (now >= until) socket.close(1000, "again");
      else if (next === null || until < next) next = until;
    }
    return next;
  }

  private poked(appended: Appended): Appended {
    if (appended.status !== "ok") return appended;
    // One whose hour is over is told nothing more, even before the alarm has run.
    this.closeOld(Date.now());
    const message = pokeMessage(appended.seq);
    for (const socket of this.ctx.getWebSockets()) {
      try {
        if (socket.readyState === WebSocket.READY_STATE_OPEN) socket.send(message);
      } catch {
        // Gone: the device looks again when it opens another.
      }
    }
    return appended;
  }

  async destroy(): Promise<void> {
    for (const socket of this.ctx.getWebSockets()) socket.close(1000, "gone");
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }
}
