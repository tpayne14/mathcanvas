/**
 * A teacher's board opened from My boards: the same board as the free app's, with its own workspace, kept by the queue
 * (../sync) instead of the device's one board. It tells the queue when the page is hidden, shown or back online, and
 * fetches changes made elsewhere when its live socket says there are some, and also every so often while it is in view.
 */
import { createWorkspace, type Workspace } from "../../../doc/workspace";
import { useSaveStatus } from "../../../persistence/autosave";
import { onNews, watchLive, type Watch } from "../sync/live";
import { createSync, type Status, type Sync } from "../sync/sync";
import type { Transport } from "../sync/transport";
import { boardAddress, boardTransport, browserParts, namesFor } from "./device";

/** How often an open board is checked for changes made elsewhere, while it is in view (ms). */
export const LOOK_EVERY = 30_000;

export interface OpenBoard {
  workspace: Workspace;
  sync: Sync;
  /** True once the board can be shown: from this device, or fetched. False: it isn't here and couldn't be fetched. */
  arrive(): Promise<boolean>;
  close(): Promise<void>;
}

/** What the rest of the app says about saving (the error screen), from what the queue knows. */
const forApp = (status: Status) =>
  status.device === "failed" ? "unavailable" : status.device === "saving" ? "saving" : "saved";

export function openBoard(
  userId: string,
  boardId: string,
  workspace: Workspace = createWorkspace(),
  transport?: Transport,
  // No socket for a transport of the caller's own, unless one is asked for.
  watch: Watch | null = transport ? null : watchLive,
): OpenBoard {
  const sync = createSync({
    ...browserParts(),
    board: boardId,
    names: namesFor(userId),
    doc: workspace.store.getState().ydoc,
    transport: transport ?? boardTransport(userId, boardId),
  });
  const stopNews = watch && onNews(watch, boardAddress(userId, boardId), () => sync.pull().then(() => sync.send()));
  const say = () => useSaveStatus.setState({ status: forApp(sync.status()) });
  sync.subscribe(say);
  say();

  const inView = () => document.visibilityState === "visible";
  const onVisibility = () => {
    if (inView()) sync.wake();
    else {
      sync.backup();
      void sync.send();
    }
  };
  const onOnline = () => sync.wake();
  const onLeave = () => sync.backup();
  /** Asks first only when leaving could lose something: what this device couldn't write. */
  const onUnload = (event: BeforeUnloadEvent) => {
    sync.backup();
    if (sync.status().device === "failed") event.preventDefault();
  };
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("online", onOnline);
  window.addEventListener("pagehide", onLeave);
  window.addEventListener("beforeunload", onUnload);
  const look = setInterval(() => {
    if (inView()) void sync.pull().then(() => sync.send());
  }, LOOK_EVERY);

  return {
    workspace,
    sync,
    async arrive() {
      const here = await sync.ready;
      const fetched = sync.pull().then(() => sync.send());
      if (here) return true;
      await fetched;
      const { server } = sync.status();
      return server === "synced" || server === "waiting";
    },
    async close() {
      clearInterval(look);
      stopNews?.();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("pagehide", onLeave);
      window.removeEventListener("beforeunload", onUnload);
      await sync.close();
    },
  };
}
