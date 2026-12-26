import type { BoardRoom } from "./boardRoom";
import type { ClassRoom } from "./classRoom";

/** What the Worker is bound to (server/wrangler.jsonc). */
export interface Env {
  DB: D1Database;
  /** One room per board (boardRoom.ts). */
  ROOMS: DurableObjectNamespace<BoardRoom>;
  /** One room per class, for its live screens (classRoom.ts). */
  CLASS_ROOMS: DurableObjectNamespace<ClassRoom>;
  /** Boards' pictures, private. */
  PICTURES: R2Bucket;
  /** Cloudflare's rate limiter, for sign-in starts and callbacks, per address. */
  SIGN_IN_LIMIT: RateLimit;
  /** Students joining: per address, generous because a school shares one. */
  JOIN_LIMIT: RateLimit;
  /** Asking to join by class code: per class. */
  CLASS_JOIN_LIMIT: RateLimit;
  /** Google's OAuth client. Without both, Google isn't offered. The secret is a Worker secret, never in the repo. */
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  /** The app's owner: email addresses, comma separated, who may invite anyone (during the pilot, only they can). */
  OWNER_EMAILS?: string;
  /** "on" on the preview alone (wrangler.jsonc): a site for made-up students, with its own approval statement. */
  TEST_SITE?: string;
}

export const isTestSite = (env: Env) => env.TEST_SITE === "on";

export function ownerEmails(env: Env): string[] {
  return (env.OWNER_EMAILS ?? "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}
