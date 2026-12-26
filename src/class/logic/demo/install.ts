/**
 * Puts the demo's server (server.ts) between the page and the network: every request and socket to this site's /api is
 * answered in the page, so the demo reaches no server whatever a screen asks. It lasts as long as the page does, and
 * keeps nothing on the device.
 */
import { PONG } from "../../../../shared/live";
import { useSession } from "../session";
import { DEMO_ME } from "./data";
import { DEMO_CLASS } from "./names";
import { createDemoServer, type DemoServer } from "./server";

/** "work/:id/updates" for this site's /api; null for anything else. */
function apiPath(address: string): { path: string; query: URLSearchParams } | null {
  const url = new URL(address, window.location.href);
  return url.host === window.location.host && url.pathname.startsWith("/api/")
    ? { path: url.pathname.slice("/api/".length), query: url.searchParams }
    : null;
}

export function demoFetch(server: DemoServer, real: typeof fetch): typeof fetch {
  return async (input, init) => {
    const address = input instanceof Request ? input.url : String(input);
    const found = apiPath(address);
    if (!found) return real(input, init);
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : init?.body;
    return server.respond(method, found.path, found.query, body);
  };
}

/** The class's room, as the screens reach it: it answers at once, and says again whenever the demo changes it. */
export function demoSocket(server: DemoServer) {
  return class {
    onopen: ((event: Event) => void) | null = null;
    onmessage: ((event: MessageEvent) => void) | null = null;
    onclose: ((event: CloseEvent) => void) | null = null;
    private readonly room: boolean;
    private stop: (() => void) | null = null;

    constructor(address: string) {
      this.room = /^classes\/[^/]+\/live$/.test(apiPath(address)?.path ?? "");
      setTimeout(() => this.onopen?.(new Event("open")), 0);
    }

    private say(data: string) {
      this.onmessage?.(new MessageEvent("message", { data }));
    }

    send(data: string) {
      const message = JSON.parse(data) as { type: string };
      if (message.type === "ping") return this.say(PONG);
      if (!this.room || this.stop) return;
      this.stop = server.listen((state) => this.say(JSON.stringify(state)));
      setTimeout(() => this.say(JSON.stringify(server.state())), 0);
    }

    close() {
      this.stop?.();
      this.stop = null;
    }
  };
}

/** Once, before anything of the demo is shown. */
export function startDemo(): void {
  const server = createDemoServer();
  window.fetch = demoFetch(server, window.fetch.bind(window));
  const RealSocket = window.WebSocket;
  const Fake = demoSocket(server);
  window.WebSocket = function (address: string | URL, protocols?: string | string[]) {
    return apiPath(String(address)) ? new Fake(String(address)) : new RealSocket(address, protocols);
  } as unknown as typeof WebSocket;
  useSession.setState({ session: { status: "signed-in", me: DEMO_ME }, testSite: false });
  if (/^\/class\/demo\/?$/.test(window.location.pathname))
    window.history.replaceState(null, "", `/class/demo/${DEMO_CLASS}/work`);
}
