import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

// The class area's browser tests (e2e-class/), against the whole thing: the built app, the Worker with local storage
// and a made-up sign-in provider (scripts/dev-class.mjs). PW_CLASS_PORT, else PW_PORT, picks the port.
const PORT = Number(process.env.PW_CLASS_PORT || process.env.PW_PORT) || 4475;
const chromium = base.projects![0]!;

export default defineConfig({
  ...base,
  testDir: "e2e-class",
  outputDir: "test-results",
  timeout: 90_000,
  use: { ...base.use, baseURL: `http://localhost:${PORT}` },
  projects: [chromium],
  webServer: {
    command: "node scripts/dev-class.mjs",
    env: { PW_CLASS_PORT: String(PORT) },
    url: `http://localhost:${PORT}`,
    reuseExistingServer: Boolean(process.env.PW_REUSE_SERVER) && !process.env.CI,
    timeout: 300_000,
  },
});
