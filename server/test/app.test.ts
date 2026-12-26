// What every request goes through (server/src/app.ts).
import { describe, expect, it } from "vitest";
import { onRequest } from "../../functions/api/[[path]]";
import { API_HEADERS, parseErrorBody, parseHealthBody } from "../../shared/api";
import { limitKey } from "../src/address";
import { ApiError, createApp, json, MAX_BODY_BYTES, type LogLine, type Route } from "../src/app";
import type { Env } from "../src/env";
import { routes } from "../src/routes";

const SITE = "https://mathcanvas.test";
const env = {} as Env;

const echo: Route[] = [
  { method: "POST", path: "/api/echo", handler: ({ body }) => json({ body }) },
  {
    method: "POST",
    path: "/api/boom",
    handler: () => {
      throw new TypeError("Maximiliano's code is ABC123");
    },
  },
  {
    method: "POST",
    path: "/api/refused",
    handler: () => {
      throw new ApiError("not_found");
    },
  },
  {
    method: "GET",
    path: "/api/me",
    handler: async ({ requireSession }) => json(await requireSession()),
  },
];

echo.push(
  {
    method: "POST",
    path: "/api/big",
    binary: true,
    maxBodyBytes: MAX_BODY_BYTES * 2,
    handler: () => json({ status: "ok" }),
  },
  {
    method: "POST",
    path: "/api/noted",
    handler: ({ note }) => {
      note("sign_in_failed", new TypeError("a code and a name"));
      return json({ status: "ok" });
    },
  },
);

const lines: LogLine[] = [];
const app = createApp([...routes, ...echo], (line) => lines.push(line));

function send(path: string, init: RequestInit & { headers?: Record<string, string> } = {}) {
  return app(new Request(`${SITE}${path}`, init), env);
}

const post = (path: string, body: string, headers: Record<string, string> = {}) =>
  send(path, {
    method: "POST",
    body,
    headers: { Origin: SITE, "Content-Type": "application/json", ...headers },
  });

async function code(response: Response) {
  return [response.status, parseErrorBody(await response.json()).error.code];
}

describe("the API", () => {
  it("says it is well, with the security headers and no caching", async () => {
    const response = await send("/api/health");
    expect(response.status).toBe(200);
    expect(parseHealthBody(await response.json())).toEqual({ status: "ok" });
    for (const [name, value] of Object.entries(API_HEADERS)) expect(response.headers.get(name), name).toBe(value);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("Access-Control-Allow-Origin")).toBeNull();
    const head = await send("/api/health", { method: "HEAD" });
    expect([head.status, await head.text()]).toEqual([200, ""]);
  });

  it("refuses a changing request without this site's Origin, before looking at anything else", async () => {
    for (const method of ["POST", "PUT", "PATCH", "DELETE", "OPTIONS"]) {
      for (const origin of [undefined, "https://evil.test", "null", `${SITE}.evil.test`]) {
        const headers: Record<string, string> = { "Content-Type": "application/json" };
        if (origin) headers.Origin = origin;
        expect(await code(await send("/api/echo", { method, headers })), `${method} ${origin}`).toEqual([
          403,
          "forbidden",
        ]);
      }
    }
  });

  it("takes only JSON, and no more than the cap", async () => {
    expect(await (await post("/api/echo", '{"a":1}')).json()).toEqual({ body: { a: 1 } });
    expect((await post("/api/echo", "{}", { "Content-Type": "application/json; charset=utf-8" })).status).toBe(200);
    expect(await code(await post("/api/echo", "a=1", { "Content-Type": "application/x-www-form-urlencoded" }))).toEqual(
      [415, "unsupported_type"],
    );
    expect(await code(await post("/api/echo", "{}", { "Content-Type": "text/plain" }))).toEqual([
      415,
      "unsupported_type",
    ]);
    expect(await code(await post("/api/echo", "{nope"))).toEqual([400, "bad_request"]);
    const big = JSON.stringify("x".repeat(MAX_BODY_BYTES));
    expect(await code(await post("/api/echo", big))).toEqual([413, "too_large"]);
    // A body with no stated length is cut off at the cap all the same.
    let sent = 0;
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent += 1024;
        controller.enqueue(new Uint8Array(1024).fill(32));
      },
    });
    const response = await send("/api/echo", {
      method: "POST",
      body: endless,
      duplex: "half",
      headers: { Origin: SITE, "Content-Type": "application/json" },
    } as RequestInit & { duplex: "half"; headers: Record<string, string> });
    expect(await code(response)).toEqual([413, "too_large"]);
    expect(sent).toBeLessThan(MAX_BODY_BYTES * 2);
  });

  it("answers unknown paths, other methods and refusals the same way", async () => {
    const answers = [
      await send("/api/nothing"),
      await send("/api/echo"),
      await send("/api/health/"),
      await post("/api/health", "{}"),
      await post("/api/refused", "{}"),
    ];
    const seen = await Promise.all(
      answers.map(async (r) => JSON.stringify([r.status, [...r.headers], await r.text()])),
    );
    expect(new Set(seen).size).toBe(1);
    expect(seen[0]).toContain("not_found");
  });

  it("asks a request without a session to sign in", async () => {
    expect(await code(await send("/api/me"))).toEqual([401, "signed_out"]);
  });

  it("gives nothing away in errors or logs", async () => {
    lines.length = 0;
    const response = await post("/api/boom?code=ABC123", '{"name":"Maximiliano"}', {
      Cookie: `__Host-mathcanvas-session=${"s".repeat(43)}`,
    });
    const text = await response.text();
    expect([response.status, text]).toEqual([500, '{"error":{"code":"internal"}}']);
    await send("/api/ABC123-Maximiliano", { method: "GET" });
    expect(lines.map(({ ms: _, ...line }) => line)).toEqual([
      { method: "POST", route: "/api/boom", status: 500, error: "TypeError" },
      { method: "GET", route: "unmatched", status: 404 },
    ]);
    expect(JSON.stringify(lines)).not.toMatch(/ABC123|Maximiliano|sssss/);
  });
});

describe("the Pages Function", () => {
  const request = new Request(`${SITE}/api/health`);

  it("answers 404 JSON when there is no server", async () => {
    const response = await onRequest({ request, env: {} });
    expect(await code(response)).toEqual([404, "not_found"]);
    expect(response.headers.get("Content-Type")).toBe("application/json");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("passes the request to the Worker when there is one", async () => {
    const response = await onRequest({ request, env: { API: { fetch: async (r) => app(r, env) } } });
    expect(parseHealthBody(await response.json())).toEqual({ status: "ok" });
  });
});

describe("security (docs/asvs-check.md)", () => {
  it("reads a larger body than usual only for someone signed in", async () => {
    const big = (bytes: number) =>
      send("/api/big", {
        method: "POST",
        body: new Uint8Array(bytes),
        headers: { Origin: SITE, "Content-Type": "application/octet-stream" },
      });
    expect(await code(await big(1))).toEqual([401, "signed_out"]);
    expect(await code(await big(MAX_BODY_BYTES * 3))).toEqual([401, "signed_out"]);
  });

  it("logs a security event, and of its cause only the kind", async () => {
    lines.length = 0;
    await post("/api/noted", "{}");
    expect(lines).toEqual([expect.objectContaining({ event: "sign_in_failed", error: "TypeError" })]);
    expect(JSON.stringify(lines)).not.toContain("a code and a name");
  });

  it("counts an IPv6 address by its first 64 bits, and an IPv4 one whole", () => {
    const key = (address?: string) =>
      limitKey(new Request(SITE, address === undefined ? {} : { headers: { "CF-Connecting-IP": address } }));
    expect(key("203.0.113.7")).toBe("203.0.113.7");
    expect(key("::ffff:203.0.113.7")).toBe("203.0.113.7");
    expect(key("2001:db8:1:2:aaaa:bbbb:cccc:dddd")).toBe("2001:db8:1:2");
    expect(key("2001:0DB8:0001:0002::1")).toBe("2001:db8:1:2");
    expect(key("2001:db8::1")).toBe("2001:db8:0:0");
    expect(key("::1")).toBe("0:0:0:0");
    expect(key("2001:db8:1:3::1")).not.toBe(key("2001:db8:1:2::1"));
    expect(key()).toBe("unknown");
  });
});
