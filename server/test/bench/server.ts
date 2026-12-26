/**
 * The full-stack test bench (docs/pm/phase3-handoff.md, step F1): the built app, the API Worker with local storage and
 * a made-up sign-in provider, behind one address, as the site is hosted. `npm run dev:class` starts it for a person to
 * try; `npm run test:e2e-class` starts it for the browser tests. Nothing here is in any bundle that is deployed:
 * server/test/worker.test.ts and e2e-class/bundle.spec.ts check.
 *
 * It listens on this machine only. Its pages let anyone sign in as anyone, which is the point, and why it must never
 * be reachable from anywhere else.
 *
 * Two request headers, both only for tests: X-Bench-Set picks which set of made-up people the provider's page offers,
 * X-Bench-Address stands in for the visitor's address (so tests running together don't share a rate limit),
 * X-Bench-Now (milliseconds) is the day the year-end list in `me` is worked out for (server/test/entry.ts), and
 * X-Bench-No-Server makes /api answer as it does before the server exists.
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { connect } from "node:net";
import type { Duplex } from "node:stream";
import path from "node:path";
import { onRequest } from "../../../functions/api/[[path]]";
import { headersFor, parseHeaders, type HeaderRule } from "../../../scripts/pages-headers";
import { newId } from "../../src/ids";
import { bundleWorker } from "../build";
import { startWorker } from "../d1";
import { CLIENT_ID, CLIENT_SECRET, ISSUER, makeProvider } from "../provider";
import type { BenchPerson, BenchSet, Role } from "./types";

/** Marks the bench's own output, for the checks that it is in no deployed or production bundle. */
export const BENCH_MARKER = "mathcanvas-bench";

/** Each new set of people has an owner of its own; the Worker's list of owners is fixed when it starts. */
const OWNERS = 300;
const ownerEmail = (n: number) => `owner${n}@example.test`;

const LABELS: Record<Role, [label: string, name: string]> = {
  teacher: ["Teacher with a space of their own", "Ms. Priyanka Oyelaran-Whitfield"],
  admin: ["School admin", "Mr. Bartholomew Castellanos-Nakamura"],
  staff: ["Teacher at the school", "Maximiliano-Alexander V."],
  aide: ["Aide at the school", "Anneliese Vanderschoot-Abubakar"],
  case: ["Case manager at the school", "Thaddeus Okonkwo-Lindqvist"],
  owner: ["The app's owner", "Rosalind Ferreira-Dunmore"],
  invited: ["Invited, no account yet", "Cassiopeia Brandt-Mwangi"],
  stranger: ["Not invited", "Leopold Achterberg-Sato"],
  unverified: ["Address not verified", "Wilhelmina Quiroga-Ashdown"],
};

async function seed(db: D1Database, set: number): Promise<BenchSet> {
  const now = Date.now();
  // Each set's school has a name of its own, so the owner's list of licenses can be searched for it.
  const school = { id: newId(), name: `Hollowbrook Consolidated Secondary School of the Northern Valley ${set}` };
  const people = {} as Record<Role, BenchPerson>;
  for (const role of Object.keys(LABELS) as Role[]) {
    const [label, name] = LABELS[role];
    const email = role === "owner" ? ownerEmail(set) : `${role}-${set}@example.test`;
    people[role] = {
      role,
      label,
      person: { sub: `bench-${set}-${role}`, email, email_verified: role !== "unverified", name },
    };
  }
  const statements: D1PreparedStatement[] = [
    db.prepare("INSERT INTO organizations VALUES (?1, 'school', ?2, ?3)").bind(school.id, school.name, now),
  ];
  const account = (role: Role) => {
    const id = newId();
    const { person } = people[role];
    people[role].userId = id;
    statements.push(
      db
        .prepare("INSERT INTO users VALUES (?1, 'google', ?2, ?3, ?4, ?5)")
        .bind(id, person.sub, person.email, person.name, now),
    );
    return id;
  };
  /** Every made-up organization is licensed, so classes can be made and changed (server/src/licenses.ts). */
  const license = (organizationId: string) =>
    statements.push(
      db
        .prepare("INSERT INTO licenses VALUES (?1, ?2, '2000-01-01', '2999-12-31', 'bench', ?3, NULL, '')")
        .bind(newId(), organizationId, now),
    );
  license(school.id);
  const member = (organizationId: string, userId: string, admin: boolean) =>
    statements.push(
      db
        .prepare("INSERT INTO organization_members VALUES (?1, ?2, ?3, ?4, NULL)")
        .bind(organizationId, userId, Number(admin), now),
    );
  for (const role of ["teacher", "owner"] as const) {
    const space = newId();
    const userId = account(role);
    statements.push(
      db.prepare("INSERT INTO organizations VALUES (?1, 'individual', ?2, ?3)").bind(space, LABELS[role][1], now),
    );
    license(space);
    member(space, userId, true);
  }
  member(school.id, account("admin"), true);
  for (const role of ["staff", "aide", "case"] as const) member(school.id, account(role), false);
  statements.push(
    db
      .prepare("INSERT INTO invitations (id, email, created_at, expires_at) VALUES (?1, ?2, ?3, ?4)")
      .bind(newId(), people.invited.person.email, now, now + 14 * 86_400_000),
  );
  await db.batch(statements);
  return { set, school, people };
}

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".png": "image/png",
  ".wasm": "application/wasm",
};

/** The built app, with public/_headers as Pages applies them, and the app's page for any address that isn't a file. */
async function serveFile(dist: string, rules: HeaderRule[], pathname: string, res: ServerResponse) {
  const wanted = path.join(dist, decodeURIComponent(pathname));
  let file = wanted.startsWith(dist + path.sep) ? wanted : dist;
  let content: Buffer;
  try {
    content = await readFile(file);
  } catch {
    if (path.extname(pathname)) {
      res.writeHead(404).end();
      return;
    }
    file = path.join(dist, "index.html");
    content = await readFile(file);
  }
  res.writeHead(200, {
    ...Object.fromEntries(headersFor(rules, pathname)),
    "content-type": TYPES[path.extname(file)] ?? "application/octet-stream",
  });
  res.end(content);
}

const escape = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** The made-up provider's page: who to sign in as. Links, so nothing here needs a script or a form. */
function providerPage(people: BenchPerson[], at: string): string {
  const link = (query: string) => `/bench/choose?${new URLSearchParams({ at })}&amp;${query}`;
  const rows = people
    .map(
      (p) =>
        `<li><a href="${link(`person=${encodeURIComponent(p.person.sub)}`)}">Sign in as ${escape(p.person.name!)}</a> (${escape(p.label)})</li>`,
    )
    .join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Made-up sign-in</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>body{font:18px/1.6 sans-serif;margin:2rem;max-width:40rem}a{display:inline-block;padding:.6rem 0}</style></head>
<body data-bench="${BENCH_MARKER}"><main><h1>Made-up sign-in</h1><p>This stands in for Google on your own computer.</p>
<ul>${rows}</ul><p><a href="${link("refuse=1")}">Don't sign in</a></p></main></body></html>`;
}

async function bodyOf(req: IncomingMessage): Promise<Uint8Array> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return new Uint8Array(Buffer.concat(chunks));
}

export interface Bench {
  url: string;
  first: BenchSet;
  close(): Promise<void>;
}

export async function startBench({ port, dist }: { port: number; dist: string }): Promise<Bench> {
  const provider = await makeProvider();
  const { code } = await bundleWorker("server/test/entry.ts");
  const { mf, db } = await startWorker({
    script: code,
    bindings: {
      GOOGLE_CLIENT_ID: CLIENT_ID,
      GOOGLE_CLIENT_SECRET: CLIENT_SECRET,
      OWNER_EMAILS: Array.from({ length: OWNERS }, (_, n) => ownerEmail(n)).join(","),
    },
    outbound: provider.handle,
  });
  const rules = parseHeaders(await readFile(path.join(dist, "_headers"), "utf8"));
  const sets: BenchSet[] = [await seed(db, 0)];
  const origin = `http://localhost:${port}`;

  async function newSet() {
    if (sets.length >= OWNERS) throw new Error("Restart the bench: it has no made-up owners left.");
    const set = sets.length;
    sets.push({} as BenchSet);
    sets[set] = await seed(db, set);
    return sets[set]!;
  }

  /** As Cloudflare does: through the Pages Function, then to the Worker, with the visitor's address. */
  async function api(req: IncomingMessage, url: URL, res: ServerResponse) {
    const headers = new Headers();
    for (const [name, value] of Object.entries(req.headers)) {
      if (value === undefined || name === "host" || name === "connection" || name.startsWith("x-bench-")) continue;
      headers.set(name, Array.isArray(value) ? value.join(", ") : value);
    }
    if (req.headers["x-bench-test-site"]) headers.set("x-bench-test-site", "on");
    if (req.headers["x-bench-now"]) headers.set("x-bench-now", String(req.headers["x-bench-now"]));
    headers.set("CF-Connecting-IP", String(req.headers["x-bench-address"] ?? "127.0.0.1"));
    const method = req.method ?? "GET";
    const body = method === "GET" || method === "HEAD" ? undefined : await bodyOf(req);
    const request = new Request(url, { method, headers, body: body as BodyInit | undefined });
    const answer = await onRequest({
      request,
      env: req.headers["x-bench-no-server"]
        ? {}
        : {
            API: {
              fetch: async (passed) => {
                const reply = await mf.dispatchFetch(passed.url, {
                  method: passed.method,
                  redirect: "manual",
                  headers: Object.fromEntries(passed.headers),
                  ...(body && { body }),
                });
                return reply as unknown as Response;
              },
            },
          },
    });
    const out: Record<string, string | string[]> = {};
    answer.headers.forEach((value, name) => {
      if (name !== "set-cookie" && name !== "content-encoding" && name !== "content-length") out[name] = value;
    });
    const cookies = answer.headers.getSetCookie();
    if (cookies.length) out["set-cookie"] = cookies;
    // The provider is this bench's own page.
    const location = answer.headers.get("location");
    if (location?.startsWith(`${ISSUER}/`)) out.location = `/bench/sign-in?${new URLSearchParams({ at: location })}`;
    res.writeHead(answer.status, out);
    res.end(Buffer.from(await answer.arrayBuffer()));
  }

  const peopleOf = (req: IncomingMessage) => sets[Number(req.headers["x-bench-set"] ?? 0)] ?? sets[0]!;

  async function handle(req: IncomingMessage, res: ServerResponse) {
    const url = new URL(req.url ?? "/", origin);
    if (url.pathname === "/api" || url.pathname.startsWith("/api/")) return api(req, url, res);
    const html = { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" };
    if (url.pathname === "/bench/sign-in") {
      res.writeHead(200, html);
      res.end(providerPage(Object.values(peopleOf(req).people), url.searchParams.get("at") ?? ""));
      return;
    }
    if (url.pathname === "/bench/choose") {
      const at = new URL(url.searchParams.get("at") ?? "");
      const back = new URL(at.searchParams.get("redirect_uri")!);
      const who = Object.values(peopleOf(req).people).find((p) => p.person.sub === url.searchParams.get("person"));
      const answer: Record<string, string> = url.searchParams.get("refuse")
        ? { error: "access_denied" }
        : { code: provider.consent(at.href, who!.person) };
      back.search = new URLSearchParams({ state: at.searchParams.get("state")!, iss: ISSUER, ...answer }).toString();
      // Only back to this bench: it isn't a redirector to anywhere.
      if (back.origin !== origin) return void res.writeHead(400).end();
      res.writeHead(303, { location: back.href }).end();
      return;
    }
    if (url.pathname === "/bench/people" && req.method === "POST") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(await newSet()));
      return;
    }
    return serveFile(dist, rules, url.pathname, res);
  }

  /**
   * A live socket's upgrade goes to the Worker as it is, then bytes both ways: Cloudflare and the Pages Function pass
   * an upgrade through unchanged, and the Worker sees this bench's address (from Host) and the page's Origin.
   */
  const workerAt = await mf.ready;
  const open = new Set<Duplex>();
  function upgrade(req: IncomingMessage, socket: Duplex, head: Buffer) {
    socket.on("error", () => socket.destroy());
    if (!req.url?.startsWith("/api/") || req.headers["x-bench-no-server"]) return void socket.destroy();
    const lines = [`${req.method} ${req.url} HTTP/1.1`];
    for (let i = 0; i < req.rawHeaders.length; i += 2) {
      const name = req.rawHeaders[i]!.toLowerCase();
      if (name !== "cf-connecting-ip" && !name.startsWith("x-bench-"))
        lines.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
    }
    lines.push(`CF-Connecting-IP: ${String(req.headers["x-bench-address"] ?? "127.0.0.1")}`);
    if (req.headers["x-bench-test-site"]) lines.push("x-bench-test-site: on");
    const worker = connect(Number(workerAt.port), workerAt.hostname, () => {
      worker.write(`${lines.join("\r\n")}\r\n\r\n`);
      if (head.length) worker.write(head);
      socket.pipe(worker).pipe(socket);
    });
    open.add(socket);
    worker.on("error", () => socket.destroy());
    worker.on("close", () => socket.destroy());
    socket.on("close", () => {
      open.delete(socket);
      worker.destroy();
    });
  }

  const listen = (host: string) =>
    new Promise<ReturnType<typeof createServer>>((resolve, reject) => {
      const server = createServer((req, res) => {
        handle(req, res).catch((error) => {
          console.error(error);
          if (!res.headersSent) res.writeHead(500);
          res.end();
        });
      });
      server.on("upgrade", upgrade);
      server.once("error", reject);
      server.listen(port, host, () => resolve(server));
    });
  // "localhost" may mean either; only this machine's own addresses are listened on.
  const servers = [await listen("127.0.0.1")];
  await listen("::1").then(
    (server) => servers.push(server),
    () => {},
  );

  return {
    url: origin,
    first: sets[0]!,
    async close() {
      for (const server of servers) server.close();
      for (const socket of open) socket.destroy();
      await mf.dispose();
    },
  };
}
