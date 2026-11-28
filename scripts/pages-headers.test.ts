import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { headersFor, parseHeaders } from "./pages-headers";

const SAMPLE = `
# Comments and blank lines are skipped.
/*
  X-Robots-Tag: noindex
  Content-Security-Policy: default-src 'self'; img-src 'self' data:

/assets/*
  Cache-Control: public, max-age=31536000, immutable

/boards/:id/print
  X-Robots-Tag: nofollow
`;

describe("parseHeaders", () => {
  it("reads paths and their indented headers", () => {
    const rules = parseHeaders(SAMPLE);
    expect(rules.map((r) => r.path)).toEqual(["/*", "/assets/*", "/boards/:id/print"]);
    expect(rules[0]!.headers).toEqual([
      ["X-Robots-Tag", "noindex"],
      ["Content-Security-Policy", "default-src 'self'; img-src 'self' data:"],
    ]);
  });

  it("explains a header line with no path above it", () => {
    expect(() => parseHeaders("  X-Robots-Tag: noindex")).toThrow(/line 1: expected "Name: value" under a path/);
    expect(() => parseHeaders("/*\n  not a header")).toThrow(/line 2/);
  });
});

describe("headersFor", () => {
  const rules = parseHeaders(SAMPLE);

  it("applies every matching rule, splats included", () => {
    const headers = headersFor(rules, "/assets/index-abc123.js");
    expect(headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(headers.get("x-robots-tag")).toBe("noindex");
    expect(headersFor(rules, "/").has("cache-control")).toBe(false);
  });

  it("joins a header set by several rules with a comma, like Cloudflare", () => {
    expect(headersFor(rules, "/boards/42/print").get("x-robots-tag")).toBe("noindex, nofollow");
    expect(headersFor(rules, "/boards/42/43/print").get("x-robots-tag")).toBe("noindex");
  });

  it("treats dots in paths literally", () => {
    const [rule] = parseHeaders("/favicon.svg\n  X-Test: yes");
    expect(rule!.pattern.test("/favicon.svg")).toBe(true);
    expect(rule!.pattern.test("/faviconXsvg")).toBe(false);
  });
});

describe("public/_headers", () => {
  const rules = parseHeaders(readFileSync("public/_headers", "utf8"));
  const page = headersFor(rules, "/");

  it("keeps the browser from contacting any other server", () => {
    const csp = page.get("content-security-policy") ?? "";
    for (const directive of ["default-src 'self'", "connect-src 'self'", "font-src 'self'", "object-src 'none'"]) {
      expect(csp).toContain(directive);
    }
    expect(csp).not.toMatch(/https?:|\*/);
  });

  it("allows no inline scripts", () => {
    const scriptSrc = (page.get("content-security-policy") ?? "")
      .split(";")
      .find((d) => d.trim().startsWith("script-src"));
    expect(scriptSrc).toBeDefined();
    expect(scriptSrc).not.toContain("'unsafe-inline'");
  });

  it("lets no script turn text into code (no 'unsafe-eval')", () => {
    expect(page.get("content-security-policy") ?? "").not.toMatch(/unsafe-eval/);
  });

  it("keeps test links out of search results", () => {
    expect(page.get("x-robots-tag")).toBe("noindex");
  });
});
