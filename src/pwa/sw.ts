/// <reference lib="webworker" />
/**
 * The service worker: MathCanvas opens and reloads with no internet (docs/hosting.md, "Opening with no internet").
 *
 * It keeps the built app (the files of this build, listed at build time) and nothing else. There is no runtime
 * caching: a reply from `/api`, and anything a signed-in person sees, always comes from the network and is never
 * put in a cache. A new version waits until every MathCanvas tab is closed, or until the person presses Reload.
 */
import { cleanupOutdatedCaches, matchPrecache, precacheAndRoute, type PrecacheEntry } from "workbox-precaching";
import { registerRoute } from "workbox-routing";
import { appPage } from "./pages";
import { OTHER_TABS, SKIP_WAITING } from "./messages";

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: PrecacheEntry[] };

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

registerRoute(
  ({ request, url }) =>
    request.mode === "navigate" && url.origin === self.location.origin && appPage(url.pathname) !== null,
  async ({ request, url }) => (await matchPrecache(appPage(url.pathname)!)) ?? fetch(request),
);

self.addEventListener("message", (event) => {
  if ((event.data as { type?: unknown } | null)?.type !== SKIP_WAITING) return;
  event.waitUntil(
    (async () => {
      // Taking over would remove the old version's files from under any other open tab, which may be half way through
      // something: the person is asked to close those first.
      const tabs = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      if (tabs.length > 1) event.source?.postMessage({ type: OTHER_TABS });
      else await self.skipWaiting();
    })(),
  );
});
