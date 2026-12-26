/** A Worker in workerd (through miniflare) with a local D1 that has the real migrations applied. */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { convertV4MiniflareOptions, Miniflare, type V4MiniflareOptions } from "miniflare";

const migrations = path.resolve(import.meta.dirname, "../migrations");

/** The migrations' statements, in order. Each ends with a semicolon at the end of a line. */
export async function migrationStatements(): Promise<string[]> {
  const files = (await readdir(migrations)).filter((name) => name.endsWith(".sql")).sort();
  const sql = await Promise.all(files.map((name) => readFile(path.join(migrations, name), "utf8")));
  return sql
    .join("\n")
    .replace(/^\s*--.*$/gm, "")
    .split(/;\s*$/m)
    .map((statement) => statement.trim())
    .filter(Boolean);
}

export interface WorkerSetup {
  script?: string;
  /** Variables and secrets. */
  bindings?: Record<string, string>;
  /** Answers every request the Worker makes to the outside. Without it they fail: tests are offline. */
  outbound?: (request: Request) => Promise<Response> | Response;
}

export async function startWorker({ script, bindings, outbound }: WorkerSetup = {}) {
  /** Everything the Worker printed. */
  const logs: string[] = [];
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script: script ?? "export default { fetch: () => new Response(null, { status: 404 }) };",
      d1Databases: ["DB"],
      // The Worker's own bundle has the rooms.
      ...(script?.includes("BoardRoom") && {
        durableObjects: {
          ROOMS: { className: "BoardRoom", useSQLite: true },
          CLASS_ROOMS: { className: "ClassRoom", useSQLite: true },
        },
      }),
      r2Buckets: ["PICTURES"],
      compatibilityDate: "2026-12-01",
      bindings,
      ratelimits: {
        SIGN_IN_LIMIT: { namespace_id: "4301", simple: { limit: 30, period: 60 } },
        JOIN_LIMIT: { namespace_id: "4303", simple: { limit: 120, period: 60 } },
        CLASS_JOIN_LIMIT: { namespace_id: "4304", simple: { limit: 60, period: 60 } },
      },
      outboundService: (outbound ?? (() => new Response(null, { status: 502 }))) as V4OutboundService,
      // What the Worker writes with console, and what workerd itself complains about.
      handleStructuredLogs: (log: { message: string }) => void logs.push(log.message),
    }),
  );
  // Miniflare's types for D1 are its own copy of @cloudflare/workers-types.
  const db = (await mf.getD1Database("DB")) as unknown as D1Database;
  await db.batch((await migrationStatements()).map((statement) => db.prepare(statement)));
  return { mf, db, logs };
}

type V4OutboundService = Extract<V4MiniflareOptions, { outboundService?: unknown }>["outboundService"];
