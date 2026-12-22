/** The picture types the app makes, told from the file's own first bytes. Never SVG, which can carry script. */
export type PictureType = "image/png" | "image/jpeg" | "image/gif" | "image/webp";

export function pictureType(bytes: Uint8Array): PictureType | null {
  const is = (at: number, ...wanted: number[]) => wanted.every((byte, i) => bytes[at + i] === byte);
  const word = (at: number, text: string) => is(at, ...[...text].map((c) => c.charCodeAt(0)));
  if (is(0, 0x89) && word(1, "PNG") && is(4, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (is(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (word(0, "GIF87a") || word(0, "GIF89a")) return "image/gif";
  if (word(0, "RIFF") && word(8, "WEBP")) return "image/webp";
  return null;
}
