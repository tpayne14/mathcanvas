import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { excalidrawLinkIcon } from "./scripts/excalidraw-link-icon";
import { headersFor, parseHeaders } from "./scripts/pages-headers";

/** Serves the hosted app's headers (public/_headers) from `vite preview`, so e2e tests run under the real policy. */
function pagesHeaders(): Plugin {
  return {
    name: "mathcanvas:pages-headers",
    configurePreviewServer(server) {
      const file = path.resolve(server.config.root, server.config.build.outDir, "_headers");
      const rules = existsSync(file) ? parseHeaders(readFileSync(file, "utf8")) : [];
      server.middlewares.use((req, res, next) => {
        const { pathname } = new URL(req.url ?? "/", "http://localhost");
        for (const [name, value] of headersFor(rules, pathname)) res.setHeader(name, value);
        next();
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), pagesHeaders(), excalidrawLinkIcon()],
  // Excalidraw reads this at runtime; Vite has no `process` global.
  define: { "process.env.IS_PREACT": JSON.stringify("false") },
  build: {
    chunkSizeWarningLimit: 3000,
  },
});
