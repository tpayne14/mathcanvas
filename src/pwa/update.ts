/**
 * Offering a new version quietly. The browser downloads it in the background and it waits; this only says so. The
 * page never reloads by itself: the Reload button asks the waiting worker to take over, and only the tab where it
 * was pressed reloads. Left alone, the new version is used the next time MathCanvas is opened.
 */
import { create } from "zustand";
import { OTHER_TABS, SKIP_WAITING } from "./messages";

export const useUpdate = create<{ waiting: ServiceWorker | null; otherTabs: boolean; dismissed: boolean }>(() => ({
  waiting: null,
  otherTabs: false,
  dismissed: false,
}));

let asked = false;

/** A version that is installed and waiting behind the one in use. */
function offer(worker: ServiceWorker): void {
  useUpdate.setState({ waiting: worker, otherTabs: false, dismissed: false });
  worker.addEventListener("statechange", () => {
    // Taken over, or replaced by a newer one: nothing left to offer for this one.
    if (worker.state !== "installed" && useUpdate.getState().waiting === worker) useUpdate.setState({ waiting: null });
  });
}

/**
 * Watches a registration for a new version. A worker installed while none controls the page is the first one: the
 * page is already the newest, so nothing is said.
 */
export function watchForUpdate(registration: ServiceWorkerRegistration, controlled: () => boolean): void {
  if (registration.waiting && controlled()) offer(registration.waiting);
  const follow = () => {
    const worker = registration.installing;
    worker?.addEventListener("statechange", () => {
      if (worker.state === "installed" && controlled()) offer(worker);
    });
  };
  follow();
  registration.addEventListener("updatefound", follow);
}

/** The Reload button. */
export function takeUpdate(): void {
  const { waiting } = useUpdate.getState();
  if (!waiting) return;
  asked = true;
  useUpdate.setState({ otherTabs: false });
  waiting.postMessage({ type: SKIP_WAITING });
}

export const dismissUpdate = () => useUpdate.setState({ dismissed: true });

/** What the service worker's container tells the page. */
export function listenToWorker(container: ServiceWorkerContainer, reload: () => void): void {
  container.addEventListener("controllerchange", () => {
    if (!asked) return;
    asked = false;
    reload();
  });
  container.addEventListener("message", (event: MessageEvent) => {
    if ((event.data as { type?: unknown } | null)?.type !== OTHER_TABS) return;
    asked = false;
    useUpdate.setState({ otherTabs: true });
  });
}
