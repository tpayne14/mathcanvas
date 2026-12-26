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
import { watchStudentDevice } from "./persistence/studentDevice";
import { enforceTrustedTypes, trustedTypesReport } from "./security/trustedTypes";
import { startServiceWorker } from "./pwa/start";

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
// A student's things on a shared device whose time is over are cleared, whatever page is opened next.
watchStudentDevice();
// Opening and reloading with no internet: in a built app only (vite.config.ts says which builds).
if (import.meta.env.VITE_SW_ON) startServiceWorker();

const root = document.getElementById("root")!;

// Classes (/class, /join) are their own area, downloaded only there: the free app downloads none of src/class and
// sends nothing to /api.
if (/^\/(class|join)(\/|$)/.test(window.location.pathname)) {
  void import("./class/start").then(({ start }) => start(root));
} else {
  createRoot(root).render(
    <StrictMode>
      <ErrorBoundary scope="app">
        <App db={openDatabase()} />
      </ErrorBoundary>
    </StrictMode>,
  );
}
