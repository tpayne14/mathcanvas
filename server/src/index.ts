/** The deployed entry of the `mathcanvas-api` Worker (wrangler.jsonc). It never imports anything made for tests. */
import { createApp } from "./app";
import { deleteExpired } from "./cleanup";
import type { Env } from "./env";
import { routes } from "./routes";

const app = createApp(routes);

export default {
  fetch: app,
  // Once a day (wrangler.jsonc).
  async scheduled(_controller, env) {
    await deleteExpired(env.DB, Date.now());
  },
} satisfies ExportedHandler<Env>;
