import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  test: {
    restoreMocks: true,
    projects: [
      {
        extends: true,
        test: {
          name: "app",
          environment: "jsdom",
          include: ["src/**/*.test.{ts,tsx}", "scripts/**/*.test.ts"],
          setupFiles: ["src/test/setup.ts"],
          // Stylesheets are skipped, except the design tokens, which tokens.test.ts reads to check their contrast.
          css: { include: [/src\/design\/tokens\.css/] },
        },
      },
      {
        extends: true,
        test: {
          // The server (server/README.md): in Node, running workerd and a local D1 through miniflare.
          name: "server",
          environment: "node",
          include: ["server/**/*.test.ts", "shared/**/*.test.ts"],
          setupFiles: ["server/test/setup.ts"],
          testTimeout: 90_000,
          hookTimeout: 60_000,
          // After the app's tests, not beside them: workerd's load made the app's slower property tests time out.
          sequence: { groupOrder: 1 },
        },
      },
    ],
  },
});
