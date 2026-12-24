import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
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

/**
 * The Speech Rule Engine (braille, roadmap 2.17) loads its rule files from a CDN by default, and starts doing so the
 * moment it is imported. This points it at the app's own copies (public/sre-mathmaps) instead, so nothing is
 * requested from outside and the Content-Security-Policy stays as it is. It fails the build if the package changes
 * so that the address is no longer found, rather than quietly going back to the CDN.
 */
function sreOwnMathmaps(): Plugin {
  return {
    name: "mathcanvas:sre-own-mathmaps",
    transform(code, id) {
      if (!/speech-rule-engine\/mjs\/common\/variables\.js$/.test(id)) return null;
      const cdn = /Variables\.url = 'https:\/\/cdn\.jsdelivr\.net[^;]*;/;
      const xpath = /Variables\.WGXpath = '[^']*';/;
      if (!cdn.test(code) || !xpath.test(code))
        throw new Error("speech-rule-engine changed: check its rule file address");
      return {
        code: code.replace(cdn, "Variables.url = '/sre-mathmaps';").replace(xpath, "Variables.WGXpath = '';"),
        map: null,
      };
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), pagesHeaders(), sreOwnMathmaps()],
  // Excalidraw reads this at runtime; Vite has no `process` global.
  define: { "process.env.IS_PREACT": JSON.stringify("false") },
  build: {
    chunkSizeWarningLimit: 3000,
    rollupOptions: {
      output: {
        // Chunks holding any of src/class are named so, and an e2e test holds that the board downloads none of them.
        chunkFileNames: (chunk) =>
          chunk.moduleIds.some((id) => id.includes("/src/class/"))
            ? "assets/class-[name]-[hash].js"
            : "assets/[name]-[hash].js",
      },
    },
  },
});
