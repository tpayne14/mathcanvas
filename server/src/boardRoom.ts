/**
 * One Durable Object for each board, reached only through the Worker, after the access rules have said yes. It holds
 * the board's updates (boardLog.ts) and nothing about who anyone is.
 */
import { DurableObject } from "cloudflare:workers";
import { BoardLog, type Appended, type Read } from "./boardLog";
import type { Env } from "./env";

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

  async destroy(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }
}
