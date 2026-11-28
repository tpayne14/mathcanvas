import { defineConfig, devices } from "@playwright/test";

// PW_PORT lets several checkouts run their own build at once; PW_CHROMIUM points at a Chromium already on the machine.
const PORT = Number(process.env.PW_PORT) || 4173;
const CHROMIUM = process.env.PW_CHROMIUM || undefined;

const chromium = {
  ...devices["Desktop Chrome"],
  viewport: { width: 1400, height: 900 },
  // A fake microphone (it beeps), allowed without asking, for voice input.
  permissions: ["microphone"],
  launchOptions: {
    executablePath: CHROMIUM,
    args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
  },
};

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [
    // Every test, on MathCanvas's own board (the only one since 1.8).
    { name: "chromium", use: chromium },
    // The new board in Safari's engine (iPads come first): board.spec.ts only. Only with PW_WEBKIT set, as in CI,
    // which can download WebKit (`npx playwright install --with-deps webkit`); this container can't.
    ...(process.env.PW_WEBKIT
      ? [
          {
            name: "webkit-board",
            use: { ...devices["Desktop Safari"], viewport: { width: 1400, height: 900 } },
            testMatch: /(^|[/])board\.spec\.ts$/,
          },
        ]
      : []),
  ],
  // Tests run against a production build. `--mode e2e` only adds a read-only test hook.
  webServer: {
    command: `npx vite build --mode e2e --outDir dist-e2e && npx vite preview --outDir dist-e2e --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 300_000,
  },
});
