/** The deployed entry of the `mathcanvas-api` Worker (wrangler.jsonc). It never imports anything made for tests. */
import { createApp } from "./app";
import type { Env } from "./env";
import { routes } from "./routes";

const app = createApp(routes);

export default { fetch: app } satisfies ExportedHandler<Env>;
