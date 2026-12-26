/**
 * What crosses the network between the app and the server (docs/phase3-plan.md, section 2). Both sides use these, and
 * everything that arrives is checked here by hand, as src/doc/validate.ts checks a board file.
 */

/** Errors say what kind of thing went wrong and nothing else: no messages, names or ids. The app words them. */
export const API_ERROR_CODES = [
  "bad_request",
  "signed_out",
  "forbidden",
  // Also what a refusal looks like, so an id can't be tested for (plan section 3).
  "not_found",
  "too_large",
  "unsupported_type",
  "rate_limited",
  // Someone else changed it first: load it again.
  "conflict",
  // An individual teacher hasn't confirmed their school's approval.
  "approval_needed",
  // It would leave a student in no class (delete them instead) or a class without a teacher.
  "last_class",
  "last_teacher",
  // An organization always keeps an admin.
  "last_admin",
  // A student hasn't yet confirmed what teachers can see.
  "notice_needed",
  "limit",
  // No room left online for this board or this teacher. Reading, renaming and deleting still work.
  "full",
  // The organization has no live license: its classes can be read, downloaded and deleted, not changed or made.
  "license_ended",
  // The work is handed in or its time is up: a change made after that is not taken.
  "locked",
  "internal",
] as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

export interface ApiErrorBody {
  error: { code: ApiErrorCode };
}

export interface HealthBody {
  status: "ok";
}

/** Sent with every answer under /api, by the Worker and by the Pages Function (public/_headers doesn't reach them). */
export const API_HEADERS: Readonly<Record<string, string>> = {
  "Cache-Control": "no-store",
  "Content-Security-Policy": "default-src 'none'; base-uri 'none'; frame-ancestors 'none'",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Referrer-Policy": "no-referrer",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "X-Robots-Tag": "noindex",
};

export class ApiFormatError extends Error {
  override name = "ApiFormatError";
}

export function record(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    throw new ApiFormatError("should be an object.");
  return value as Record<string, unknown>;
}

export function errorBody(code: ApiErrorCode): ApiErrorBody {
  return { error: { code } };
}

export function parseErrorBody(value: unknown): ApiErrorBody {
  const code = record(record(value).error).code;
  const known = API_ERROR_CODES.find((candidate) => candidate === code);
  if (!known) throw new ApiFormatError("error.code is not a known code.");
  return errorBody(known);
}

export function parseHealthBody(value: unknown): HealthBody {
  if (record(value).status !== "ok") throw new ApiFormatError('status should be "ok".');
  return { status: "ok" };
}

/** A field that must be text, trimmed, not empty and no longer than `max`. */
export function textField(body: Record<string, unknown>, name: string, max: number): string {
  const value = typeof body[name] === "string" ? (body[name] as string).trim() : "";
  if (!value || value.length > max) throw new ApiFormatError(`${name} should be text of up to ${max} characters.`);
  return value;
}
