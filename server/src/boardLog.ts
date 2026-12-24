/**
 * A board's content as an ordered list of Yjs updates, kept in its Durable Object's SQLite (boardRoom.ts). Updates are
 * numbered in the order they arrive. Once there are many, they are merged into one that keeps the latest number, which
 * loses nothing: Yjs keeps what arrived ahead of what it builds on, and applying something twice changes nothing.
 */
import * as Y from "yjs";

/** The part of a Durable Object's storage used here (tests give a plain SQLite). */
export interface LogStorage {
  sql: { exec(query: string, ...bindings: (string | number | Uint8Array)[]): { toArray(): unknown[] } };
  transactionSync<T>(run: () => T): T;
}

export type Appended =
  /** `delta`: how many more (or, after merging, fewer) bytes are stored. */
  { status: "ok"; seq: number; delta: number } | { status: "bad" };

export interface Read {
  latest: number;
  more: boolean;
  updates: { seq: number; data: Uint8Array }[];
}

export interface LogSettings {
  /** Rows of a SQLite object hold a few megabytes at most, so longer updates are split. */
  chunk: number;
  /** Merge once there are more updates than this. */
  mergeAt: number;
}

const SETTINGS: LogSettings = { chunk: 1024 * 1024, mergeAt: 200 };

/** Whether this is a Yjs update that can be kept: it applies, and can be merged with others. */
export function decodes(update: Uint8Array): boolean {
  try {
    Y.applyUpdate(new Y.Doc(), update);
    Y.mergeUpdates([update, Y.encodeStateAsUpdate(new Y.Doc())]);
    return true;
  } catch {
    return false;
  }
}

export class BoardLog {
  private readonly settings: LogSettings;

  constructor(
    private readonly storage: LogStorage,
    settings: Partial<LogSettings> = {},
  ) {
    this.settings = { ...SETTINGS, ...settings };
  }

  private rows<T>(query: string, ...bindings: (string | number | Uint8Array)[]): T[] {
    return this.storage.sql.exec(query, ...bindings).toArray() as T[];
  }

  private tables(): void {
    this.rows("CREATE TABLE IF NOT EXISTS updates (seq INTEGER, part INTEGER, data BLOB, PRIMARY KEY (seq, part))");
    // Kept through merging, so that an update sent again is known.
    this.rows("CREATE TABLE IF NOT EXISTS ids (id TEXT PRIMARY KEY, seq INTEGER)");
  }

  private latest(): number {
    return this.rows<{ n: number }>("SELECT COALESCE(MAX(seq), 0) AS n FROM updates")[0]!.n;
  }

  private size(): number {
    return this.rows<{ n: number }>("SELECT COALESCE(SUM(length(data)), 0) AS n FROM updates")[0]!.n;
  }

  private write(seq: number, data: Uint8Array): void {
    for (let part = 0; part * this.settings.chunk < data.byteLength; part++) {
      const slice = data.slice(part * this.settings.chunk, (part + 1) * this.settings.chunk);
      this.rows("INSERT INTO updates (seq, part, data) VALUES (?, ?, ?)", seq, part, slice);
    }
  }

  private update(seq: number): Uint8Array {
    const parts = this.rows<{ data: ArrayBuffer | Uint8Array }>(
      "SELECT data FROM updates WHERE seq = ? ORDER BY part",
      seq,
    ).map((row) => new Uint8Array(row.data as ArrayBuffer));
    const whole = new Uint8Array(parts.reduce((sum, p) => sum + p.byteLength, 0));
    let at = 0;
    for (const part of parts) {
      whole.set(part, at);
      at += part.byteLength;
    }
    return whole;
  }

  private numbers(after: number): number[] {
    return this.rows<{ seq: number }>("SELECT DISTINCT seq FROM updates WHERE seq > ? ORDER BY seq", after).map(
      (row) => row.seq,
    );
  }

  has(id: string): number | null {
    this.tables();
    return this.rows<{ seq: number }>("SELECT seq FROM ids WHERE id = ?", id)[0]?.seq ?? null;
  }

  append(id: string, update: Uint8Array): Appended {
    const known = this.has(id);
    if (known !== null) return { status: "ok", seq: known, delta: 0 };
    if (!decodes(update)) return { status: "bad" };
    const before = this.size();
    const seq = this.storage.transactionSync(() => {
      const next = this.latest() + 1;
      this.write(next, update);
      this.rows("INSERT INTO ids (id, seq) VALUES (?, ?)", id, next);
      return next;
    });
    this.merge();
    return { status: "ok", seq, delta: this.size() - before };
  }

  private merge(): void {
    const all = this.numbers(0);
    if (all.length <= this.settings.mergeAt) return;
    try {
      // All or nothing: a failure leaves the updates as they were.
      this.storage.transactionSync(() => {
        const merged = Y.mergeUpdates(all.map((seq) => this.update(seq)));
        this.rows("DELETE FROM updates");
        this.write(all.at(-1)!, merged);
      });
    } catch (error) {
      console.log({ merge: "failed", error: error instanceof Error ? error.constructor.name : typeof error });
    }
  }

  /** The updates after number `after`, up to about `maxBytes` of them, and always at least one if there is one. */
  read(after: number, maxBytes: number): Read {
    this.tables();
    const numbers = this.numbers(after);
    const updates: Read["updates"] = [];
    let size = 0;
    for (const seq of numbers) {
      const data = this.update(seq);
      if (updates.length > 0 && size + data.byteLength > maxBytes) break;
      size += data.byteLength;
      updates.push({ seq, data });
    }
    return { latest: this.latest(), more: updates.length < numbers.length, updates };
  }
}
