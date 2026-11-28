import { expect, test as base } from "@playwright/test";

/**
 * Playwright's `test`, plus a guard that runs in every test: the preview server sends the hosted app's
 * Content-Security-Policy (public/_headers), and anything the page tries that the policy blocks fails the test.
 */
export const test = base.extend<{ securityPolicyGuard: void }>({
  page: async ({ page }, use) => {
    await use(page);
    // On the new board Trusted Types are required, and MathLive's editor writes through the default policy's
    // allowlist (the owner's decision D3): nothing it writes should need anything removed.
    if (!page.isClosed()) {
      const report = await page
        .evaluate(
          () =>
            (window as unknown as { __mathcanvas?: { trustedTypes?: { samples: string[] } } }).__mathcanvas
              ?.trustedTypes,
        )
        .catch(() => undefined);
      expect(report?.samples ?? [], "markup the editor's allowlist had to remove").toEqual([]);
    }
  },
  securityPolicyGuard: [
    async ({ page }, use) => {
      const violations: string[] = [];
      page.on("console", (message) => {
        const text = message.text();
        if (/Content Security Policy/i.test(text)) violations.push(text);
      });
      // Also catches violations a library swallows (an eval it catches, a blocked worker).
      await page.addInitScript(() => {
        document.addEventListener("securitypolicyviolation", (event) => {
          console.error(
            `Content Security Policy violation: ${event.effectiveDirective} blocked ${event.blockedURI || "inline"}` +
              ` (from ${event.sourceFile || "the page"}:${event.lineNumber})`,
          );
        });
      });
      await use();
      expect(violations, "Content-Security-Policy violations").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
