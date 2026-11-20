import type { DocObject } from "./types";

/**
 * Links on the board: a web address on a text block, shape, drawing or
 * picture, opened from the board (its link icon, the Open link button beside
 * it when it's selected, or Ctrl + click) or from the details panel. Equations
 * and graphs can't have one: the canvas uses its own link for those.
 *
 * Only web and email addresses: never a `javascript:` or `data:` link, which a
 * shared board file could otherwise use to run something.
 */

/** The kinds of object that can carry a link. */
const LINKABLE: ReadonlySet<DocObject["type"]> = new Set(["text", "shape", "freehand", "image"]);

export function canLink(obj: Pick<DocObject, "type">): boolean {
  return LINKABLE.has(obj.type);
}

const ALLOWED = new Set(["http:", "https:", "mailto:"]);

/**
 * A web address as typed ("example.com", "www.example.com/page",
 * "https://…", "mailto:…") made into a full one; null if it isn't one
 * (empty, a bare word with no dot, or any other kind of link).
 */
export function webLink(typed: string): string | null {
  const text = typed.trim();
  if (!text || /\s/.test(text)) return null;
  // A scheme ("https:", "mailto:", "javascript:") is kept as it is, to be checked; without one, it's a website.
  // ("example.com:8080" is a website and its port, not a scheme.)
  const hasScheme = /^[a-z][a-z\d+.-]*:(?!\d)/i.test(text);
  if (!hasScheme && !/^[^/]+\.[a-z]{2,}(?:[/:?#]|$)/i.test(text)) return null;
  let url: URL;
  try {
    url = new URL(hasScheme ? text : `https://${text}`);
  } catch {
    return null;
  }
  if (!ALLOWED.has(url.protocol)) return null;
  if (url.protocol === "mailto:") return url.pathname.includes("@") ? url.href : null;
  return url.hostname.includes(".") || url.hostname === "localhost" ? url.href : null;
}

/** A web address written in some text (the first, if there are several), as a full one. */
export function linkInText(text: string): string | null {
  for (const match of text.matchAll(/\b(?:https?:\/\/|www\.)[^\s<>"]+/gi)) {
    // A sentence's full stop or closing bracket after it isn't part of it.
    const found = webLink(match[0].replace(/[.,;:!?'")\]}]+$/, ""));
    if (found) return found;
  }
  return null;
}

/**
 * Where an object links to: the link it was given, or else the first web
 * address written in its text. Null for none, and for equations and graphs.
 */
export function linkOf(obj: DocObject): string | null {
  if (!canLink(obj)) return null;
  if (obj.link) return obj.link;
  return obj.type === "text" || obj.type === "shape" ? linkInText(obj.text) : null;
}

/** A link as it's shown and said: "example.com/page", or the email address. */
export function linkName(link: string): string {
  try {
    const url = new URL(link);
    if (url.protocol === "mailto:") return decodeURIComponent(url.pathname);
    const host = url.hostname.replace(/^www\./, "");
    const path = `${url.pathname}${url.search}`.replace(/\/$/, "");
    const name = `${host}${path}`;
    return name.length > 48 ? `${name.slice(0, 45)}…` : name;
  } catch {
    return link;
  }
}
