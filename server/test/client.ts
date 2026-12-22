/** A browser stand-in for the tests: keeps cookies, follows the sign-in flow, sends the Origin as a browser does. */
import type { Miniflare } from "miniflare";
import { CLIENT_ID, CLIENT_SECRET, ISSUER, type FakeProvider, type Person, type Tweaks } from "./provider";

export const SITE = "https://app.test";

export const GOOGLE_BINDINGS = { GOOGLE_CLIENT_ID: CLIENT_ID, GOOGLE_CLIENT_SECRET: CLIENT_SECRET };

export interface Reply {
  status: number;
  headers: Headers;
  text: string;
  json: unknown;
}

export class Browser {
  cookies = new Map<string, string>();

  constructor(
    private readonly mf: Miniflare,
    public address = "203.0.113.1",
  ) {}

  async send(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Reply> {
    const cookie = [...this.cookies].map(([name, value]) => `${name}=${value}`).join("; ");
    const response = await this.mf.dispatchFetch(path.startsWith("http") ? path : `${SITE}${path}`, {
      method,
      redirect: "manual",
      headers: {
        "CF-Connecting-IP": this.address,
        ...(cookie && { Cookie: cookie }),
        ...(method !== "GET" && { Origin: SITE, "Content-Type": "application/json" }),
        ...headers,
      },
      ...(method !== "GET" && { body: JSON.stringify(body ?? {}) }),
    });
    for (const line of response.headers.getSetCookie()) {
      const [pair] = line.split(";");
      const at = pair!.indexOf("=");
      if (/Max-Age=0\b/.test(line)) this.cookies.delete(pair!.slice(0, at));
      else this.cookies.set(pair!.slice(0, at), pair!.slice(at + 1));
    }
    const text = await response.text();
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      json = undefined;
    }
    return { status: response.status, headers: response.headers as unknown as Headers, text, json };
  }

  get = (path: string, headers?: Record<string, string>) => this.send("GET", path, undefined, headers);
  post = (path: string, body?: unknown) => this.send("POST", path, body);

  /** Starts signing in: the address the browser is sent to at the provider. */
  async start(query = ""): Promise<string> {
    const reply = await this.get(`/api/auth/start?provider=google${query}`);
    const to = reply.headers.get("Location");
    if (reply.status !== 303 || !to?.startsWith(ISSUER)) throw new Error(`no redirect: ${reply.status} ${reply.text}`);
    return to;
  }

  /** The provider sends the browser back. */
  callbackPath(authorizeUrl: string, params: Record<string, string>): string {
    const asked = new URL(authorizeUrl).searchParams;
    const back = new URL(asked.get("redirect_uri")!);
    back.search = new URLSearchParams({ state: asked.get("state")!, iss: ISSUER, ...params }).toString();
    return back.href;
  }

  /** The whole flow, as a person who agrees. Returns where the browser ends up. */
  async signIn(provider: FakeProvider, person: Person, tweaks: Tweaks = {}, query = ""): Promise<string> {
    const at = await this.start(query);
    const code = provider.consent(at, person, tweaks);
    const reply = await this.get(this.callbackPath(at, { code }));
    return reply.headers.get("Location") ?? `status ${reply.status}`;
  }

  get signedIn() {
    return this.cookies.has("__Host-mathcanvas-session");
  }
}
