/** A browser stand-in for the tests: keeps cookies, follows the sign-in flow, sends the Origin as a browser does. */
import { createHash, randomBytes } from "node:crypto";
import type { Miniflare } from "miniflare";
import { CLIENT_ID, CLIENT_SECRET, ISSUER, type FakeProvider, type Person, type Tweaks } from "./provider";

export const SITE = "https://app.test";

export const GOOGLE_BINDINGS = { GOOGLE_CLIENT_ID: CLIENT_ID, GOOGLE_CLIENT_SECRET: CLIENT_SECRET };

export interface Reply {
  status: number;
  headers: Headers;
  text: string;
  json: unknown;
  raw: Uint8Array;
}

export class Browser {
  cookies = new Map<string, string>();

  constructor(
    private readonly mf: Miniflare,
    public address = "203.0.113.1",
  ) {}

  /** A `body` that is a Uint8Array is sent as bytes; anything else as JSON. */
  async send(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Reply> {
    const bytes = body instanceof Uint8Array ? body : null;
    const cookie = [...this.cookies].map(([name, value]) => `${name}=${value}`).join("; ");
    const response = await this.mf.dispatchFetch(path.startsWith("http") ? path : `${SITE}${path}`, {
      method,
      redirect: "manual",
      headers: {
        "CF-Connecting-IP": this.address,
        ...(cookie && { Cookie: cookie }),
        ...(method !== "GET" && {
          Origin: SITE,
          "Content-Type": bytes ? "application/octet-stream" : "application/json",
        }),
        ...headers,
      },
      ...(method !== "GET" && { body: bytes ?? JSON.stringify(body ?? {}) }),
    });
    for (const line of response.headers.getSetCookie()) {
      const [pair] = line.split(";");
      const at = pair!.indexOf("=");
      if (/Max-Age=0\b/.test(line)) this.cookies.delete(pair!.slice(0, at));
      else this.cookies.set(pair!.slice(0, at), pair!.slice(at + 1));
    }
    const raw = new Uint8Array(await response.arrayBuffer());
    const text = new TextDecoder().decode(raw);
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      json = undefined;
    }
    return { status: response.status, headers: response.headers as unknown as Headers, text, json, raw };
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

/** Signs a browser in as someone already in the database, by writing the session the server would have made. */
export async function sessionFor(
  mf: Miniflare,
  db: D1Database,
  who: { userId: string } | { studentId: string },
): Promise<Browser> {
  const token = randomBytes(32).toString("base64url");
  const user = "userId" in who ? who.userId : null;
  await db
    .prepare(
      `INSERT INTO sessions (token_hash, kind, user_id, student_id, shared_device, created_at, expires_at)
       VALUES (?1, ?2, ?3, ?4, 0, ?6, ?5)`,
    )
    .bind(
      createHash("sha256").update(token).digest("hex"),
      user ? "staff" : "student",
      user,
      "studentId" in who ? who.studentId : null,
      Date.now() + 86_400_000,
      Date.now(),
    )
    .run();
  const browser = new Browser(mf);
  browser.cookies.set("__Host-mathcanvas-session", token);
  return browser;
}

/**
 * Repeats a request until it is rate limited. The limiter counts in fixed minutes, so a run that crosses into the next
 * one gets up to twice the limit through, never more.
 */
export async function untilLimited(
  limit: number,
  send: () => Promise<Reply>,
): Promise<{ passed: number; last: Reply }> {
  let passed = 0;
  let last = await send();
  while (last.status !== 429 && passed <= 2 * limit) {
    passed++;
    last = await send();
  }
  return { passed, last };
}
