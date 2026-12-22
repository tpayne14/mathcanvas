/**
 * The entry of the Worker that tests run: the deployed routes, plus made-up ones that stand in for signing in and let
 * the access rules be asked directly inside workerd. Never deployed: wrangler.jsonc's main is src/index.ts, and
 * worker.test.ts checks that nothing from here is in the deployed bundle.
 */
import { authorize, type AccessRequest, type Actor } from "../src/access";
import { ApiError, createApp, json, type Route } from "../src/app";
import type { Env } from "../src/env";
import { routes } from "../src/routes";
import { createSession } from "../src/sessions";

const TEST_ONLY_MARKER = "mathcanvas-test-only";

const testRoutes: Route[] = [
  {
    method: "POST",
    path: "/api/test/session",
    async handler({ env, body }) {
      const { userId } = body as { userId?: string };
      if (!userId) throw new ApiError("bad_request");
      const { cookie } = await createSession(env.DB, { actor: { kind: "user", userId }, sharedDevice: false });
      return json({ marker: TEST_ONLY_MARKER }, 200, { "Set-Cookie": cookie });
    },
  },
  {
    method: "GET",
    path: "/api/test/whoami",
    async handler({ requireSession }) {
      return json((await requireSession()).actor);
    },
  },
  {
    method: "POST",
    path: "/api/test/authorize",
    maxBodyBytes: 4 * 1024 * 1024,
    async handler({ env, body }) {
      const { now, checks } = body as { now: number; checks: [Actor | null, AccessRequest][] };
      const decisions = [];
      for (const [actor, request] of checks) decisions.push(await authorize(env.DB, actor, request, now));
      return json(decisions);
    },
  },
];

const app = createApp([...routes, ...testRoutes], () => {});

export default { fetch: app } satisfies ExportedHandler<Env>;
