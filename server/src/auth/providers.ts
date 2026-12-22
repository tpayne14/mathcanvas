/**
 * The sign-in providers, as data. A provider is offered only when its client id and secret are set.
 *
 * Microsoft is not here yet, on purpose. Its ID tokens carry no `email_verified` claim, so an invitation couldn't be
 * matched safely (an Entra admin can put any address on an account), and its multi-tenant issuer differs per tenant.
 * Adding it needs the app registration to send the `xms_edov` claim, and either one configured tenant (issuer
 * https://login.microsoftonline.com/<tenant>/v2.0, checked exactly, as below) or a check of the issuer against the
 * token's own tenant. Neither check may be loosened.
 */
import type { Env } from "../env";

export interface Provider {
  id: "google" | "microsoft";
  name: string;
  /** Discovery starts here, and the metadata and every ID token must name exactly this issuer. */
  issuer: string;
  credentials(env: Env): { clientId: string; clientSecret: string } | null;
  /** Whether the provider itself vouches that the address is this person's. */
  emailVerified(claims: Record<string, unknown>): boolean;
}

export const PROVIDERS: readonly Provider[] = [
  {
    id: "google",
    name: "Google",
    issuer: "https://accounts.google.com",
    credentials: ({ GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret }) =>
      clientId && clientSecret ? { clientId, clientSecret } : null,
    emailVerified: (claims) => claims.email_verified === true,
  },
];

export function offeredProvider(env: Env, id: string | null): Provider | null {
  return PROVIDERS.find((provider) => provider.id === id && provider.credentials(env)) ?? null;
}
