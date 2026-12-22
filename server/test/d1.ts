/** A Worker in workerd (through miniflare) with a local D1 that has the real migrations applied. */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";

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

export async function startWorker(script = "export default { fetch: () => new Response(null, { status: 404 }) };") {
  const mf = new Miniflare(
    convertV4MiniflareOptions({ modules: true, script, d1Databases: ["DB"], compatibilityDate: "2026-12-01" }),
  );
  // Miniflare's types for D1 are its own copy of @cloudflare/workers-types.
  const db = (await mf.getD1Database("DB")) as unknown as D1Database;
  await db.batch((await migrationStatements()).map((statement) => db.prepare(statement)));
  return { mf, db };
}
