import { expect, test as base } from "@playwright/test";

/**
 * Excalidraw lists esm.sh as a second source for each of its fonts, after the copy this site serves. Chrome checks
 * every source when the font is set up and reports the esm.sh one as blocked, though it never fetches it while the
 * first source works. Blocking it is the point; hosting.spec.ts checks that the fonts load from this site.
 */
const EXCALIDRAW_FONT_FALLBACK = /https:\/\/esm\.sh\/@excalidraw\/excalidraw@[^/]+\/dist\/prod\/fonts\//;

/**
 * Playwright's `test`, plus a guard that runs in every test: the preview server sends the hosted app's
 * Content-Security-Policy (public/_headers), and anything the page tries that the policy blocks fails the test.
 */
export const test = base.extend<{ securityPolicyGuard: void }>({
  securityPolicyGuard: [
    async ({ page }, use) => {
      const violations: string[] = [];
      page.on("console", (message) => {
        const text = message.text();
        if (/Content Security Policy/i.test(text) && !EXCALIDRAW_FONT_FALLBACK.test(text)) violations.push(text);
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
