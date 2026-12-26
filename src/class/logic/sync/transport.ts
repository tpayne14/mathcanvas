/**
 * Sending and fetching a board's changes. Every answer has one outcome, and nothing is taken for kept that the server
 * didn't say it kept. Every request says whose it is (`as`), so the server refuses it under another person's sign-in.
 */
import { decodeUpdates, type Updates, type Usage } from "../../../../shared/boards";
import { parseErrorBody } from "../../../../shared/api";
import type { Change } from "./db";

export type Problem =
  /** No answer: no internet, or too long. */
  | "offline"
  /** An answer that says to try later, or one that can't be read. */
  | "server"
  /** Not signed in, or signed in as someone else. */
  | "signed_out"
  /** No room left online. */
  | "full"
  /** Deleted, or no longer theirs. */
  | "gone"
  /** Handed in, or its time is up (students' work). */
  | "locked";

export type Sent = { kind: "kept"; usage?: Usage } | { kind: "bad" } | { kind: Problem };
export type Pulled = { kind: "updates"; updates: Updates } | { kind: Problem };

export interface Transport {
  send(change: Pick<Change, "id" | "bytes" | "deviceAt">): Promise<Sent>;
  pull(after: number): Promise<Pulled>;
}

export type Fetcher = (path: string, init: { method: string; body?: Uint8Array }) => Promise<Response>;

/**
 * How long a request may take before it counts as not arrived (ms). A board can hold pictures, so one change can be
 * many megabytes: it is given time for a slow connection (25 KB a second), or it would be tried again for ever.
 * Sending it again adds nothing.
 */
export const timeLimit = (method: string, bytes: number) => (method === "GET" ? 5 * 60_000 : 60_000 + bytes / 25);

export const browserFetch: Fetcher = (path, { method, body }) =>
  fetch(path, {
    method,
    credentials: "same-origin",
    cache: "no-store",
    signal: AbortSignal.timeout(Math.round(timeLimit(method, body?.byteLength ?? 0))),
    ...(body && { headers: { "Content-Type": "application/octet-stream" }, body: body.slice() }),
    // The server's tests read this file with the Worker's types, which don't have all of these.
  } as object);

async function problemOf(response: Response): Promise<Sent> {
  let code: string;
  try {
    code = parseErrorBody(await response.json()).error.code;
  } catch {
    // A page, or nothing: not our server's answer.
    return { kind: "server" };
  }
  switch (code) {
    case "signed_out":
    case "notice_needed":
      return { kind: "signed_out" };
    case "not_found":
      return { kind: "gone" };
    case "full":
      return { kind: "full" };
    case "locked":
      return { kind: "locked" };
    case "bad_request":
    case "too_large":
    case "unsupported_type":
      return { kind: "bad" };
    default:
      return { kind: "server" };
  }
}

const count = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

function usageOf(body: Record<string, unknown>): Usage | undefined {
  const { used, limit, boardUsed, boardLimit } = body;
  return [used, limit, boardUsed, boardLimit].every(count)
    ? ({ used, limit, boardUsed, boardLimit } as Usage)
    : undefined;
}

export interface Address {
  /** "boards/:id" or "work/:id". */
  path: string;
  /** Who the change belongs to: a user's or a student's id. */
  as: string;
  /** Students' work is told the device's clock too. */
  clocks?: boolean;
  /** A teacher's layer over a work, kept apart from the student's board: their marks, or their help. */
  layer?: "marks" | "help";
}

export function transportTo(
  { path, as, clocks, layer }: Address,
  fetcher: Fetcher = browserFetch,
  now = Date.now,
): Transport {
  const base = `/api/${path}/updates`;
  const to = layer ? { layer } : undefined;
  return {
    async send(change) {
      const query = new URLSearchParams({ id: change.id, as, ...to });
      if (clocks) {
        query.set("deviceAt", String(Math.round(change.deviceAt)));
        query.set("sentAt", String(Math.round(now())));
      }
      let response: Response;
      try {
        response = await fetcher(`${base}?${query}`, { method: "POST", body: change.bytes });
      } catch {
        return { kind: "offline" };
      }
      if (!response.ok) return problemOf(response);
      try {
        const body = (await response.json()) as Record<string, unknown>;
        // Kept only if the server says where: anything else is asked again.
        if (!count(body.seq)) return { kind: "server" };
        return { kind: "kept", usage: usageOf(body) };
      } catch {
        return { kind: "server" };
      }
    },
    async pull(after) {
      let response: Response;
      try {
        response = await fetcher(`${base}?${new URLSearchParams({ after: String(after), as, ...to })}`, {
          method: "GET",
        });
      } catch {
        return { kind: "offline" };
      }
      if (!response.ok) {
        const problem = await problemOf(response);
        return { kind: problem.kind === "bad" || problem.kind === "kept" ? "server" : problem.kind };
      }
      try {
        if (!response.headers.get("Content-Type")?.startsWith("application/octet-stream")) return { kind: "server" };
        return { kind: "updates", updates: decodeUpdates(new Uint8Array(await response.arrayBuffer())) };
      } catch {
        return { kind: "offline" };
      }
    },
  };
}
