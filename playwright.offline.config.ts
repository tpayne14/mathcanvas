import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

// Opening and reloading with no internet (e2e/offline-open.spec.ts and e2e-class/offline-open.spec.ts), against one
// build that has the service worker (the other suites' builds don't): the free app under `vite preview`, and the class
// area on the test bench, which has a server. PW_OFFLINE_PORT picks the first port; the bench takes the next.
const PORT = Number(process.env.PW_OFFLINE_PORT || process.env.PW_PORT) || 4573;
const chromium = base.projects![0]!;
const reuseExistingServer = Boolean(process.env.PW_REUSE_SERVER) && !process.env.CI;
const built = { VITE_SW: "on", VITE_CLASSES: "on" };

export default defineConfig({
  ...base,
  testDir: ".",
  testIgnore: [],
  outputDir: "test-results",
  // One test changes the built service worker on disk, to stand for a new version.
  workers: 1,
  fullyParallel: false,
  timeout: 90_000,
  projects: [
    {
      ...chromium,
      name: "offline-app",
      testMatch: "e2e/offline-open.spec.ts",
      use: { ...chromium.use, baseURL: `http://localhost:${PORT}` },
    },
    {
      ...chromium,
      name: "offline-class",
      testMatch: "e2e-class/offline-open.spec.ts",
      use: { ...chromium.use, baseURL: `http://localhost:${PORT + 1}` },
    },
  ],
  // Started one after the other, so the bench finds the build made.
  webServer: [
    {
      command: `npx vite build --mode e2e --outDir dist-offline && npx vite preview --outDir dist-offline --port ${PORT} --strictPort`,
      env: built,
      url: `http://localhost:${PORT}`,
      reuseExistingServer,
      timeout: 300_000,
    },
    {
      command: "node scripts/dev-class.mjs",
      env: { ...built, BENCH_DIST: "dist-offline", PW_CLASS_PORT: String(PORT + 1) },
      url: `http://localhost:${PORT + 1}`,
      reuseExistingServer,
      timeout: 300_000,
    },
  ],
});
