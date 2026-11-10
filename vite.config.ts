import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Excalidraw reads this at runtime; Vite has no `process` global.
  define: { "process.env.IS_PREACT": JSON.stringify("false") },
  build: {
    chunkSizeWarningLimit: 3000,
  },
});
