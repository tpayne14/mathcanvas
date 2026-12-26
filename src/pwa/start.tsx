/** Turns on the service worker and its new-version notice. Only in a built app (vite.config.ts). */
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { serviceWorkerUrl } from "../security/trustedTypes";
import { UpdateNotice } from "./UpdateNotice";
import { listenToWorker, watchForUpdate } from "./update";

/** How often an open page asks whether there is a newer version (it also asks on every load). */
const ASK_AGAIN_MS = 60 * 60 * 1000;

async function register(container: ServiceWorkerContainer): Promise<void> {
  const registration = await container.register(serviceWorkerUrl());
  watchForUpdate(registration, () => container.controller !== null);
  let asked = Date.now();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible" || Date.now() - asked < ASK_AGAIN_MS) return;
    asked = Date.now();
    registration.update().catch(() => {}); // No internet: it is asked again later.
  });
}

export function startServiceWorker(): void {
  // Absent in a browser with service workers off (some private windows): the app then needs the internet to load.
  if (!("serviceWorker" in navigator)) return;
  const container = navigator.serviceWorker;
  const host = document.createElement("div");
  document.body.append(host);
  createRoot(host).render(
    <StrictMode>
      <UpdateNotice />
    </StrictMode>,
  );
  listenToWorker(container, () => window.location.reload());
  // After the page has loaded, so keeping the files doesn't slow the first visit.
  const go = () => void register(container).catch((e: unknown) => console.warn("MathCanvas can't work offline.", e));
  if (document.readyState === "complete") go();
  else window.addEventListener("load", go, { once: true });
}
