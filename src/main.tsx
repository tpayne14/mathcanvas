import "@fontsource/atkinson-hyperlegible/400.css";
import "@fontsource/atkinson-hyperlegible/700.css";
import "@fontsource/opendyslexic/400.css";
import "@fontsource/opendyslexic/700.css";
import "./index.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { ErrorBoundary } from "./ui/ErrorBoundary";
import { workspace } from "./doc/workspace";
import { MathCanvasDB } from "./persistence/autosave";
import { enforceTrustedTypes, trustedTypesReport } from "./security/trustedTypes";

function openDatabase(): MathCanvasDB | null {
  try {
    return typeof indexedDB === "undefined" ? null : new MathCanvasDB();
  } catch {
    return null;
  }
}

if (import.meta.env.VITE_E2E) {
  // Read-only hook for the Playwright suite (only in `vite build --mode e2e`).
  (window as unknown as { __mathcanvas: unknown }).__mathcanvas = { workspace, trustedTypes: trustedTypesReport };
}

// Trusted Types are required (canvas plan step 16; the owner's decision D3).
enforceTrustedTypes();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary scope="app">
      <App db={openDatabase()} />
    </ErrorBoundary>
  </StrictMode>,
);
