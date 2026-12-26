/**
 * Signing in and out. The flow is top-level navigation: the app sends the browser to /api/auth/start (a link, never a
 * form or a fetch, so `form-action 'none'` and `connect-src 'self'` stay), the provider sends it back to the callback,
 * and the callback sends it to a page of this site.
 */
import { RETURN_PATHS, type MeBody, type ProvidersBody, type SignInRefusal } from "../../../shared/auth";
import { API_HEADERS } from "../../../shared/api";
import { limitKey } from "../address";
import { ApiError, errorResponse, json, type Route, type RouteContext } from "../app";
import { accountFor } from "../auth/accounts";
import { finishFlow, SignInDenied, startFlow } from "../auth/oidc";
import { offeredProvider, PROVIDERS } from "../auth/providers";
import { isTestSite, ownerEmails } from "../env";
import { requireUser } from "../http";
import { dropWaiting } from "./join";
import { newToken } from "../ids";
import { licenseStates } from "../licenses";
import { disconnectEverywhere, endSession, endSessionByHash } from "../liveRooms";
import { CLEARED_SESSION_COOKIE, createSession, hashToken, revokeAllSessions, sessionToken } from "../sessions";
import { comingDeletions } from "../yearEnd";

export const SIGN_IN_COOKIE = "__Host-mathcanvas-signin";
const SIGN_IN_LASTS = 10 * 60 * 1000;

/** Lax, unlike the session: it has to come back with the navigation from the provider. */
const signInCookie = (value: string, maxAge: number) =>
  `${SIGN_IN_COOKIE}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;

function redirect(to: string, cookies: string[]): Response {
  const headers = new Headers({ ...API_HEADERS, Location: to });
  for (const cookie of cookies) headers.append("Set-Cookie", cookie);
  return new Response(null, { status: 303, headers });
}

/** The address is used by Cloudflare's limiter for a minute, and is neither stored nor logged by us. */
async function limit({ env, request }: RouteContext, what: string): Promise<void> {
  const { success } = await env.SIGN_IN_LIMIT.limit({ key: `${what}:${limitKey(request)}` });
  if (!success) throw new ApiError("rate_limited");
}

const redirectUri = (url: URL, provider: string) => `${url.origin}/api/auth/callback/${provider}`;

function signInToken(request: Request): string | null {
  const found = (request.headers.get("Cookie") ?? "")
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part.startsWith(`${SIGN_IN_COOKIE}=`))
    .map((part) => part.slice(SIGN_IN_COOKIE.length + 1));
  return found.length === 1 && /^[A-Za-z0-9_-]{43}$/.test(found[0]!) ? found[0]! : null;
}

const REFUSALS = {
  "not-invited": "sign_in_not_invited",
  "unverified-email": "sign_in_unverified",
  failed: "sign_in_failed",
} as const;

interface SignInRow {
  provider: string;
  state: string;
  nonce: string;
  code_verifier: string;
  return_path: string;
  shared_device: number;
  old_session_hash: string | null;
  expires_at: number;
}

export const authRoutes: readonly Route[] = [
  {
    method: "GET",
    path: "/api/auth/providers",
    handler: ({ env }) =>
      json({
        providers: PROVIDERS.filter((p) => p.credentials(env)).map(({ id, name }) => ({ id, name })),
        ...(isTestSite(env) && { testSite: true as const }),
      } satisfies ProvidersBody),
  },
  {
    method: "GET",
    path: "/api/auth/start",
    async handler(context) {
      await limit(context, "start");
      const { env, url, request, now } = context;
      const provider = offeredProvider(env, url.searchParams.get("provider"));
      if (!provider) return errorResponse("not_found");
      const returnPath = RETURN_PATHS.find((path) => path === url.searchParams.get("return")) ?? "/";
      const { clientId } = provider.credentials(env)!;
      const flow = await startFlow(provider, clientId, redirectUri(url, provider.id), now);
      const token = newToken();
      const old = sessionToken(request);
      await env.DB.batch([
        env.DB.prepare("DELETE FROM sign_ins WHERE expires_at <= ?1").bind(now),
        env.DB.prepare("INSERT INTO sign_ins VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)").bind(
          await hashToken(token),
          provider.id,
          flow.state,
          flow.nonce,
          flow.codeVerifier,
          returnPath,
          url.searchParams.get("shared") === "1" ? 1 : 0,
          old && (await hashToken(old)),
          now + SIGN_IN_LASTS,
        ),
      ]);
      return redirect(flow.url, [signInCookie(token, SIGN_IN_LASTS / 1000)]);
    },
  },
  {
    method: "GET",
    path: "/api/auth/callback/:provider",
    async handler(context) {
      await limit(context, "callback");
      const { env, url, request, now, params } = context;
      const provider = offeredProvider(env, params.provider ?? null);
      if (!provider) return errorResponse("not_found");
      const cleared = signInCookie("", 0);
      const token = signInToken(request);
      // Deleted as it is read, so a callback played again finds nothing.
      const row =
        token &&
        (await env.DB.prepare(
          `DELETE FROM sign_ins WHERE token_hash = ?1 RETURNING provider, state, nonce, code_verifier, return_path,
             shared_device, old_session_hash, expires_at`,
        )
          .bind(await hashToken(token))
          .first<SignInRow>());
      const back = (refusal: SignInRefusal) => redirect(`${row ? row.return_path : "/"}?sign-in=${refusal}`, [cleared]);
      if (!row || row.expires_at <= now || row.provider !== provider.id) {
        context.note("sign_in_failed");
        return back("failed");
      }

      let claims: Record<string, unknown>;
      try {
        claims = await finishFlow(
          provider,
          provider.credentials(env)!,
          redirectUri(url, provider.id),
          url,
          { state: row.state, nonce: row.nonce, codeVerifier: row.code_verifier },
          now,
        );
      } catch (error) {
        // Nothing from the provider's answer is logged or passed on: only the kind of failure.
        const denied = error instanceof SignInDenied;
        context.note(denied ? "sign_in_denied" : "sign_in_failed", denied ? undefined : error);
        return back(denied ? "denied" : "failed");
      }
      const account = await accountFor(env.DB, provider, claims, now);
      if ("refused" in account) {
        context.note(REFUSALS[account.refused]);
        return back(account.refused);
      }

      if (row.old_session_hash) {
        await endSessionByHash(env, row.old_session_hash);
      }
      // Always a new token: one that was in the browser before is never taken up.
      const session = await createSession(
        env.DB,
        { actor: { kind: "user", userId: account.userId }, sharedDevice: row.shared_device === 1 },
        now,
      );
      context.note("sign_in_ok");
      return redirect(row.return_path, [cleared, session.cookie]);
    },
  },
  {
    method: "GET",
    path: "/api/auth/me",
    async handler(context) {
      const userId = await requireUser(context);
      const { env } = context;
      const user = await env.DB.prepare("SELECT id, name, email FROM users WHERE id = ?1")
        .bind(userId)
        .first<{ id: string; name: string; email: string }>();
      if (!user) throw new ApiError("signed_out");
      const { results } = await env.DB.prepare(
        `SELECT o.id, o.name, o.kind, m.is_admin FROM organization_members m
         JOIN organizations o ON o.id = m.organization_id
         WHERE m.user_id = ?1 AND m.removed_at IS NULL ORDER BY o.name, o.id LIMIT 50`,
      )
        .bind(userId)
        .all<{ id: string; name: string; kind: "school" | "individual"; is_admin: number }>();
      const ids = results.map((o) => o.id);
      const licenses = await licenseStates(env.DB, ids, context.now);
      return json({
        user: { ...user, owner: ownerEmails(env).includes(user.email.toLowerCase()) },
        organizations: results.map(({ is_admin, ...o }) => ({
          ...o,
          admin: is_admin === 1,
          license: licenses.get(o.id)!,
        })),
        deletions: await comingDeletions(env.DB, userId, context.now),
      } satisfies MeBody);
    },
  },
  {
    method: "POST",
    path: "/api/auth/sign-out",
    async handler({ env, request }) {
      const token = sessionToken(request);
      if (token) await endSession(env, token);
      const response = json({ status: "ok" }, 200, { "Set-Cookie": CLEARED_SESSION_COOKIE });
      // A class code asked with on this browser goes too.
      const cleared = await dropWaiting(env.DB, request);
      if (cleared) response.headers.append("Set-Cookie", cleared);
      return response;
    },
  },
  {
    method: "POST",
    path: "/api/auth/sign-out-everywhere",
    async handler({ env, requireSession }) {
      const { actor } = await requireSession();
      await revokeAllSessions(env.DB, actor);
      await disconnectEverywhere(
        env,
        actor.kind === "user" ? { role: "staff", id: actor.userId } : { role: "student", id: actor.studentId },
      );
      return json({ status: "ok" }, 200, { "Set-Cookie": CLEARED_SESSION_COOKIE });
    },
  },
];
