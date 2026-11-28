import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}", "scripts/**/*.test.ts"],
    setupFiles: ["src/test/setup.ts"],
    // Stylesheets are skipped, except the design tokens, which tokens.test.ts reads to check their contrast.
    css: { include: [/src\/design\/tokens\.css/] },
    restoreMocks: true,
  },
});
