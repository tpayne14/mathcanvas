/**
 * What every request goes through: the Origin check, the body's size and type, one error shape, the security headers,
 * and a log line that holds no names, codes, cookies or content.
 */
import { API_HEADERS, errorBody, type ApiErrorCode } from "../../shared/api";
import type { Env } from "./env";
import { findSession, sessionToken, type Session } from "./sessions";

export const MAX_BODY_BYTES = 64 * 1024;

const STATUS: Record<ApiErrorCode, number> = {
  bad_request: 400,
  signed_out: 401,
  forbidden: 403,
  not_found: 404,
  too_large: 413,
  unsupported_type: 415,
  internal: 500,
};

/** Thrown by a handler to answer with that error. */
export class ApiError extends Error {
  override name = "ApiError";
  constructor(readonly code: ApiErrorCode) {
    super(code);
  }
}

export interface RouteContext {
  request: Request;
  env: Env;
  now: number;
  /** The parsed JSON of a changing request, not yet checked: the handler checks it. */
  body: unknown;
  /** The session of the request's cookie, or a 401. */
  requireSession(): Promise<Session>;
}

export interface Route {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** The whole path, matched exactly. */
  path: string;
  maxBodyBytes?: number;
  handler(context: RouteContext): Response | Promise<Response>;
}

export interface LogLine {
  method: string;
  /** The route's own path, never the request's (which could hold a code). */
  route: string;
  status: number;
  ms: number;
  /** The kind of an unexpected error. Its message is not logged: it can quote what was stored. */
  error?: string;
}

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, ...API_HEADERS, "Content-Type": "application/json" },
  });
}

export function errorResponse(code: ApiErrorCode): Response {
  return json(errorBody(code), STATUS[code]);
}

const METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"];

/** The body, read no further than the cap whatever Content-Length says. */
async function readBody(request: Request, cap: number): Promise<Uint8Array> {
  if (Number(request.headers.get("Content-Length") ?? 0) > cap) throw new ApiError("too_large");
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > cap) {
      await reader.cancel();
      throw new ApiError("too_large");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.byteLength;
  }
  return bytes;
}

function parseJson(bytes: Uint8Array): unknown {
  if (bytes.byteLength === 0) return undefined;
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new ApiError("bad_request");
  }
}

export function createApp(routes: readonly Route[], log: (line: LogLine) => void = (line) => console.log(line)) {
  return async (request: Request, env: Env): Promise<Response> => {
    const started = Date.now();
    const { pathname, origin } = new URL(request.url);
    // HEAD is answered as GET, without the body.
    const method = request.method === "HEAD" ? "GET" : request.method;
    const route = routes.find((r) => r.method === method && r.path === pathname);
    let response: Response;
    let error: string | undefined;
    try {
      const changing = method !== "GET";
      // Browsers send Origin on every changing request, so one that is missing or another site's is refused.
      if (changing && request.headers.get("Origin") !== origin) throw new ApiError("forbidden");
      if (!route) throw new ApiError("not_found");
      let body: unknown;
      if (changing) {
        const type = (request.headers.get("Content-Type") ?? "").split(";")[0]!.trim().toLowerCase();
        if (type !== "application/json") throw new ApiError("unsupported_type");
        body = parseJson(await readBody(request, route.maxBodyBytes ?? MAX_BODY_BYTES));
      }
      response = await route.handler({
        request,
        env,
        now: started,
        body,
        async requireSession() {
          const token = sessionToken(request);
          const session = token && (await findSession(env.DB, token, started));
          if (!session) throw new ApiError("signed_out");
          return session;
        },
      });
    } catch (caught) {
      if (caught instanceof ApiError) response = errorResponse(caught.code);
      else {
        error = caught instanceof Error ? caught.constructor.name : typeof caught;
        response = errorResponse("internal");
      }
    }
    log({
      method: METHODS.includes(request.method) ? request.method : "other",
      route: route?.path ?? "unmatched",
      status: response.status,
      ms: Date.now() - started,
      ...(error && { error }),
    });
    return request.method === "HEAD" ? new Response(null, response) : response;
  };
}
