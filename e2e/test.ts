import { expect, test as base } from "@playwright/test";

/**
 * Excalidraw lists esm.sh as a second source for each of its fonts, after the copy this site serves. Chrome checks
 * every source when the font is set up and reports the esm.sh one as blocked, though it never fetches it while the
 * first source works. Blocking it is the point; hosting.spec.ts checks that the fonts load from this site.
 */
const EXCALIDRAW_FONT_FALLBACK = /https:\/\/esm\.sh\/@excalidraw\/excalidraw@[^/]+\/dist\/prod\/fonts\//;

/**
 * Excalidraw resizes a picture put on the board with pica, which first checks whether WebAssembly can run by compiling
 * a tiny test module (multimath's `wa_detect.js`). The policy has no 'wasm-unsafe-eval', so the browser blocks that and
 * reports it; pica catches it and resizes in plain JavaScript, as it is built to. Nothing else is allowed: any other
 * blocked WebAssembly or eval still fails. pictures.spec.ts and frames.spec.ts prove the pictures still go on the board.
 * Excalidraw, and pica with it, leaves in 1.8 (docs/canvas-plan.md).
 */
const PICA_WASM_CHECK =
  /^Content Security Policy violation: script-src blocked wasm-eval \(from https?:\/\/[^/]+\/assets\/pica-[\w-]+\.js:\d+\)$/;

/**
 * Copying the board as SVG: Excalidraw shrinks each embedded font to the letters used (font subsetting), and its
 * WebAssembly glue (in `subset-shared.chunk`) calls `new Function`. The policy has no 'unsafe-eval', so that is blocked,
 * reported twice (the violation and Excalidraw's "Skipped glyph subsetting" message), and Excalidraw catches it and
 * embeds the whole font file instead: the SVG is a few tens of KB bigger and looks the same. copy-picture.spec.ts
 * checks the copied SVG. Only these two messages from that one chunk are allowed. Excalidraw leaves in 1.8.
 */
const EXCALIDRAW_FONT_SUBSETTING = [
  /^Content Security Policy violation: script-src blocked eval \(from https?:\/\/[^/]+\/assets\/subset-shared\.chunk-[\w-]+\.js:\d+\)$/,
  /^Skipped glyph subsetting EvalError: Evaluating a string as JavaScript violates the following Content Security Policy directive because 'unsafe-eval' is not an allowed source of script[^\n]*\n\s+at new Function \(<anonymous>\)\n\s+at \w+ \(https?:\/\/[^/]+\/assets\/subset-shared\.chunk-[\w-]+\.js:\d+:\d+\)/,
];

/** Violations a library catches and recovers from, each explained above. */
const EXPECTED = [EXCALIDRAW_FONT_FALLBACK, PICA_WASM_CHECK, ...EXCALIDRAW_FONT_SUBSETTING];

/** The board a project opens the app with: Excalidraw, or MathCanvas's own (docs/canvas-plan.md, step 6). */
export type Board = "excalidraw" | "svg";

export interface BoardOptions {
  board: Board;
}

/**
 * Adds `canvas=` with the project's board to an address in this app, unless it already names one: the new
 * board is the default since 1.8, and `?canvas=excalidraw` opens the old one.
 */
export function withBoard(url: string, board: Board): string {
  const parsed = new URL(url, "http://app.invalid");
  if (parsed.origin !== "http://app.invalid" || parsed.searchParams.has("canvas")) return url;
  parsed.searchParams.set("canvas", board);
  return parsed.pathname + parsed.search + parsed.hash;
}

/**
 * Playwright's `test`, plus a guard that runs in every test: the preview server sends the hosted app's
 * Content-Security-Policy (public/_headers), and anything the page tries that the policy blocks fails the test.
 * The `svg-board` project (playwright.config.ts) sets `board` to "svg": every `page.goto` then opens the app with
 * `?canvas=svg`, which chooses MathCanvas's own board and keeps it through reloads. Tests tagged `@excalidraw` don't
 * run there (see the tags in docs/canvas-plan.md, step 6).
 */
export const test = base.extend<BoardOptions & { securityPolicyGuard: void }>({
  board: ["excalidraw", { option: true }],
  page: async ({ page, board }, use) => {
    const goto = page.goto.bind(page);
    page.goto = (url, options) => goto(withBoard(url, board), options);
    await use(page);
    // On the new board Trusted Types are required, and MathLive's editor writes through the default policy's
    // allowlist (the owner's decision D3): nothing it writes should need anything removed.
    if (board === "svg" && !page.isClosed()) {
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
        if (/Content Security Policy/i.test(text) && !EXPECTED.some((expected) => expected.test(text)))
          violations.push(text);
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
