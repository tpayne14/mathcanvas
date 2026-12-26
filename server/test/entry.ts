/**
 * The entry of a Worker only tests run: the deployed routes, plus one that lets the access rules be asked directly
 * inside workerd. Never deployed: wrangler.jsonc's main is src/index.ts, and
 * worker.test.ts checks that nothing from here is in the deployed bundle.
 */
import { authorize, type AccessRequest, type Actor } from "../src/access";
import { createApp, json } from "../src/app";
import { ClassRoom as Room } from "../src/classRoom";
import type { Env } from "../src/env";
import { routes } from "../src/routes";
import { comingDeletions } from "../src/yearEnd";

const TEST_ONLY_MARKER = "mathcanvas-test-only";

/** Outside the app's checks: the request is large, and from no one signed in. */
async function askRules(request: Request, env: Env): Promise<Response> {
  const { now, owners, checks } = (await request.json()) as {
    now: number;
    owners: string[];
    checks: [Actor | null, AccessRequest][];
  };
  // Reads only, so many at a time.
  const decisions = [];
  for (let i = 0; i < checks.length; i += 32) {
    const some = checks.slice(i, i + 32);
    decisions.push(
      ...(await Promise.all(some.map(([actor, request]) => authorize(env.DB, actor, request, now, owners)))),
    );
  }
  return json({ marker: TEST_ONLY_MARKER, decisions });
}

const app = createApp(routes, () => {});

// One bench serves both kinds of site: a test asks for the preview's with a header of its own.
export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname === "/api/test/authorize") return askRules(request, env);
    const response = await app(request, request.headers.has("x-bench-test-site") ? { ...env, TEST_SITE: "on" } : env);
    // The test clock of the year's end: what `me` would list on that day. Only the list; sign-ins keep real time.
    const day = request.headers.get("x-bench-now");
    if (!day || !response.ok || new URL(request.url).pathname !== "/api/auth/me") return response;
    const me = (await response.json()) as { user: { id: string } };
    const deletions = await comingDeletions(env.DB, me.user.id, Number(day));
    return new Response(JSON.stringify({ ...me, deletions }), response);
  },
} satisfies ExportedHandler<Env>;

export { BoardRoom } from "../src/boardRoom";

/** The class's room, able to say all that it keeps (live.test.ts). */
export class ClassRoom extends Room {
  async kept() {
    const tables = this.ctx.storage.sql.exec("SELECT name FROM sqlite_master WHERE type = 'table'").toArray();
    return {
      entries: [...(await this.ctx.storage.list())],
      alarm: await this.ctx.storage.getAlarm(),
      open: this.ctx.getWebSockets().filter((ws) => ws.readyState === 1).length,
      tables: tables.map((t) => String(t.name)).filter((name) => !name.startsWith("_cf_")),
    };
  }
}
