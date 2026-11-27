import { sanitizeMathMarkup, sanitizeMathMarkupCounting } from "../ui/math/equationMarkup";

/**
 * Trusted Types on MathCanvas's own board (docs/canvas-plan.md, step 16; security design, section 8, item 2).
 * With `require-trusted-types-for 'script'`, the browser refuses a plain string in an HTML sink
 * (`innerHTML` and the like) or a script sink; only what a policy made is let in. There is one policy here,
 * and it only ever calls `sanitizeMathMarkup`, the one place equation markup is made safe:
 *
 * - `mathcanvas`, which EquationView and measureEquation set their markup through (`trustedMath`);
 * - `default`, the same, for code that writes HTML without asking (MathLive's own editor). What reaches
 *   it, and anything the allowlist removes from it, is counted (`trustedTypesReport`), because the editor
 *   writes more than the static markup the allowlist was made for (section 8, question 1 of the plan).
 *
 * Neither makes scripts or script URLs, so nothing can run code through a sink. The page's policy turns it
 * on with a `<meta>` Content-Security-Policy (`enforceTrustedTypes`), which can only add restrictions.
 */

type TrustedHTMLLike = string & { readonly __trusted?: true };

interface Policy {
  createHTML(input: string): TrustedHTMLLike;
}

interface TrustedTypesFactory {
  createPolicy(name: string, rules: { createHTML?(input: string): string }): Policy;
}

const factory = (): TrustedTypesFactory | undefined =>
  typeof window === "undefined"
    ? undefined
    : (window as unknown as { trustedTypes?: TrustedTypesFactory }).trustedTypes;

let policy: Policy | null = null;

/** What the default policy has seen: how many writes, and how many had something removed (with samples). */
export const trustedTypesReport = { defaultWrites: 0, stripped: 0, samples: [] as string[] };

/** Creates the policies once. Safe to call where the browser has no Trusted Types (it does nothing). */
export function installTrustedTypes(): void {
  const tt = factory();
  if (!tt || policy) return;
  policy = tt.createPolicy("mathcanvas", { createHTML: (input) => sanitizeMathMarkup(input) });
  tt.createPolicy("default", {
    createHTML: (input) => {
      const { html, removed } = sanitizeMathMarkupCounting(input);
      trustedTypesReport.defaultWrites++;
      if (removed > 0) {
        trustedTypesReport.stripped++;
        if (trustedTypesReport.samples.length < 20) trustedTypesReport.samples.push(input.slice(0, 300));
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
