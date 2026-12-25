/**
 * Puts the classes server on the preview, from CI (docs/hosting.md, "Classes on the preview"). It never touches
 * production: it can only write things named for the preview, and it stops if production has a server bound to it.
 *
 * Only invited people can make an account, and there is nobody to send the first invitation, so it also invites the
 * addresses in OWNER_EMAILS to the preview (once: not if they have an account or an invitation still good).
 *
 *   node scripts/deploy-api.mjs          make or find the storage, deploy the Worker, bind it to the Pages preview
 *   node scripts/deploy-api.mjs check    after the site is deployed, check the preview answers as it should
 *
 * Safe to run again: it looks before it makes, and it never deletes or recreates anything. Storage is made in the
 * `us` jurisdiction, which can't be changed later, and it refuses to go on if existing storage is anywhere else.
 *
 * Everything it needs comes in environment variables. Secrets are handed to wrangler on its standard input, never
 * on a command line, and are blanked out of anything printed.
 */
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const PREVIEW = Object.freeze({
  worker: "mathcanvas-api-preview",
  database: "mathcanvas-preview",
  bucket: "mathcanvas-pictures-preview",
  pages: "mathcanvas",
  branch: "redesign",
  jurisdiction: "us",
});

const API = "https://api.cloudflare.com/client/v4";

/** What the owner supplies, and where (GitHub → the repository → Settings → Secrets and variables → Actions). */
export const INPUTS = [
  ["CLOUDFLARE_ACCOUNT_ID", "variable", "CLOUDFLARE_ACCOUNT_ID"],
  ["CLOUDFLARE_API_TOKEN", "secret", "CLOUDFLARE_PREVIEW_TOKEN"],
  ["GOOGLE_CLIENT_ID", "variable", "GOOGLE_CLIENT_ID"],
  ["GOOGLE_CLIENT_SECRET", "secret", "GOOGLE_CLIENT_SECRET"],
  ["OWNER_EMAILS", "secret", "OWNER_EMAILS"],
];
const CHECK_INPUTS = INPUTS.filter(([name]) => !["GOOGLE_CLIENT_SECRET", "OWNER_EMAILS"].includes(name));

/** An error to show as it is: what is wrong and, where it helps, what to do. */
export class Stop extends Error {
  name = "Stop";
}

export function requireInputs(env, inputs = INPUTS) {
  const missing = inputs.filter(([name]) => !env[name]?.trim());
  if (missing.length) {
    throw new Stop(
      "Something is missing in GitHub (Settings → Secrets and variables → Actions):\n" +
        missing.map(([, kind, shown]) => `  - the ${kind} named ${shown}`).join("\n") +
        "\nSee docs/hosting.md, “Classes on the preview”.",
    );
  }
}

/** Blanks out every secret, so nothing printed can carry one. */
export function redactor(env) {
  const secrets = ["CLOUDFLARE_API_TOKEN", "GOOGLE_CLIENT_SECRET", "OWNER_EMAILS"]
    .flatMap((name) => {
      const value = env[name]?.trim();
      // Each address of the list too: one of them alone is as personal as all.
      return value ? [value, ...(name === "OWNER_EMAILS" ? value.split(",").map((v) => v.trim()) : [])] : [];
    })
    .filter((value) => value.length >= 4)
    .sort((a, b) => b.length - a.length);
  return (text) => secrets.reduce((out, secret) => out.split(secret).join("***"), String(text));
}

const INVITATION_DAYS = 14;

/** Invites one address to a space of their own, unless they have an account or an invitation still good. */
export const INVITE_SQL = `INSERT INTO invitations (id, email, created_at, expires_at)
  SELECT ?1, ?2, CAST(?3 AS INTEGER), CAST(?4 AS INTEGER)
  WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = ?2)
    AND NOT EXISTS (SELECT 1 FROM invitations WHERE email = ?2 AND organization_id IS NULL AND accepted_at IS NULL
      AND withdrawn_at IS NULL AND expires_at > CAST(?3 AS INTEGER))`;

export function ownerAddresses(env) {
  const list = env.OWNER_EMAILS.split(",")
    .map((address) => address.trim().toLowerCase())
    .filter(Boolean);
  if (!list.length || list.some((address) => !/^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(address))) {
    throw new Stop(
      "The secret OWNER_EMAILS should be one email address, or several with commas between them, and nothing else.",
    );
  }
  return list;
}

/**
 * The only changes this script may make at Cloudflare through its API: a preview database, a preview bucket, an
 * invitation in the preview database (`databaseId`, once it is known), and the preview half of the Pages project's
 * settings. Everything else is refused here, before it is sent.
 */
export function allowed(method, pathname, body, databaseId) {
  if (method === "GET") return true;
  if (databaseId && method === "POST" && pathname.endsWith(`/d1/database/${databaseId}/query`)) {
    return body?.sql === INVITE_SQL;
  }
  if (method === "POST" && pathname.endsWith("/d1/database")) return body?.name === PREVIEW.database;
  if (method === "POST" && pathname.endsWith("/r2/buckets")) return body?.name === PREVIEW.bucket;
  if (method === "PATCH" && pathname.endsWith(`/pages/projects/${PREVIEW.pages}`)) {
    const onlyPreview = (value, key) => Object.keys(value ?? {}).join() === key;
    return onlyPreview(body, "deployment_configs") && onlyPreview(body.deployment_configs, "preview");
  }
  return false;
}

export function cloudflare(env, fetch) {
  const account = `${API}/accounts/${env.CLOUDFLARE_ACCOUNT_ID.trim()}`;
  async function call(method, pathname, { body, headers = {} } = {}) {
    if (!allowed(method, pathname.split("?")[0], body, call.previewDatabase)) {
      throw new Error(`Refused to ${method} ${pathname}`);
    }
    const response = await fetch(`${account}${pathname}`, {
      method,
      headers: {
        Authorization: `Bearer ${env.CLOUDFLARE_API_TOKEN.trim()}`,
        ...(body && { "Content-Type": "application/json" }),
        ...headers,
      },
      ...(body && { body: JSON.stringify(body) }),
    });
    const answer = await response.json().catch(() => null);
    return {
      status: response.status,
      ok: response.ok && answer?.success !== false,
      result: answer?.result,
      errors: answer?.errors ?? [],
    };
  }
  /** Set once the preview's database has been found: the one database that may be written to. */
  call.previewDatabase = undefined;
  return call;
}

const why = (reply) =>
  reply.errors.map((e) => `${e.message} (${e.code})`).join("; ") || `Cloudflare answered ${reply.status}`;

function must(reply, doing) {
  if (reply.ok) return reply.result;
  const permission = reply.status === 401 || reply.status === 403;
  throw new Stop(
    `Couldn't ${doing}: ${why(reply)}.` +
      (permission ? "\nCheck the permissions of the CLOUDFLARE_PREVIEW_TOKEN token (docs/hosting.md)." : ""),
  );
}

export async function pagesProject(call) {
  const reply = await call("GET", `/pages/projects/${PREVIEW.pages}`);
  if (reply.status === 404)
    throw new Stop(`There is no Pages project named ${PREVIEW.pages} yet: deploy the site once.`);
  return must(reply, "read the Pages project");
}

const services = (project, half) => project?.deployment_configs?.[half]?.services ?? {};

/** Production must have no server: classes are switched on there only when the owner says so, not by this. */
export function productionUntouched(project) {
  if (Object.hasOwn(services(project, "production"), "API")) {
    throw new Stop(
      "Production has an API binding, and this script never touches production. Nothing was changed. " +
        "If nobody meant to add it, remove it in Cloudflare: Workers & Pages → mathcanvas → Settings → Bindings → " +
        "Production.",
    );
  }
}

async function database(call, log) {
  const list = must(await call("GET", `/d1/database?name=${PREVIEW.database}&per_page=1000`), "look for the database");
  let found = list.find((d) => d.name === PREVIEW.database);
  if (found) log(`Database ${PREVIEW.database}: found.`);
  else {
    const body = { name: PREVIEW.database, jurisdiction: PREVIEW.jurisdiction };
    found = must(await call("POST", "/d1/database", { body }), "make the database");
    log(`Database ${PREVIEW.database}: made.`);
  }
  // Asked for on its own: the list and the answer to making it aren't relied on.
  const full = must(await call("GET", `/d1/database/${found.uuid}`), "read the database");
  if (full.jurisdiction !== PREVIEW.jurisdiction) {
    throw new Stop(
      `The database ${PREVIEW.database} isn't kept in the United States (its jurisdiction is ` +
        `${full.jurisdiction ?? "not set"}). It can't be changed, and this script deletes nothing. Stopping.`,
    );
  }
  return found.uuid;
}

async function invite(call, env, databaseId, log, now) {
  for (const address of ownerAddresses(env)) {
    const params = [
      randomBytes(16).toString("base64url"),
      address,
      String(now),
      String(now + INVITATION_DAYS * 86_400_000),
    ];
    const body = { sql: INVITE_SQL, params };
    must(await call("POST", `/d1/database/${databaseId}/query`, { body }), "invite the owner");
  }
  log("The addresses in OWNER_EMAILS can sign in (invited if they had no account).");
}

async function bucket(call, log) {
  const at = `/r2/buckets/${PREVIEW.bucket}`;
  const inUs = { headers: { "cf-r2-jurisdiction": PREVIEW.jurisdiction } };
  const found = await call("GET", at, inUs);
  if (found.ok) {
    log(`Bucket ${PREVIEW.bucket}: found.`);
  } else {
    if (found.status !== 404) must(found, "look for the picture bucket (is R2 switched on for the account?)");
    // One of the same name somewhere else is a mistake to look at, not to build beside.
    for (const elsewhere of ["default", "eu"]) {
      const other = await call("GET", at, { headers: { "cf-r2-jurisdiction": elsewhere } });
      if (other.ok) {
        throw new Stop(
          `A bucket named ${PREVIEW.bucket} exists outside the United States (${elsewhere}). ` +
            "This script deletes nothing. Stopping.",
        );
      }
      if (other.status !== 404) must(other, "look for the picture bucket");
    }
    must(await call("POST", "/r2/buckets", { ...inUs, body: { name: PREVIEW.bucket } }), "make the picture bucket");
    log(`Bucket ${PREVIEW.bucket}: made.`);
  }
  const full = must(await call("GET", at, inUs), "read the picture bucket");
  if (full.jurisdiction && full.jurisdiction !== PREVIEW.jurisdiction) {
    throw new Stop(`The bucket ${PREVIEW.bucket} is in ${full.jurisdiction}, not the United States. Stopping.`);
  }
}

/** JSON with comments and trailing commas, as wrangler's configuration is written. */
export function parseJsonc(text) {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"') j += text[j] === "\\" ? 2 : 1;
      out += text.slice(i, j + 1);
      i = j;
    } else if (char === "/" && text[i + 1] === "/") {
      while (i < text.length && text[i] !== "\n") i++;
      out += "\n";
    } else if (char === "/" && text[i + 1] === "*") {
      i = text.indexOf("*/", i + 2) + 1;
    } else if (char === "," && /^(\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*[\]}]/.test(text.slice(i + 1))) {
      continue;
    } else out += char;
  }
  return JSON.parse(out);
}

/** The settings the preview takes from the top of server/wrangler.jsonc, when its own part says nothing. */
const SHARED = [
  "$schema",
  "main",
  "compatibility_date",
  "compatibility_flags",
  "send_metrics",
  "keep_vars",
  "workers_dev",
  "preview_urls",
  "observability",
  "migrations",
  "triggers",
];

/**
 * A configuration of the preview alone, with the database's real id: there is nothing of production in it for
 * wrangler to deploy by mistake.
 */
export function previewConfig(source, databaseId, clientId) {
  const preview = source.env?.preview;
  if (!preview) throw new Stop("server/wrangler.jsonc has no preview environment.");
  const config = {
    ...Object.fromEntries(SHARED.filter((key) => key in source).map((key) => [key, source[key]])),
    ...preview,
    vars: { ...preview.vars, GOOGLE_CLIENT_ID: clientId },
  };
  config.d1_databases = config.d1_databases?.map((d) => ({
    ...d,
    database_id: databaseId,
    migrations_dir: d.migrations_dir ?? "migrations",
  }));
  const wrong =
    config.name !== PREVIEW.worker ||
    config.vars.TEST_SITE !== "on" ||
    config.env !== undefined ||
    config.routes !== undefined ||
    config.route !== undefined ||
    config.workers_dev !== false ||
    config.d1_databases?.length !== 1 ||
    config.d1_databases[0].database_name !== PREVIEW.database ||
    config.r2_buckets?.length !== 1 ||
    config.r2_buckets[0].bucket_name !== PREVIEW.bucket ||
    config.r2_buckets[0].jurisdiction !== PREVIEW.jurisdiction;
  if (wrong) throw new Stop("The preview part of server/wrangler.jsonc isn't what this script expects. Stopping.");
  return config;
}

/** wrangler gets Cloudflare's two values and nothing of Google's or the owner's. */
export function wranglerEnv(env) {
  const out = { ...env, CI: "true", WRANGLER_SEND_METRICS: "false" };
  for (const name of ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "OWNER_EMAILS", "CLOUDFLARE_ENV"]) delete out[name];
  return out;
}

async function bind(call, log) {
  // Read again: what is there is kept, and only the preview's API is set.
  const project = await pagesProject(call);
  productionUntouched(project);
  const now = services(project, "preview").API;
  if (now && now.service !== PREVIEW.worker) {
    throw new Stop(`The Pages preview's API binding points at ${now.service}, not ${PREVIEW.worker}. Stopping.`);
  }
  if (now) log("Pages preview: already bound to the server.");
  else {
    const API = { service: PREVIEW.worker, environment: "production" };
    const body = { deployment_configs: { preview: { services: { ...services(project, "preview"), API } } } };
    must(await call("PATCH", `/pages/projects/${PREVIEW.pages}`, { body }), "bind the server to the Pages preview");
    log("Pages preview: bound to the server.");
  }
  const after = await pagesProject(call);
  productionUntouched(after);
  if (services(after, "preview").API?.service !== PREVIEW.worker) {
    throw new Stop("The Pages preview's API binding didn't take. Stopping.");
  }
}

export async function deploy({ env, fetch, run, log, root, files = { readFile, writeFile, rm } }) {
  requireInputs(env);
  ownerAddresses(env);
  const call = cloudflare(env, fetch);
  const project = await pagesProject(call);
  productionUntouched(project);
  const bound = services(project, "preview").API;
  if (bound && bound.service !== PREVIEW.worker) {
    throw new Stop(`The Pages preview's API binding points at ${bound.service}, not ${PREVIEW.worker}. Stopping.`);
  }

  const databaseId = await database(call, log);
  call.previewDatabase = databaseId;
  await bucket(call, log);

  const source = parseJsonc(await files.readFile(path.join(root, "server/wrangler.jsonc"), "utf8"));
  const config = previewConfig(source, databaseId, env.GOOGLE_CLIENT_ID.trim());
  // Beside the real one, so its relative paths mean the same. Never committed (.gitignore), removed afterwards.
  const file = path.join(root, "server/.preview-deploy.json");
  await files.writeFile(file, JSON.stringify(config, null, 2));
  try {
    const wrangler = async (args, input) => {
      await run([...args, "--config", file], { env: wranglerEnv(env), input });
    };
    log("Updating the database's tables…");
    await wrangler(["d1", "migrations", "apply", "DB", "--remote"]);
    await invite(call, env, databaseId, log, Date.now());
    log(`Deploying ${PREVIEW.worker}…`);
    await wrangler(["deploy"]);
    log("Setting the server's secrets…");
    await wrangler(
      ["secret", "bulk"],
      JSON.stringify({
        GOOGLE_CLIENT_SECRET: env.GOOGLE_CLIENT_SECRET.trim(),
        OWNER_EMAILS: env.OWNER_EMAILS.trim(),
      }),
    );
  } finally {
    await files.rm(file, { force: true });
  }
  await bind(call, log);
  log("The preview's server is ready. The site's next preview deploy uses it.");
}

/** A production answer that means "no server here": the Pages Function's refusal, or the site's own page. */
async function productionHasNoServer(fetch, address) {
  const reply = await fetch(`${address}/api/health`, { redirect: "manual" });
  if (!(reply.headers.get("Content-Type") ?? "").includes("application/json")) return true;
  const body = await reply.json().catch(() => null);
  return reply.status === 404 && body?.error?.code === "not_found";
}

export async function check({ env, fetch, log, tries = 12, wait = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  requireInputs(env, CHECK_INPUTS);
  const call = cloudflare(env, fetch);
  const project = await pagesProject(call);
  productionUntouched(project);
  const site = project.subdomain;
  if (!/^[a-z0-9-]+\.pages\.dev$/.test(site ?? "")) throw new Stop("Couldn't tell the site's address.");
  const preview = `https://${PREVIEW.branch}.${site}`;

  const get = (pathname) => fetch(`${preview}${pathname}`, { redirect: "manual", cache: "no-store" });
  const post = (pathname, body) =>
    fetch(`${preview}${pathname}`, {
      method: "POST",
      redirect: "manual",
      headers: { "Content-Type": "application/json", Origin: preview },
      body: JSON.stringify(body),
    });
  const json = async (reply) => reply.json().catch(() => null);

  const checks = [
    [
      "the server answers",
      async () => {
        const reply = await get("/api/health");
        return reply.status === 200 && (await json(reply))?.status === "ok";
      },
    ],
    [
      "it says it is a test site, for made-up students only",
      async () => (await json(await get("/api/auth/providers")))?.testSite === true,
    ],
    [
      "signing in with Google is offered",
      async () => (await json(await get("/api/auth/providers")))?.providers?.some((p) => p.id === "google"),
    ],
    [
      "signing in goes to Google, with your client ID and this preview's redirect address",
      async () => {
        const reply = await get("/api/auth/start?provider=google&return=/class");
        const to = new URL(reply.headers.get("Location") ?? "about:blank");
        return (
          to.hostname === "accounts.google.com" &&
          to.searchParams.get("client_id") === env.GOOGLE_CLIENT_ID.trim() &&
          to.searchParams.get("redirect_uri") === `${preview}/api/auth/callback/google`
        );
      },
    ],
    [
      "someone not signed in is refused",
      async () => {
        const reply = await get("/api/classes");
        return reply.status === 401 && (await json(reply))?.error?.code === "signed_out";
      },
    ],
    [
      "the database and picture storage can be read, and visitors' addresses reach the server",
      async () => {
        // Cloudflare's own page of what it sees of a visitor. The address is hashed here and never printed.
        const trace = await (await get("/cdn-cgi/trace")).text();
        const address = /^ip=(.+)$/m.exec(trace)?.[1];
        if (!address) return false;
        const reply = await post("/api/health/ready", { address: createHash("sha256").update(address).digest("hex") });
        const body = await json(reply);
        if (reply.status === 200 && body?.visitorAddress === false) {
          throw new Stop(
            "The server doesn't see visitors' own addresses through the Pages binding, so everyone would share one " +
              "limit on joining and signing in. Don't use the preview with a class until this is fixed.",
          );
        }
        return reply.status === 200 && body?.status === "ok" && body.visitorAddress === true;
      },
    ],
  ];

  for (const [what, ok] of checks) {
    let passed = false;
    // A new deploy, and new secrets, take a little while to arrive everywhere.
    for (let i = 0; i < tries && !passed; i++) {
      if (i) await wait(10_000);
      try {
        passed = Boolean(await ok());
      } catch (error) {
        if (error instanceof Stop) throw error;
      }
    }
    if (!passed) throw new Stop(`The preview failed a check: ${what}.`);
    log(`Checked: ${what}.`);
  }
  if (!(await productionHasNoServer(fetch, `https://${site}`))) {
    throw new Stop("The public link answers /api as a server would. It must not: look at it now.");
  }
  log("Checked: the public link still has no server.");
  log(`Try it at ${preview}/class`);
}

/** Runs the repository's own wrangler, showing what it says with secrets blanked. */
function runner(root, redact, log) {
  return (args, { env, input }) =>
    new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [path.join(root, "node_modules/wrangler/bin/wrangler.js"), ...args], {
        cwd: root,
        env,
        stdio: ["pipe", "pipe", "pipe"],
      });
      let said = "";
      child.stdout.on("data", (chunk) => (said += chunk));
      child.stderr.on("data", (chunk) => (said += chunk));
      child.on("error", reject);
      child.on("close", (code) => {
        if (said.trim()) log(redact(said.trim()));
        if (code === 0) resolve();
        else reject(new Stop(`wrangler ${args.slice(0, 2).join(" ")} failed (see above).`));
      });
      child.stdin.end(input ?? "");
    });
}

export async function main(argv, env, root) {
  const redact = redactor(env);
  const log = (text) => console.log(redact(text));
  try {
    if (argv[0] === "check") await check({ env, fetch, log });
    else if (argv.length === 0) await deploy({ env, fetch, log, root, run: runner(root, redact, log) });
    else throw new Stop("Say nothing, to deploy, or “check”.");
    return 0;
  } catch (error) {
    const text = error instanceof Stop ? error.message : (error?.stack ?? String(error));
    console.error(redact(text));
    return 1;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  process.exitCode = await main(process.argv.slice(2), process.env, root);
}
