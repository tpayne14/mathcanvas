import { defineConfig, devices } from "@playwright/test";
import type { BoardOptions } from "./e2e/test";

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

export default defineConfig<BoardOptions>({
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
    // Excalidraw, the board everyone has until 1.8: every test.
    { name: "chromium", use: chromium },
    // MathCanvas's own board (docs/canvas-plan.md): every page opened with ?canvas=svg, and every test not tagged
    // @excalidraw (Excalidraw itself, or a board feature a later step of the plan builds; the second tag names it).
    { name: "svg-board", use: { ...chromium, board: "svg" }, grepInvert: /@excalidraw/ },
    // The new board in Safari's engine (iPads come first): board.spec.ts only. Only with PW_WEBKIT set, as in CI,
    // which can download WebKit (`npx playwright install --with-deps webkit`); this container can't.
    ...(process.env.PW_WEBKIT
      ? [
          {
            name: "webkit-board",
            use: { ...devices["Desktop Safari"], viewport: { width: 1400, height: 900 }, board: "svg" as const },
            testMatch: /(^|[/])board\.spec\.ts$/,
          },
        ]
      : []),
  ],
  // Tests run against a production build. `--mode e2e` only adds a read-only test hook.
  webServer: {
    command: `npm run assets && npx vite build --mode e2e --outDir dist-e2e && npx vite preview --outDir dist-e2e --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 300_000,
  },
});
