/**
 * The one way the class area talks to the server (docs/phase3-plan.md, section 2): the same address as the page, the
 * session cookie the browser keeps, every answer checked by shared/, and one kind of failure.
 */
import { parseErrorBody, type ApiErrorCode } from "../../../shared/api";

/**
 * The server's own codes, and what it couldn't say: no internet, no server at this address (the site as it is before
 * classes are switched on), or an answer that isn't one of ours. `demo` is the demo class's (logic/demo): it keeps
 * nothing of what would change it.
 */
export type Failure = ApiErrorCode | "offline" | "unavailable" | "bad_response" | "demo";

export class ApiFailure extends Error {
  override name = "ApiFailure";
  constructor(readonly code: Failure) {
    super(code);
  }
}

/** What failed, for showing: anything that isn't an API failure is ours to have caused. */
export const failureOf = (caught: unknown): Failure => (caught instanceof ApiFailure ? caught.code : "bad_response");

const signedOutListeners = new Set<() => void>();

/** Called whenever the server says the session is over, wherever in the class area that happens. */
export function onSignedOut(listener: () => void): () => void {
  signedOutListeners.add(listener);
  return () => signedOutListeners.delete(listener);
}

const licenseEndedListeners = new Set<() => void>();

/** Called when a change is refused for want of a live license: what this page thinks it knows about it is out of date. */
export function onLicenseEnded(listener: () => void): () => void {
  licenseEndedListeners.add(listener);
  return () => licenseEndedListeners.delete(listener);
}

export type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

async function send(method: Method, path: string, body?: unknown): Promise<Response> {
  try {
    return await fetch(`/api/${path}`, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      // The server takes changing requests as JSON only (and the browser adds the Origin itself).
      ...(method !== "GET" && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) }),
    });
  } catch (caught) {
    // The demo class's stand-in says why itself (logic/demo).
    throw caught instanceof ApiFailure ? caught : new ApiFailure("offline");
  }
}

async function refusal(response: Response, type: string): Promise<ApiFailure> {
  if (type.includes("application/json")) {
    try {
      return new ApiFailure(parseErrorBody(await response.json()).error.code);
    } catch {
      return new ApiFailure("bad_response");
    }
  }
  // Not our server's answer. A page or "not found" here means there is no server.
  return new ApiFailure(response.status === 404 ? "unavailable" : "bad_response");
}

async function answer(
  method: Method,
  path: string,
  body?: unknown,
  quiet?: boolean,
): Promise<{ response: Response; type: string }> {
  const response = await send(method, path, body);
  const type = response.headers.get("Content-Type") ?? "";
  if (response.ok) return { response, type };
  const failure = await refusal(response, type);
  if (failure.code === "signed_out" && !quiet) for (const listener of signedOutListeners) listener();
  if (failure.code === "license_ended") for (const listener of licenseEndedListeners) listener();
  throw failure;
}

/**
 * `quiet`: a "signed out" answer is the caller's to show; the screen is not swapped for the sign-in page, which would
 * lose what is typed and not yet saved.
 */
export async function call<T>(
  method: Method,
  path: string,
  parse: (value: unknown) => T,
  body?: unknown,
  { quiet }: { quiet?: boolean } = {},
): Promise<T> {
  const { response, type } = await answer(method, path, body, quiet);
  // The site's own page in place of an answer: nothing is behind /api.
  if (!type.includes("application/json"))
    throw new ApiFailure(type.includes("text/html") ? "unavailable" : "bad_response");
  try {
    return parse(await response.json());
  } catch {
    throw new ApiFailure("bad_response");
  }
}

/** For bytes, not JSON (a board's updates). */
export async function fetchBytes(path: string): Promise<Uint8Array> {
  const { response, type } = await answer("GET", path);
  if (!type.includes("application/octet-stream")) throw new ApiFailure("bad_response");
  return new Uint8Array(await response.arrayBuffer());
}

/** For a file, not JSON (the class list). */
export async function fetchText(path: string, expected: string): Promise<string> {
  const { response, type } = await answer("GET", path);
  if (!type.includes(expected)) throw new ApiFailure("bad_response");
  return response.text();
}
