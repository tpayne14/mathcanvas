// The preview's deploy script against a made-up Cloudflare and a made-up wrangler: nothing here leaves the computer.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  allowed,
  check,
  deploy,
  INVITE_SQL,
  main,
  parseJsonc,
  PREVIEW,
  previewConfig,
  redactor,
  wranglerEnv,
  type Env,
} from "./deploy-api.mjs";

const root = path.resolve(import.meta.dirname, "..");
const WRANGLER_JSONC = readFileSync(path.join(root, "server/wrangler.jsonc"), "utf8");

const ENV: Env = {
  CLOUDFLARE_ACCOUNT_ID: "acc123",
  CLOUDFLARE_API_TOKEN: "cf-token-secret",
  GOOGLE_CLIENT_ID: "123.apps.googleusercontent.com",
  GOOGLE_CLIENT_SECRET: "google-very-secret",
  OWNER_EMAILS: "owner.person@example.test, second@example.test",
  PATH: "/usr/bin",
};
const SECRETS = ["cf-token-secret", "google-very-secret", "owner.person@example.test", "second@example.test"];

interface Request_ {
  method: string;
  path: string;
  jurisdiction?: string;
  body?: unknown;
}

type Services = Record<string, { service: string; environment: string }>;

/** Cloudflare's side, as far as the script asks of it. */
function cloud({
  database = null as string | null | undefined,
  buckets = [] as string[],
  production = {} as Services,
  preview = {} as Services,
  patchTouchesProduction = false,
  patchIgnored = false,
} = {}) {
  const state = {
    database: database === null ? null : { uuid: "db-uuid", name: PREVIEW.database, jurisdiction: database },
    buckets: [...buckets],
    production: { ...production },
    preview: { ...preview },
  };
  const requests: Request_[] = [];
  const reply = (status: number, result: unknown, errors: unknown[] = []) =>
    new Response(JSON.stringify({ success: status < 400, result, errors }), { status });
  const missing = () => reply(404, null, [{ code: 10006, message: "not found" }]);

  const fetch = async (url: string, init: RequestInit = {}) => {
    const { pathname } = new URL(url);
    const at = pathname.replace("/client/v4/accounts/acc123", "");
    const method = init.method ?? "GET";
    const headers = new Headers(init.headers);
    const jurisdiction = headers.get("cf-r2-jurisdiction") ?? undefined;
    const body = init.body ? JSON.parse(init.body as string) : undefined;
    requests.push({ method, path: at, jurisdiction, body });
    expect(headers.get("Authorization")).toBe("Bearer cf-token-secret");

    if (at === "/pages/projects/mathcanvas") {
      if (method === "PATCH" && !patchIgnored) {
        Object.assign(state.preview, body.deployment_configs.preview.services);
        if (patchTouchesProduction) state.production.API = state.preview.API!;
      }
      return reply(200, {
        subdomain: "mathcanvas-ano.pages.dev",
        deployment_configs: { production: { services: state.production }, preview: { services: state.preview } },
      });
    }
    if (at === "/d1/database") {
      if (method === "POST") {
        state.database = { uuid: "db-uuid", name: body.name, jurisdiction: body.jurisdiction };
        return reply(200, state.database);
      }
      return reply(200, state.database ? [state.database] : []);
    }
    if (at === "/d1/database/db-uuid") return reply(200, state.database);
    if (at === "/d1/database/db-uuid/query") return reply(200, [{ success: true }]);
    if (at === "/r2/buckets" && method === "POST") {
      state.buckets.push(`${jurisdiction}:${body.name}`);
      return reply(200, { name: body.name, jurisdiction });
    }
    if (at === `/r2/buckets/${PREVIEW.bucket}`) {
      return state.buckets.includes(`${jurisdiction}:${PREVIEW.bucket}`)
        ? reply(200, { name: PREVIEW.bucket, jurisdiction })
        : missing();
    }
    return missing();
  };
  return { fetch, state, requests, writes: () => requests.filter((r) => r.method !== "GET") };
}

/** wrangler and the files it is given. `failOn` makes that command fail. */
function tools({ failOn = "" } = {}) {
  const commands: { args: string[]; env: Env; input?: string; config: Record<string, unknown> }[] = [];
  const files = new Map<string, string>([[path.join(root, "server/wrangler.jsonc"), WRANGLER_JSONC]]);
  return {
    commands,
    files,
    io: {
      readFile: async (file: string) => files.get(file)!,
      writeFile: async (file: string, content: string) => void files.set(file, content),
      rm: async (file: string) => void files.delete(file),
    },
    run: async (args: string[], { env, input }: { env: Env; input?: string }) => {
      const file = args[args.indexOf("--config") + 1]!;
      commands.push({ args, env, input, config: JSON.parse(files.get(file)!) });
      if (failOn && args.join(" ").startsWith(failOn)) throw new Error(`failed: ${args[0]}`);
    },
  };
}

const run = async (made: ReturnType<typeof cloud>, using = tools(), env: Env = ENV) => {
  const said: string[] = [];
  await deploy({ env, fetch: made.fetch, run: using.run, files: using.io, root, log: (text) => said.push(text) });
  return { said, using };
};

describe("deploying the preview's server", () => {
  it("makes what is missing in the United States, then deploys and binds the preview only", async () => {
    const made = cloud();
    const { using } = await run(made);
    const invitations = ["owner.person@example.test", "second@example.test"].map((address) => ({
      method: "POST",
      path: "/d1/database/db-uuid/query",
      body: {
        sql: INVITE_SQL,
        params: [expect.stringMatching(/^[A-Za-z0-9_-]{22}$/), address, expect.any(String), expect.any(String)],
      },
    }));
    expect(made.writes()).toEqual(
      [
        { method: "POST", path: "/d1/database", body: { name: "mathcanvas-preview", jurisdiction: "us" } },
        { method: "POST", path: "/r2/buckets", jurisdiction: "us", body: { name: "mathcanvas-pictures-preview" } },
        {
          method: "PATCH",
          path: "/pages/projects/mathcanvas",
          body: {
            deployment_configs: {
              preview: { services: { API: { service: "mathcanvas-api-preview", environment: "production" } } },
            },
          },
        },
      ].flatMap((write, i) => (i === 2 ? [...invitations, write] : [write])),
    );
    expect(using.commands.map((c) => c.args.slice(0, -2).join(" "))).toEqual([
      "d1 migrations apply DB --remote",
      "deploy",
      "secret bulk",
    ]);
    for (const { args, config } of using.commands) {
      expect(args).not.toContain("--env");
      expect(args).not.toContain("-e");
      expect(config).toMatchObject({
        name: "mathcanvas-api-preview",
        workers_dev: false,
        vars: { GOOGLE_CLIENT_ID: ENV.GOOGLE_CLIENT_ID, TEST_SITE: "on" },
        d1_databases: [{ database_name: "mathcanvas-preview", database_id: "db-uuid" }],
        r2_buckets: [{ bucket_name: "mathcanvas-pictures-preview", jurisdiction: "us" }],
      });
      expect(config).not.toHaveProperty("env");
    }
    // The temporary configuration is gone.
    expect([...using.files.keys()]).toEqual([path.join(root, "server/wrangler.jsonc")]);
    expect(made.state.production).toEqual({});
  });

  it("changes nothing that is already there when it runs again", async () => {
    const made = cloud();
    await run(made);
    const made_ = () => made.writes().filter((r) => !r.path.endsWith("/query"));
    const writes = made_().length;
    await run(made);
    // Only the invitations are sent again, and the database takes them only when needed (server/test/invite.test.ts).
    expect(made_()).toHaveLength(writes);
  });

  it("keeps the preview's other bindings", async () => {
    const made = cloud({ preview: { OTHER: { service: "other", environment: "production" } } });
    await run(made);
    expect(Object.keys(made.state.preview).sort()).toEqual(["API", "OTHER"]);
  });

  it.each([
    ["a database outside the United States", cloud({ database: "eu" })],
    ["a database with no jurisdiction", cloud({ database: "" })],
    ["a bucket outside the United States", cloud({ buckets: [`default:${PREVIEW.bucket}`] })],
    ["a bucket kept in Europe", cloud({ buckets: [`eu:${PREVIEW.bucket}`] })],
  ])("stops at %s, deploying and deleting nothing", async (_, made) => {
    const using = tools();
    await expect(run(made, using)).rejects.toThrow(/Stopping/);
    expect(using.commands).toEqual([]);
    expect(made.requests.filter((r) => r.method === "DELETE" || r.method === "PATCH")).toEqual([]);
  });

  it("does nothing at all when production already has a server bound", async () => {
    const made = cloud({ production: { API: { service: "mathcanvas-api", environment: "production" } } });
    const using = tools();
    await expect(run(made, using)).rejects.toThrow(/never touches production/);
    expect(made.writes()).toEqual([]);
    expect(using.commands).toEqual([]);
  });

  it("says so if production has a server bound afterwards", async () => {
    await expect(run(cloud({ patchTouchesProduction: true }))).rejects.toThrow(/never touches production/);
  });

  it("says so if the preview's binding didn't take", async () => {
    await expect(run(cloud({ patchIgnored: true }))).rejects.toThrow(/didn't take/);
  });

  it("leaves alone a preview bound to some other server", async () => {
    const made = cloud({ preview: { API: { service: "mathcanvas-api", environment: "production" } } });
    await expect(run(made)).rejects.toThrow(/points at mathcanvas-api/);
    expect(made.writes()).toEqual([]);
  });

  it.each(["d1 migrations", "deploy", "secret bulk"])(
    "stops half way when '%s' fails: no binding, and no file left",
    async (failOn) => {
      const made = cloud();
      const using = tools({ failOn });
      await expect(run(made, using)).rejects.toThrow(/failed/);
      expect(made.requests.filter((r) => r.method === "PATCH")).toEqual([]);
      expect([...using.files.keys()]).toEqual([path.join(root, "server/wrangler.jsonc")]);
      // And a run after it finishes the job.
      await run(made);
      expect(made.state.preview.API?.service).toBe("mathcanvas-api-preview");
    },
  );

  it("hands secrets to wrangler on its input only, and prints none", async () => {
    const made = cloud();
    const { said, using } = await run(made);
    const secretBulk = using.commands.at(-1)!;
    expect(JSON.parse(secretBulk.input!)).toEqual({
      GOOGLE_CLIENT_SECRET: "google-very-secret",
      OWNER_EMAILS: ENV.OWNER_EMAILS,
    });
    // The owner's addresses go to the preview's own database, to invite them, and nowhere else.
    const elsewhere = JSON.stringify([
      said,
      using.commands.map((c) => [c.args, c.env, c.config]),
      made.requests.filter((r) => !r.path.endsWith("/query")),
    ]).replaceAll("cf-token-secret", "");
    for (const secret of SECRETS) expect(elsewhere).not.toContain(secret);
    expect(using.commands[0]!.env).not.toHaveProperty("GOOGLE_CLIENT_SECRET");
    expect(using.commands[0]!.env).not.toHaveProperty("OWNER_EMAILS");
  });

  it("names what is missing, in plain words, before asking Cloudflare anything", async () => {
    const made = cloud();
    const env = { ...ENV, GOOGLE_CLIENT_SECRET: "", CLOUDFLARE_API_TOKEN: undefined };
    await expect(run(made, tools(), env)).rejects.toThrow(
      /the secret named CLOUDFLARE_PREVIEW_TOKEN\n {2}- the secret named GOOGLE_CLIENT_SECRET/,
    );
    expect(made.requests).toEqual([]);
  });

  it("says when OWNER_EMAILS isn't addresses, without printing it", async () => {
    const made = cloud();
    const env = { ...ENV, OWNER_EMAILS: "Ms Owner <owner.person@example.test>" };
    const failed = run(made, tools(), env);
    await expect(failed).rejects.toThrow(/should be one email address/);
    await expect(run(made, tools(), env)).rejects.not.toThrow(/owner\.person/);
    expect(made.requests).toEqual([]);
  });

  it("blanks secrets out of anything printed, an error from Cloudflare included", async () => {
    expect(redactor(ENV)(`x ${SECRETS.join(" ")} y`)).toBe("x *** *** *** *** y");
    const printed: string[] = [];
    vi.spyOn(console, "error").mockImplementation((text) => void printed.push(text));
    vi.stubGlobal("fetch", async () => {
      throw new Error("refused for cf-token-secret and second@example.test");
    });
    expect(await main([], ENV, root)).toBe(1);
    vi.unstubAllGlobals();
    for (const secret of SECRETS) expect(printed.join()).not.toContain(secret);
    expect(printed.join()).toContain("***");
  });
});

describe("what the script may write", () => {
  it("lets one statement into the preview's database, and no other database or statement", () => {
    const body = { sql: INVITE_SQL, params: [] };
    expect(allowed("POST", "/d1/database/db-uuid/query", body, "db-uuid")).toBe(true);
    expect(allowed("POST", "/d1/database/other/query", body, "db-uuid")).toBe(false);
    expect(allowed("POST", "/d1/database/db-uuid/query", body)).toBe(false);
    expect(allowed("POST", "/d1/database/db-uuid/query", { sql: "DELETE FROM users" }, "db-uuid")).toBe(false);
  });

  it("is the preview's own things, and nothing else", () => {
    const project = "/pages/projects/mathcanvas";
    expect(allowed("POST", "/d1/database", { name: "mathcanvas-preview" })).toBe(true);
    expect(allowed("PATCH", project, { deployment_configs: { preview: {} } })).toBe(true);
    for (const [method, at, body] of [
      ["POST", "/d1/database", { name: "mathcanvas" }],
      ["POST", "/r2/buckets", { name: "mathcanvas-pictures" }],
      ["PATCH", project, { deployment_configs: { production: {} } }],
      ["PATCH", project, { deployment_configs: { preview: {}, production: {} } }],
      ["PATCH", project, { production_branch: "redesign", deployment_configs: { preview: {} } }],
      ["DELETE", project, undefined],
      ["DELETE", "/d1/database/db-uuid", undefined],
      ["PUT", "/workers/scripts/mathcanvas-api", {}],
    ] as const) {
      expect(allowed(method, at, body), `${method} ${at} ${JSON.stringify(body)}`).toBe(false);
    }
  });

  it("is a configuration with nothing of production in it, or nothing at all", () => {
    const source = parseJsonc(WRANGLER_JSONC) as { env: { preview: { name: string } } };
    expect(previewConfig(source, "id", "client").name).toBe("mathcanvas-api-preview");
    const wrong = structuredClone(source);
    wrong.env.preview.name = "mathcanvas-api";
    expect(() => previewConfig(wrong, "id", "client")).toThrow(/Stopping/);
    expect(() => previewConfig({ ...source, env: {} }, "id", "client")).toThrow(/no preview/);
    expect(wranglerEnv({ ...ENV, CLOUDFLARE_ENV: "production" })).not.toHaveProperty("CLOUDFLARE_ENV");
  });

  it("marks the preview, and only the preview, as a test site", () => {
    const source = parseJsonc(WRANGLER_JSONC) as { vars?: object; env: { preview: { vars?: object } } };
    expect(source.vars).toBeUndefined();
    expect(previewConfig(source, "id", "client").vars).toEqual({ TEST_SITE: "on", GOOGLE_CLIENT_ID: "client" });
    const unmarked = structuredClone(source);
    delete unmarked.env.preview.vars;
    expect(() => previewConfig(unmarked, "id", "client")).toThrow(/Stopping/);
  });

  it("reads the configuration's comments and trailing commas without eating strings", () => {
    expect(parseJsonc('{ // a\n "u": "https://x/*y*/,]", /* b */ "l": [1, 2,], }')).toEqual({
      u: "https://x/*y*/,]",
      l: [1, 2],
    });
  });
});

describe("the check after the deploy", () => {
  const ADDRESS = "203.0.113.9";
  const site = "https://redesign.mathcanvas-ano.pages.dev";

  function preview({
    seesAddress = true,
    google = true,
    productionServer = false,
    classes = 401,
    testSite = true,
  } = {}) {
    const made = cloud();
    const json = (status: number, body: unknown) => Response.json(body, { status });
    return {
      made,
      fetch: async (url: string, init: RequestInit = {}) => {
        if (url.startsWith("https://api.cloudflare.com/")) return made.fetch(url, init);
        const { origin, pathname } = new URL(url);
        if (origin !== site) {
          return productionServer
            ? json(200, { status: "ok" })
            : new Response("<!doctype html>", { headers: { "Content-Type": "text/html" } });
        }
        if (pathname === "/api/health") return json(200, { status: "ok" });
        if (pathname === "/api/auth/providers")
          return json(200, { providers: google ? [{ id: "google" }] : [], ...(testSite && { testSite }) });
        if (pathname === "/api/auth/start") {
          const to = new URL("https://accounts.google.com/o/oauth2/v2/auth");
          to.searchParams.set("client_id", ENV.GOOGLE_CLIENT_ID!);
          to.searchParams.set("redirect_uri", `${site}/api/auth/callback/google`);
          return new Response(null, { status: 303, headers: { Location: to.href } });
        }
        if (pathname === "/api/classes") return json(classes, { error: { code: "signed_out" } });
        if (pathname === "/cdn-cgi/trace") return new Response(`h=x\nip=${ADDRESS}\n`);
        if (pathname === "/api/health/ready") {
          expect(new Headers(init.headers).get("Origin")).toBe(site);
          const said = JSON.parse(init.body as string).address;
          const match = said === createHash("sha256").update(ADDRESS).digest("hex");
          return json(200, { status: "ok", visitorAddress: seesAddress && match });
        }
        return json(404, { error: { code: "not_found" } });
      },
    };
  }
  const checked = async (options?: Parameters<typeof preview>[0]) => {
    const said: string[] = [];
    const { fetch, made } = preview(options);
    await check({ env: ENV, fetch, log: (text) => said.push(text), tries: 2, wait: async () => {} });
    return { said: said.join("\n"), made };
  };

  it("passes on a preview that is as it should be, and writes nothing", async () => {
    const { said, made } = await checked();
    expect(said).toContain(`Try it at ${site}/class`);
    expect(said).not.toContain(ADDRESS);
    expect(made.writes()).toEqual([]);
  });

  it.each([
    [{ google: false }, /Google is offered/],
    [{ testSite: false }, /test site/],
    [{ classes: 200 }, /not signed in is refused/],
    [{ seesAddress: false }, /share one limit/],
    [{ productionServer: true }, /public link answers/],
  ])("fails when something is wrong (%o)", async (options, words) => {
    await expect(checked(options)).rejects.toThrow(words);
  });
});

describe("CI", () => {
  const ci = readFileSync(path.join(root, ".github/workflows/ci.yml"), "utf8");
  const job = (name: string) => ci.slice(ci.indexOf(`\n  ${name}:\n`)).split(/\n {2}[a-z0-9-]+:\n/)[1]!;

  it("deploys the server only from redesign with the switch on, after every test job", () => {
    const api = job("api-preview");
    expect(api).toContain("needs: [check, e2e, e2e-webkit, e2e-class]");
    expect(api).toContain("github.ref == 'refs/heads/redesign'");
    expect(api).toContain("vars.CLASSES_PREVIEW == 'on'");
    expect(api).toContain("github.event_name != 'pull_request'");
    expect(api).toContain("run: node scripts/deploy-api.mjs\n");
  });

  it("holds the site back when the server's deploy fails, and not when it is switched off", () => {
    const site = job("deploy");
    expect(site).toContain("needs: [check, e2e, e2e-webkit, e2e-class, api-preview]");
    for (const part of [
      "!cancelled()",
      "needs.check.result == 'success'",
      "needs.e2e.result == 'success'",
      "needs.e2e-webkit.result == 'success'",
      "needs.e2e-class.result == 'success'",
      "(needs.api-preview.result == 'success' || needs.api-preview.result == 'skipped')",
    ]) {
      expect(site).toContain(part);
    }
  });

  it("passes the Chromium tests only when every part of them passed, under the name main requires", () => {
    expect(job("e2e-chromium")).toContain("shard: [1, 2, 3, 4]");
    expect(job("e2e-chromium")).toContain("--shard=${{ matrix.shard }}/${{ strategy.job-total }}");
    expect(job("e2e-chromium")).toContain("name: playwright-report-chromium-${{ matrix.shard }}");
    const gate = job("e2e");
    expect(gate).toContain("name: e2e (chromium)");
    // The offline tests count under the same name, so they are required too.
    expect(gate).toContain("needs: [e2e-chromium, e2e-offline]");
    // Skipped would count as passed.
    expect(gate).toContain("if: always() &&");
    expect(gate).toContain('run: test "${{ needs.e2e-chromium.result }}" = success');
    expect(gate).toContain('test "${{ needs.e2e-offline.result }}" = success');
    expect(job("e2e-offline")).toContain("run: npm run test:e2e-offline");
    expect(job("e2e-webkit")).toContain("name: e2e (webkit-board)");
  });

  it("lets a run of redesign or main finish, and never deploys an older commit over a newer one", () => {
    expect(ci).toContain(
      "cancel-in-progress: ${{ github.ref != 'refs/heads/main' && github.ref != 'refs/heads/redesign' }}",
    );
    for (const name of ["api-preview", "deploy"]) {
      expect(job(name)).toContain("if: github.run_attempt > 1");
      expect(job(name)).toContain('[ "$head" != "$GITHUB_SHA" ]');
      expect(job(name).indexOf("run_attempt > 1")).toBeLessThan(job(name).indexOf("run: npm ci"));
    }
  });
});
