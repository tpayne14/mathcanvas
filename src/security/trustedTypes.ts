import { sanitizeEditorMarkupCounting, sanitizeMathMarkup } from "../ui/math/equationMarkup";

/**
 * Trusted Types on MathCanvas's own board (docs/canvas-plan.md, step 16; security design, section 8, item 2).
 * With `require-trusted-types-for 'script'`, the browser refuses a plain string in an HTML sink
 * (`innerHTML` and the like) or a script sink; only what a policy made is let in. There are two policies here,
 * each only ever calling a DOMPurify allowlist:
 *
 * - `mathcanvas`, which EquationView and measureEquation set their markup through (`trustedMath`);
 * - `default`, for code that writes HTML without asking (MathLive's own editor), through the editor's
 *   allowlist (`sanitizeEditorMarkup`, the owner's decision D3). What reaches it, and anything that
 *   allowlist removes, is counted (`trustedTypesReport`).
 *
 * Neither makes scripts. The only script URL either makes is the app's own service worker's (`serviceWorkerUrl`),
 * by exact match, so nothing can run other code through a sink. The page's policy turns it
 * on with a `<meta>` Content-Security-Policy (`enforceTrustedTypes`), which can only add restrictions.
 */

type TrustedHTMLLike = string & { readonly __trusted?: true };

interface Policy {
  createHTML(input: string): TrustedHTMLLike;
  createScriptURL(input: string): string;
}

interface TrustedTypesFactory {
  createPolicy(
    name: string,
    rules: { createHTML?(input: string): string; createScriptURL?(input: string): string },
  ): Policy;
}

const factory = (): TrustedTypesFactory | undefined =>
  typeof window === "undefined"
    ? undefined
    : (window as unknown as { trustedTypes?: TrustedTypesFactory }).trustedTypes;

/** The app's service worker (src/pwa/sw.ts), as it is built. */
const SERVICE_WORKER = "/sw.js";

let policy: Policy | null = null;

/** What the default policy has seen: how many writes, and how many had something removed (with samples). */
export const trustedTypesReport = { defaultWrites: 0, stripped: 0, samples: [] as string[] };

/** Creates the policies once. Safe to call where the browser has no Trusted Types (it does nothing). */
export function installTrustedTypes(): void {
  const tt = factory();
  if (!tt || policy) return;
  policy = tt.createPolicy("mathcanvas", {
    createHTML: (input) => sanitizeMathMarkup(input),
    createScriptURL: (input) => {
      if (input !== SERVICE_WORKER) throw new TypeError(`Not the app's service worker: ${input}`);
      return input;
    },
  });
  tt.createPolicy("default", {
    createHTML: (input) => {
      const { html, removed } = sanitizeEditorMarkupCounting(input);
      trustedTypesReport.defaultWrites++;
      if (removed.length > 0) {
        trustedTypesReport.stripped++;
        if (trustedTypesReport.samples.length < 20) trustedTypesReport.samples.push(removed.join(", "));
      }
      return html;
    },
  });
}

/**
 * Equation markup to set as HTML: through the `mathcanvas` policy where there is one, else sanitized as a
 * string. React takes either for `dangerouslySetInnerHTML`.
 */
export function trustedMath(markup: string): string {
  return policy ? (policy.createHTML(markup) as string) : sanitizeMathMarkup(markup);
}

/** The service worker's address, as `navigator.serviceWorker.register` takes it under Trusted Types. */
export function serviceWorkerUrl(): string {
  return policy ? policy.createScriptURL(SERVICE_WORKER) : SERVICE_WORKER;
}

/**
 * Turns Trusted Types on for this page, before anything renders: a `<meta>` Content-Security-Policy that
 * only adds `require-trusted-types-for 'script'` and limits policies to these two and DOMPurify's own.
 */
export function enforceTrustedTypes(): void {
  if (typeof document === "undefined" || !factory()) return;
  installTrustedTypes();
  const meta = document.createElement("meta");
  meta.httpEquiv = "Content-Security-Policy";
  meta.content = "require-trusted-types-for 'script'; trusted-types mathcanvas default dompurify";
  document.head.prepend(meta);
}
