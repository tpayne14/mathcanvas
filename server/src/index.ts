/** The deployed entry of the `mathcanvas-api` Worker (wrangler.jsonc). It never imports anything made for tests. */
import { createApp } from "./app";
import { retryCleanups } from "./boards";
import { deleteExpired } from "./cleanup";
import type { Env } from "./env";
import { routes } from "./routes";
import { deleteEndedClasses } from "./yearEnd";

const app = createApp(routes);

export default {
  fetch: app,
  // Once a day (wrangler.jsonc).
  async scheduled(_controller, env) {
    const now = Date.now();
    await deleteExpired(env.DB, now);
    await deleteEndedClasses(env.DB, now);
    await retryCleanups(env);
  },
} satisfies ExportedHandler<Env>;

export { BoardRoom } from "./boardRoom";
export { ClassRoom } from "./classRoom";
