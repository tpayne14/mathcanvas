/**
 * One Durable Object for each board, reached only through the Worker, after the access rules have said yes. It holds
 * the board's updates (boardLog.ts), or for a student's work their whole history (historyLog.ts), and about people
 * only the ids of who made each change there.
 */
import { DurableObject } from "cloudflare:workers";
import { BoardLog, type Appended, type Read } from "./boardLog";
import type { Env } from "./env";
import { HistoryLog, type History, type Origin } from "./historyLog";

export class BoardRoom extends DurableObject<Env> {
  private get log(): BoardLog {
    return new BoardLog(this.ctx.storage);
  }

  has(id: string): number | null {
    return this.log.has(id);
  }

  append(id: string, update: Uint8Array): Appended {
    return this.log.append(id, update);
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
    return this.kept.append(id, update, from);
  }

  readKept(after: number, maxBytes: number): Read {
    return this.kept.read(after, maxBytes);
  }

  history(after: number, maxBytes: number): History {
    return this.kept.history(after, maxBytes);
  }

  async destroy(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }
}
