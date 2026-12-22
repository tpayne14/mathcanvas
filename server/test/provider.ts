/**
 * A made-up sign-in provider that signs real ID tokens with a key made for the test run. It answers as
 * accounts.google.com from outside the Worker (miniflare's outboundService), so the Worker under test is exactly the
 * deployed one: nothing about it, and no shortcut, is in any bundle.
 */
import { createHash } from "node:crypto";

export const ISSUER = "https://accounts.google.com";
export const CLIENT_ID = "test-client.apps.example.test";
export const CLIENT_SECRET = "test-client-secret";

export interface Person {
  sub: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
}

/** Ways for the provider to misbehave. */
export interface Tweaks {
  /** Replaces or adds ID token claims. */
  claims?: Record<string, unknown>;
  /** Signs with a key the provider never published. */
  otherKey?: boolean;
  /** Changes the token's content after signing it. */
  tamper?: boolean;
}

interface Grant {
  person: Person;
  tweaks: Tweaks;
  nonce: string;
  challenge: string;
  redirectUri: string;
}

const RSA = {
  name: "RSASSA-PKCS1-v1_5",
  modulusLength: 2048,
  publicExponent: new Uint8Array([1, 0, 1]),
  hash: "SHA-256",
};
const base64url = (data: string | ArrayBuffer) =>
  Buffer.from(typeof data === "string" ? data : new Uint8Array(data)).toString("base64url");

export async function makeProvider() {
  const [key, otherKey] = (await Promise.all(
    [0, 1].map(() => crypto.subtle.generateKey(RSA, true, ["sign", "verify"])),
  )) as CryptoKeyPair[];
  const jwk = { ...(await crypto.subtle.exportKey("jwk", key!.publicKey)), kid: "test-key", use: "sig", alg: "RS256" };
  const grants = new Map<string, Grant>();
  let codes = 0;

  async function idToken({ person, tweaks, nonce }: Grant): Promise<string> {
    const now = Math.floor(Date.now() / 1000);
    const claims = { iss: ISSUER, aud: CLIENT_ID, iat: now, exp: now + 300, nonce, ...person, ...tweaks.claims };
    const head = base64url(JSON.stringify({ alg: "RS256", kid: "test-key" }));
    const body = base64url(JSON.stringify(claims));
    const signer = tweaks.otherKey ? otherKey! : key!;
    const signature = await crypto.subtle.sign(RSA.name, signer.privateKey, Buffer.from(`${head}.${body}`));
    const sent = tweaks.tamper ? base64url(JSON.stringify({ ...claims, sub: "someone-else" })) : body;
    return `${head}.${sent}.${base64url(signature)}`;
  }

  return {
    /** The person agrees on the provider's page: the code it sends back for this authorization address. */
    consent(authorizeUrl: string, person: Person, tweaks: Tweaks = {}): string {
      const asked = new URL(authorizeUrl).searchParams;
      const code = `code-${++codes}`;
      grants.set(code, {
        person,
        tweaks,
        nonce: asked.get("nonce")!,
        challenge: asked.get("code_challenge")!,
        redirectUri: asked.get("redirect_uri")!,
      });
      return code;
    },

    async handle(request: Request): Promise<Response> {
      const url = new URL(request.url);
      if (url.href === `${ISSUER}/.well-known/openid-configuration`) {
        return Response.json({
          issuer: ISSUER,
          authorization_endpoint: `${ISSUER}/o/oauth2/v2/auth`,
          token_endpoint: `${ISSUER}/token`,
          jwks_uri: `${ISSUER}/certs`,
          response_types_supported: ["code"],
          subject_types_supported: ["public"],
          id_token_signing_alg_values_supported: ["RS256"],
          code_challenge_methods_supported: ["S256"],
          authorization_response_iss_parameter_supported: true,
        });
      }
      if (url.href === `${ISSUER}/certs`) return Response.json({ keys: [jwk] });
      if (url.href === `${ISSUER}/token`) {
        const form = new URLSearchParams(await request.text());
        const code = form.get("code") ?? "";
        const grant = grants.get(code);
        // A code works once.
        grants.delete(code);
        const verifier = createHash("sha256")
          .update(form.get("code_verifier") ?? "")
          .digest("base64url");
        if (
          !grant ||
          form.get("client_id") !== CLIENT_ID ||
          form.get("client_secret") !== CLIENT_SECRET ||
          form.get("redirect_uri") !== grant.redirectUri ||
          verifier !== grant.challenge
        ) {
          return Response.json({ error: "invalid_grant" }, { status: 400 });
        }
        return Response.json({ access_token: "unused", token_type: "Bearer", id_token: await idToken(grant) });
      }
      return new Response(null, { status: 404 });
    },
  };
}

export type FakeProvider = Awaited<ReturnType<typeof makeProvider>>;
