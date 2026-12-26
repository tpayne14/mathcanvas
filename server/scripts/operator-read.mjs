/**
 * The way to read stored records by hand (server/README.md, "Looking at stored records"): it writes an
 * `operator_access` line in the organization's access log, which the school's admin and the class's teachers read,
 * and only then runs the one SELECT asked for.
 *
 *   node server/scripts/operator-read.mjs --remote --env=preview --organization=ID [--class=ID] --reason=problem \
 *     --sql="SELECT id, name FROM classes WHERE organization_id = 'ID'"
 */
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs, promisify } from "node:util";

/** Why a look may be made: the log holds the word, the access log page says it in full. */
export const REASONS = {
  problem: "to fix a problem that was reported",
  request: "to carry out a request from the school",
  security: "to look into a security problem",
  legal: "because the law requires it",
};

const ID = /^[A-Za-z0-9_-]{1,64}$/;

export const USAGE = `node server/scripts/operator-read.mjs (--remote | --local) [--env=preview] --organization=ID [--class=ID]
  --reason=(${Object.keys(REASONS).join(" | ")}) --sql="SELECT ..."`;

export function parse(argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      organization: { type: "string" },
      class: { type: "string" },
      reason: { type: "string" },
      sql: { type: "string" },
      env: { type: "string", default: "" },
      remote: { type: "boolean", default: false },
      local: { type: "boolean", default: false },
      "persist-to": { type: "string" },
    },
  });
  const { organization, reason, env, remote, local } = values;
  const classId = values.class ?? null;
  if (!organization || !ID.test(organization)) throw new Error("Say whose records: --organization=ID.");
  if (classId !== null && !ID.test(classId)) throw new Error("--class takes a class's id.");
  if (!reason || !Object.hasOwn(REASONS, reason)) {
    throw new Error(`Say why: --reason=, one of ${Object.keys(REASONS).join(", ")}.`);
  }
  const sql = (values.sql ?? "").trim().replace(/;$/, "");
  // One statement that reads: with no semicolon there is no second one, and a SELECT changes nothing.
  if (!/^select\b/i.test(sql) || sql.includes(";")) throw new Error("--sql takes one SELECT statement, and no other.");
  if (remote === local) throw new Error("Say which database: --remote or --local.");
  return { organization, classId, reason, sql, env, remote, persistTo: values["persist-to"] ?? null };
}

/** The log line, written only if the organization (and the class in it) exists. Everything put in it is checked. */
export function logSql({ organization, classId, reason }, id, now) {
  const exists = classId ? `EXISTS (SELECT 1 FROM classes WHERE id = '${classId}' AND organization_id = o.id)` : "1";
  return `INSERT INTO access_log (id, organization_id, class_id, actor_kind, actor_id, action, target_kind, target_id,
      at, reason)
    SELECT '${id}', o.id, ${classId ? `'${classId}'` : "NULL"}, 'system', NULL, 'operator_access',
      '${classId ? "class" : "organization"}', '${classId ?? organization}', ${Math.floor(now)}, '${reason}'
    FROM organizations o WHERE o.id = '${organization}' AND ${exists}
    RETURNING id`;
}

export function reminder({ organization, classId, reason }, now) {
  return [
    "",
    "NOW TELL THE SCHOOL (docs/security-design.md, section 0). Write to its contact:",
    `  On ${new Date(now).toISOString()}, MathCanvas looked at stored records of organization ${organization}` +
      `${classId ? `, class ${classId},` : ""} ${REASONS[reason]}.`,
    "It is in the school's access log too. Keep nothing you copied for longer than the fix needs.",
  ].join("\n");
}

/**
 * Logs, then reads. `run` runs one statement and gives back its rows. Nothing is read unless the line was written.
 */
export async function look(args, run, print, now = Date.now()) {
  const written = await run(logSql(args, randomBytes(16).toString("base64url"), now));
  if (written.length !== 1) throw new Error("No such organization, or no such class in it. Nothing was read.");
  try {
    print(JSON.stringify(await run(args.sql), null, 2));
  } finally {
    print(reminder(args, now));
  }
}

/** Runs a statement with wrangler, as the commands in server/README.md do. */
export function wranglerRun({ env, remote, persistTo }) {
  const config = fileURLToPath(new URL("../wrangler.jsonc", import.meta.url));
  return async (sql) => {
    const { stdout } = await promisify(execFile)(
      "npx",
      [
        "wrangler",
        "d1",
        "execute",
        "DB",
        "--config",
        config,
        `--env=${env}`,
        remote ? "--remote" : "--local",
        ...(persistTo ? ["--persist-to", persistTo] : []),
        "--json",
        "--command",
        sql,
      ],
      { maxBuffer: 64 * 1024 * 1024 },
    );
    return JSON.parse(stdout.slice(stdout.indexOf("["))).at(-1).results;
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const args = parse(process.argv.slice(2));
    await look(args, wranglerRun(args), (text) => console.log(text));
  } catch (error) {
    console.error(`${error.message}\n\n${USAGE}`);
    process.exitCode = 1;
  }
}
