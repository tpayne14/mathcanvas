/**
 * What every request goes through: the Origin check, the body's size and type, one error shape, the security headers,
 * and a log line that holds no names, codes, cookies or content.
 */
import { API_HEADERS, ApiFormatError, errorBody, type ApiErrorCode } from "../../shared/api";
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
  rate_limited: 429,
  conflict: 409,
  approval_needed: 409,
  last_class: 409,
  last_teacher: 409,
  last_admin: 409,
  notice_needed: 409,
  full: 409,
  limit: 409,
  locked: 409,
  license_ended: 409,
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
  url: URL;
  /**
   * True for a request that changes something (not a GET or a DELETE, and not a route that says it works without a
   * license): about a class or a student, it needs a live license (requireAccess, http.ts).
   */
  needsLicense: boolean;
  /** The `:name` parts of the route's path. */
  params: Record<string, string>;
  /** The parsed JSON of a changing request, not yet checked: the handler checks it. */
  body: unknown;
  /** The session of the request's cookie, or a 401. */
  requireSession(): Promise<Session>;
  /** Puts a security event on this request's log line. `error`: the kind of what caused it, never its message. */
  note(event: SecurityEvent, error?: unknown): void;
}

/**
 * What the status of a request doesn't say by itself (docs/asvs-check.md, chapter 16): how a sign-in ended, and that
 * the access rules refused (which is answered as "no such thing"). Fixed words only.
 */
export type SecurityEvent =
  "sign_in_ok" | "sign_in_denied" | "sign_in_failed" | "sign_in_not_invited" | "sign_in_unverified" | "access_refused";

export interface Route {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** The whole path. A `:name` segment matches one id and is given to the handler in `params`. */
  path: string;
  maxBodyBytes?: number;
  /** The body is bytes (application/octet-stream), given to the handler as a Uint8Array, not JSON. */
  binary?: boolean;
  /** Still works on a class whose license has ended, though it isn't a GET or a DELETE (server/README.md). */
  worksUnlicensed?: true;
  handler(context: RouteContext): Response | Promise<Response>;
}

export interface LogLine {
  method: string;
  /** The route's own path, never the request's (which could hold a code). */
  route: string;
  status: number;
  ms: number;
  event?: SecurityEvent;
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

/** The route's parameters if the path is one of its paths, else null. */
function match(pattern: string, pathname: string): Record<string, string> | null {
  const wanted = pattern.split("/");
  const given = pathname.split("/");
  if (wanted.length !== given.length) return null;
  const params: Record<string, string> = {};
  for (const [i, part] of wanted.entries()) {
    if (part.startsWith(":") && /^[A-Za-z0-9_-]{1,64}$/.test(given[i]!)) params[part.slice(1)] = given[i]!;
    else if (part !== given[i]) return null;
  }
  return params;
}

const kindOf = (caught: unknown) => (caught instanceof Error ? caught.constructor.name : typeof caught);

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
    const url = new URL(request.url);
    const { pathname, origin } = url;
    // HEAD is answered as GET, without the body.
    const method = request.method === "HEAD" ? "GET" : request.method;
    let params: Record<string, string> = {};
    const route = routes.find((r) => {
      const found = r.method === method ? match(r.path, pathname) : null;
      if (found) params = found;
      return found !== null;
    });
    let response: Response;
    let error: string | undefined;
    let event: SecurityEvent | undefined;
    const requireSession = async (): Promise<Session> => {
      const token = sessionToken(request);
      const session = token && (await findSession(env.DB, token, started));
      if (!session) throw new ApiError("signed_out");
      // A request that says whose it is (the app's queue of changes, src/class/logic/sync) is refused under
      // anyone else's sign-in: on a shared browser, the cookie can become another person's between two sends.
      const as = url.searchParams.get("as");
      const { actor } = session;
      if (as !== null && as !== (actor.kind === "user" ? actor.userId : actor.studentId))
        throw new ApiError("signed_out");
      return session;
    };
    try {
      const changing = method !== "GET";
      // Browsers send Origin on every changing request, so one that is missing or another site's is refused.
      if (changing && request.headers.get("Origin") !== origin) throw new ApiError("forbidden");
      if (!route) throw new ApiError("not_found");
      let body: unknown;
      if (changing) {
        const type = (request.headers.get("Content-Type") ?? "").split(";")[0]!.trim().toLowerCase();
        if (type !== (route.binary ? "application/octet-stream" : "application/json")) {
          throw new ApiError("unsupported_type");
        }
        // A larger body than usual is read only for someone signed in.
        if ((route.maxBodyBytes ?? 0) > MAX_BODY_BYTES) await requireSession();
        const bytes = await readBody(request, route.maxBodyBytes ?? MAX_BODY_BYTES);
        body = route.binary ? bytes : parseJson(bytes);
      }
      response = await route.handler({
        request,
        env,
        now: started,
        needsLicense: changing && method !== "DELETE" && !route.worksUnlicensed,
        url,
        params,
        body,
        requireSession,
        note(what, cause) {
          event = what;
          if (cause !== undefined) error = kindOf(cause);
        },
      });
    } catch (caught) {
      if (caught instanceof ApiError) response = errorResponse(caught.code);
      // The hand-written checks of shared/.
      else if (caught instanceof ApiFormatError) response = errorResponse("bad_request");
      else {
        error = kindOf(caught);
        response = errorResponse("internal");
      }
    }
    log({
      method: METHODS.includes(request.method) ? request.method : "other",
      route: route?.path ?? "unmatched",
      status: response.status,
      ms: Date.now() - started,
      ...(event && { event }),
      ...(error && { error }),
    });
    return request.method === "HEAD" ? new Response(null, response) : response;
  };
}
