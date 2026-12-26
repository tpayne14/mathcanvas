/** What a person typed, made safe to put in a file or a page. */

/** Without the characters no XML file (Word, SVG) may hold: controls, lone surrogates and two non-characters. */
export function clean(text: string): string {
  let out = "";
  for (const char of text) {
    const c = char.codePointAt(0)!;
    const allowed = c === 9 || c === 10 || c === 13 || (c >= 0x20 && !(c >= 0xd800 && c <= 0xdfff));
    if (allowed && c !== 0xfffe && c !== 0xffff) out += char;
  }
  return out;
}

export function escapeXml(text: string): string {
  return clean(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
