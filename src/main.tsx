import "@fontsource/atkinson-hyperlegible/400.css";
import "@fontsource/atkinson-hyperlegible/700.css";
import "@fontsource/opendyslexic/400.css";
import "@fontsource/opendyslexic/700.css";
import "./index.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { workspace } from "./doc/workspace";
import { MathCanvasDB } from "./persistence/autosave";
import { installTrustedTypes, trustedTypesReport } from "./security/trustedTypes";
import { applyCanvasSwitch, resolveCanvas, useSettings } from "./settings/settings";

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

// `?canvas=svg` tries MathCanvas's own board (docs/canvas-plan.md); `?canvas=excalidraw` goes back.
applyCanvasSwitch(window.location.search);

// Trusted Types on MathCanvas's own board (canvas plan step 16) wait for the owner's decision: MathLive's
// editor writes markup the equation allowlist removes (docs/canvas-plan.md, section 8, question 1). Until
// then the policies are made, so equations go through them, but the page doesn't require them.
if (resolveCanvas(useSettings.getState().canvas) === "svg") installTrustedTypes();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App db={openDatabase()} />
  </StrictMode>,
);
