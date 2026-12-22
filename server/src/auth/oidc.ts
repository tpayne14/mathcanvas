/**
 * OpenID Connect's code flow with PKCE, state and nonce, done by `oauth4webapi` (nothing here is home-made
 * cryptography). The ID token's signature is checked against the provider's published keys, as well as its issuer,
 * audience, expiry and nonce.
 */
import * as oauth from "oauth4webapi";
import type { Provider } from "./providers";

const TIMEOUT = 10_000;
const CACHE_FOR = 60 * 60 * 1000;
const known = new Map<string, { server: oauth.AuthorizationServer; until: number }>();

const request = () => ({ signal: AbortSignal.timeout(TIMEOUT) });

async function discover(provider: Provider, now: number): Promise<oauth.AuthorizationServer> {
  const cached = known.get(provider.issuer);
  if (cached && cached.until > now) return cached.server;
  const issuer = new URL(provider.issuer);
  const server = await oauth.processDiscoveryResponse(issuer, await oauth.discoveryRequest(issuer, request()));
  known.set(provider.issuer, { server, until: now + CACHE_FOR });
  return server;
}

export interface Started {
  url: string;
  state: string;
  nonce: string;
  codeVerifier: string;
}

export async function startFlow(provider: Provider, clientId: string, redirectUri: string, now: number) {
  const server = await discover(provider, now);
  const state = oauth.generateRandomState();
  const nonce = oauth.generateRandomNonce();
  const codeVerifier = oauth.generateRandomCodeVerifier();
  const url = new URL(server.authorization_endpoint!);
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state,
    nonce,
    code_challenge: await oauth.calculatePKCECodeChallenge(codeVerifier),
    code_challenge_method: "S256",
    // On a shared computer, ask which account rather than taking the one already signed in.
    prompt: "select_account",
  }).toString();
  return { url: url.href, state, nonce, codeVerifier } satisfies Started;
}

/** The person said no, or closed the provider's page with "Cancel". */
export class SignInDenied extends Error {
  override name = "SignInDenied";
}

export async function finishFlow(
  provider: Provider,
  credentials: { clientId: string; clientSecret: string },
  redirectUri: string,
  callback: URL,
  expected: { state: string; nonce: string; codeVerifier: string },
  now: number,
): Promise<Record<string, unknown>> {
  const server = await discover(provider, now);
  const client: oauth.Client = { client_id: credentials.clientId, [oauth.clockTolerance]: 30 };
  let parameters: URLSearchParams;
  try {
    parameters = oauth.validateAuthResponse(server, client, callback, expected.state);
  } catch (error) {
    // Thrown only after the state has matched.
    if (error instanceof oauth.AuthorizationResponseError && error.error === "access_denied") throw new SignInDenied();
    throw error;
  }
  const response = await oauth.authorizationCodeGrantRequest(
    server,
    client,
    oauth.ClientSecretPost(credentials.clientSecret),
    parameters,
    redirectUri,
    expected.codeVerifier,
    request(),
  );
  const result = await oauth.processAuthorizationCodeResponse(server, client, response, {
    expectedNonce: expected.nonce,
    requireIdToken: true,
  });
  await oauth.validateApplicationLevelSignature(server, response, request());
  return oauth.getValidatedIdTokenClaims(result)!;
}
