/** Random ids and tokens, from the platform's random number generator. Never counted up, never guessable. */

export function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function randomBase64Url(length: number): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(length)));
}

/** A row's id: 128 random bits, 22 characters (the database checks the form). */
export function newId(): string {
  return randomBase64Url(16);
}

/** A session token: 32 random bytes, 43 characters. */
export function newToken(): string {
  return randomBase64Url(32);
}
