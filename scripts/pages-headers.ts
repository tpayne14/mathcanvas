/**
 * Reads a Cloudflare Pages `_headers` file (public/_headers), so `vite preview` and the e2e suite serve the same
 * headers as the hosted app. Supports what MathCanvas uses: `#` comments, a path line (starting with `/`), `Name: value`
 * lines under it, `*` splats and `:name` placeholders. When several rules match, Cloudflare joins repeated headers
 * with a comma, and so does `headersFor`.
 * https://developers.cloudflare.com/pages/configuration/headers/
 */

export interface HeaderRule {
  path: string;
  pattern: RegExp;
  headers: [name: string, value: string][];
}

export function parseHeaders(text: string): HeaderRule[] {
  const rules: HeaderRule[] = [];
  let current: HeaderRule | undefined;
  text.split(/\r?\n/).forEach((line, index) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) return;
    if (trimmed.startsWith("/")) {
      current = { path: trimmed, pattern: pathPattern(trimmed), headers: [] };
      rules.push(current);
      return;
    }
    const colon = trimmed.indexOf(":");
    if (!current || colon <= 0) {
      throw new Error(`_headers line ${index + 1}: expected "Name: value" under a path, got "${trimmed}"`);
    }
    current.headers.push([trimmed.slice(0, colon).trim(), trimmed.slice(colon + 1).trim()]);
  });
  return rules;
}

/** The headers for one request path, keyed by lower-case name. */
export function headersFor(rules: HeaderRule[], pathname: string): Map<string, string> {
  const result = new Map<string, string>();
  for (const rule of rules) {
    if (!rule.pattern.test(pathname)) continue;
    for (const [name, value] of rule.headers) {
      const key = name.toLowerCase();
      const previous = result.get(key);
      result.set(key, previous === undefined ? value : `${previous}, ${value}`);
    }
  }
  return result;
}

function pathPattern(path: string): RegExp {
  const source = path
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/:\w+/g, "[^/]+"))
    .join(".*");
  return new RegExp(`^${source}$`);
}
