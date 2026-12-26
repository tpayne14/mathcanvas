import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { VitePWA } from "vite-plugin-pwa";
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

/**
 * The service worker (src/pwa/sw.ts): every file of the build is kept on the device, so MathCanvas opens with no
 * internet. Nothing else is ever cached (docs/hosting.md, "Opening with no internet").
 */
function serviceWorker() {
  return VitePWA({
    strategies: "injectManifest",
    srcDir: "src/pwa",
    filename: "sw.ts",
    // Registered by src/pwa/start.tsx, under Trusted Types. No web app manifest: this is not an installable app yet.
    injectRegister: false,
    manifest: false,
    injectManifest: {
      // `.woff` is left out: every browser with service workers takes the `.woff2` beside it.
      globPatterns: ["**/*.{html,js,css,woff2,svg,json}"],
      // The math engine is in the main file (about 10 MB before compression).
      maximumFileSizeToCacheInBytes: 15 * 1024 * 1024,
      dontCacheBustURLsMatching: /^assets\//,
      rollupFormat: "iife",
      // The same page fetched from /join, so it comes with that path's headers (the camera, for scanning a card).
      manifestTransforms: [
        (entries) => {
          const page = entries.find((entry) => entry.url === "index.html");
          if (!page) throw new Error("index.html is missing from the service worker's files");
          return { manifest: [...entries, { ...page, url: "join" }], warnings: [] };
        },
      ],
    },
  });
}

export default defineConfig(({ command, mode }) => {
  // On in a production build (and so in `vite preview`); off in the dev server, and in the e2e and class-bench builds
  // (`--mode e2e`) unless a test asks with VITE_SW=on.
  const offline = command === "build" && (mode !== "e2e" || process.env.VITE_SW === "on");
  return {
    plugins: [react(), tailwindcss(), pagesHeaders(), sreOwnMathmaps(), offline && serviceWorker()],
    define: {
      // Excalidraw reads this at runtime; Vite has no `process` global.
      "process.env.IS_PREACT": JSON.stringify("false"),
      "import.meta.env.VITE_SW_ON": JSON.stringify(offline),
    },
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
  };
});
