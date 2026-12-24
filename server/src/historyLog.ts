/**
 * The content of a board whose history is kept: a student's work (docs/phase3-plan.md, section 1: replay holds every
 * change made in an assignment). Changes stay in the order they arrived, each with the server's time of arrival, the
 * device's own time and who made it; they are never merged into one. To bound the cost, changes by one person made
 * within a few seconds of each other (by both clocks, so that a day's offline work sent at once keeps its order) are
 * joined into one entry, and a snapshot is kept so the board opens without applying them all.
 *
 * An entry that gains a change takes a new, higher number, so that someone reading "after number N" gets it again
 * (applying a change twice changes nothing).
 */
import * as Y from "yjs";
import { decodes, type Appended, type LogStorage, type Read } from "./boardLog";

export interface Origin {
  /** The server's clock at arrival. */
  at: number;
  /** The device's own clock when the change was made. */
  deviceAt: number;
  /** Who: a user's id, the student's id, or "start" for what the board began with. */
  by: string;
  /** Made after the work was locked (handed in, or time up). Replay says so. */
  late: boolean;
}

export interface Entry {
  seq: number;
  /** The first and last arrival, and the first and last device time, of what is joined here. */
  at: number;
  until: number;
  deviceAt: number;
  deviceUntil: number;
  by: string;
  late: boolean;
  data: Uint8Array;
}

export interface History {
  latest: number;
  more: boolean;
  entries: Entry[];
}

export interface HistorySettings {
  chunk: number;
  /** Changes this close to the last one (milliseconds, both clocks) are joined to it... */
  gap: number;
  /** ...until the entry spans this long, */
  span: number;
  /** or holds this many bytes. */
  joinBytes: number;
  /** A new snapshot once this many entries came after the last one. */
  snapshotEvery: number;
}

export const HISTORY_SETTINGS: HistorySettings = {
  chunk: 1024 * 1024,
  gap: 5_000,
  span: 20_000,
  joinBytes: 64 * 1024,
  snapshotEvery: 200,
};

interface Meta {
  seq: number;
  at: number;
  until: number;
  device_at: number;
  device_until: number;
  author: string;
  late: number;
  bytes: number;
}

export class HistoryLog {
  private readonly settings: HistorySettings;

  constructor(
    private readonly storage: LogStorage,
    settings: Partial<HistorySettings> = {},
  ) {
    this.settings = { ...HISTORY_SETTINGS, ...settings };
  }

  private rows<T>(query: string, ...bindings: (string | number | Uint8Array)[]): T[] {
    return this.storage.sql.exec(query, ...bindings).toArray() as T[];
  }

  private tables(): void {
    this.rows("CREATE TABLE IF NOT EXISTS history (seq INTEGER, part INTEGER, data BLOB, PRIMARY KEY (seq, part))");
    this.rows(
      `CREATE TABLE IF NOT EXISTS history_meta (seq INTEGER PRIMARY KEY, at INTEGER, until INTEGER,
        device_at INTEGER, device_until INTEGER, author TEXT, late INTEGER, bytes INTEGER)`,
    );
    this.rows("CREATE TABLE IF NOT EXISTS snapshot (part INTEGER PRIMARY KEY, upto INTEGER, data BLOB)");
    this.rows("CREATE TABLE IF NOT EXISTS ids (id TEXT PRIMARY KEY, seq INTEGER)");
  }

  private join(parts: { data: ArrayBuffer | Uint8Array }[]): Uint8Array {
    const arrays = parts.map((row) => new Uint8Array(row.data as ArrayBuffer));
    const whole = new Uint8Array(arrays.reduce((sum, p) => sum + p.byteLength, 0));
    let at = 0;
    for (const part of arrays) {
      whole.set(part, at);
      at += part.byteLength;
    }
    return whole;
  }

  private data(seq: number): Uint8Array {
    return this.join(this.rows("SELECT data FROM history WHERE seq = ? ORDER BY part", seq));
  }

  private write(query: (part: number, slice: Uint8Array) => void, data: Uint8Array): void {
    for (let part = 0; part * this.settings.chunk < data.byteLength; part++) {
      query(part, data.slice(part * this.settings.chunk, (part + 1) * this.settings.chunk));
    }
  }

  private snapshot(): { upto: number; data: Uint8Array } | null {
    const parts = this.rows<{ upto: number; data: ArrayBuffer }>("SELECT upto, data FROM snapshot ORDER BY part");
    return parts.length ? { upto: parts[0]!.upto, data: this.join(parts) } : null;
  }

  private last(): Meta | undefined {
    return this.rows<Meta>("SELECT * FROM history_meta ORDER BY seq DESC LIMIT 1")[0];
  }

  has(id: string): number | null {
    this.tables();
    return this.rows<{ seq: number }>("SELECT seq FROM ids WHERE id = ?", id)[0]?.seq ?? null;
  }

  private joins(last: Meta, size: number, from: Origin): boolean {
    const { gap, span, joinBytes } = this.settings;
    return (
      last.author === from.by &&
      last.late === Number(from.late) &&
      last.bytes + size <= joinBytes &&
      Math.abs(from.at - last.until) <= gap &&
      from.at - last.at <= span &&
      Math.abs(from.deviceAt - last.device_until) <= gap &&
      Math.abs(from.deviceAt - last.device_at) <= span
    );
  }

  /** `delta`: how many more bytes of history are stored (the snapshot isn't counted). */
  append(id: string, update: Uint8Array, from: Origin): Appended {
    const known = this.has(id);
    if (known !== null) return { status: "ok", seq: known, delta: 0 };
    if (!decodes(update)) return { status: "bad" };
    const result = this.storage.transactionSync(() => {
      const last = this.last();
      const seq = (last?.seq ?? 0) + 1;
      const joined = last && this.joins(last, update.byteLength, from) ? last : undefined;
      const data = joined ? Y.mergeUpdates([this.data(joined.seq), update]) : update;
      if (joined) {
        this.rows("DELETE FROM history WHERE seq = ?", joined.seq);
        this.rows("DELETE FROM history_meta WHERE seq = ?", joined.seq);
      }
      this.write(
        (part, slice) => this.rows("INSERT INTO history (seq, part, data) VALUES (?, ?, ?)", seq, part, slice),
        data,
      );
      this.rows(
        "INSERT INTO history_meta VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        seq,
        joined?.at ?? from.at,
        from.at,
        joined?.device_at ?? from.deviceAt,
        from.deviceAt,
        from.by,
        Number(from.late),
        data.byteLength,
      );
      this.rows("INSERT INTO ids (id, seq) VALUES (?, ?)", id, seq);
      return { seq, delta: data.byteLength - (joined?.bytes ?? 0) };
    });
    this.keepSnapshot(result.seq);
    return { status: "ok", ...result };
  }

  private keepSnapshot(latest: number): void {
    const upto = this.rows<{ upto: number }>("SELECT upto FROM snapshot WHERE part = 0")[0]?.upto ?? 0;
    const count = this.rows<{ n: number }>("SELECT COUNT(*) AS n FROM history_meta WHERE seq > ?", upto)[0]!.n;
    if (count < this.settings.snapshotEvery) return;
    try {
      this.storage.transactionSync(() => {
        const before = this.snapshot();
        const numbers = this.rows<{ seq: number }>("SELECT seq FROM history_meta WHERE seq > ? ORDER BY seq", upto);
        const merged = Y.mergeUpdates([...(before ? [before.data] : []), ...numbers.map((r) => this.data(r.seq))]);
        this.rows("DELETE FROM snapshot");
        this.write(
          (part, slice) => this.rows("INSERT INTO snapshot (part, upto, data) VALUES (?, ?, ?)", part, latest, slice),
          merged,
        );
      });
    } catch (error) {
      // The history is whole without it; opening is only slower.
      console.log({ snapshot: "failed", error: error instanceof Error ? error.constructor.name : typeof error });
    }
  }

  /** For opening the board: the snapshot where it helps, then the entries after it. */
  read(after: number, maxBytes: number): Read {
    this.tables();
    const latest = this.last()?.seq ?? 0;
    const snapshot = this.snapshot();
    const updates: Read["updates"] = [];
    let size = 0;
    let from = after;
    if (snapshot && after < snapshot.upto) {
      updates.push({ seq: snapshot.upto, data: snapshot.data });
      size = snapshot.data.byteLength;
      from = snapshot.upto;
    }
    const numbers = this.rows<Meta>("SELECT * FROM history_meta WHERE seq > ? ORDER BY seq", from);
    let taken = 0;
    for (const row of numbers) {
      if (updates.length > 0 && size + row.bytes > maxBytes) break;
      size += row.bytes;
      updates.push({ seq: row.seq, data: this.data(row.seq) });
      taken++;
    }
    return { latest, more: taken < numbers.length, updates };
  }

  /** Every entry after number `after`, in order, for replay. */
  history(after: number, maxBytes: number): History {
    this.tables();
    const numbers = this.rows<Meta>("SELECT * FROM history_meta WHERE seq > ? ORDER BY seq LIMIT 2000", after);
    const entries: Entry[] = [];
    let size = 0;
    for (const row of numbers) {
      if (entries.length > 0 && size + row.bytes > maxBytes) break;
      size += row.bytes;
      entries.push({
        seq: row.seq,
        at: row.at,
        until: row.until,
        deviceAt: row.device_at,
        deviceUntil: row.device_until,
        by: row.author,
        late: row.late === 1,
        data: this.data(row.seq),
      });
    }
    const latest = this.last()?.seq ?? 0;
    return { latest, more: (entries.at(-1)?.seq ?? after) < latest, entries };
  }
}
