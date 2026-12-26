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

  it("takes off a header an earlier rule set, then sets its own", () => {
    const both = parseHeaders("/*\n  X-Policy: a\n  X-Other: o\n/join*\n  ! X-Policy\n  X-Policy: b");
    expect(headersFor(both, "/join").get("x-policy")).toBe("b");
    expect(headersFor(both, "/join").get("x-other")).toBe("o");
    expect(headersFor(both, "/class").get("x-policy")).toBe("a");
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

  it("allows the camera on the joining page and nowhere else", () => {
    for (const path of ["/join", "/join/"]) {
      expect(headersFor(rules, path).get("permissions-policy")).toBe(
        "camera=(self), microphone=(self), geolocation=(), payment=(), usb=()",
      );
    }
    for (const path of ["/", "/class", "/class/join", "/assets/x.js", "/index.html"]) {
      expect(headersFor(rules, path).get("permissions-policy"), path).toContain("camera=()");
    }
    // The rest of the policy still holds there.
    expect(headersFor(rules, "/join").get("content-security-policy")).toBe(page.get("content-security-policy"));
  });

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

  it("has the service worker asked about every time, and the worker allowed by the policy", () => {
    expect(headersFor(rules, "/sw.js").get("cache-control")).toBe("no-cache");
    expect(page.get("content-security-policy")).toContain("worker-src 'self'");
  });

  it("tells the browser to use HTTPS only, for a year, on every path", () => {
    for (const path of ["/", "/join", "/sw.js", "/assets/x.js"]) {
      expect(headersFor(rules, path).get("strict-transport-security"), path).toBe(
        "max-age=31536000; includeSubDomains",
      );
    }
  });

  it("keeps test links out of search results", () => {
    expect(page.get("x-robots-tag")).toBe("noindex");
  });
});
