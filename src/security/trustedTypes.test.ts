import { afterEach, describe, expect, it, vi } from "vitest";

/** Trusted Types on the new board (docs/canvas-plan.md, step 16). */

vi.mock("../math/mathlive-setup", () => ({ plainLetters: () => {} }));

afterEach(() => {
  vi.resetModules();
  delete (window as unknown as { trustedTypes?: unknown }).trustedTypes;
});

/** A stand-in for the browser's factory: policies just call their rules. */
function fakeTrustedTypes() {
  type Fake = { createHTML(s: string): string; createScriptURL?(s: string): string };
  const policies = new Map<string, Fake>();
  (window as unknown as { trustedTypes: unknown }).trustedTypes = {
    createPolicy(name: string, rules: Fake) {
      const policy = {
        createHTML: (s: string) => rules.createHTML(s),
        ...(rules.createScriptURL && { createScriptURL: (s: string) => rules.createScriptURL!(s) }),
      };
      policies.set(name, policy);
      return policy;
    },
  };
  return policies;
}

describe("Trusted Types", () => {
  it("without them, equation markup is still sanitized as a string", async () => {
    const { trustedMath } = await import("./trustedTypes");
    expect(trustedMath('<span>x</span><img src=x onerror="alert(1)">')).toBe("<span>x</span>");
  });

  it("makes one script address: the app's own service worker", async () => {
    const policies = fakeTrustedTypes();
    const { installTrustedTypes, serviceWorkerUrl } = await import("./trustedTypes");
    installTrustedTypes();
    expect(serviceWorkerUrl()).toBe("/sw.js");
    expect(() => policies.get("mathcanvas")!.createScriptURL!("/other.js")).toThrow(TypeError);
    expect(policies.get("default")!.createScriptURL).toBeUndefined();
  });

  it("makes the strict equation policy and the editor's default policy, which counts what it removed", async () => {
    const policies = fakeTrustedTypes();
    const { installTrustedTypes, trustedMath, trustedTypesReport } = await import("./trustedTypes");
    installTrustedTypes();
    installTrustedTypes();
    expect([...policies.keys()]).toEqual(["mathcanvas", "default"]);
    expect(trustedMath("<span>x</span><script>alert(1)</script>")).toBe("<span>x</span>");
    // Equations' own markup never gets the editor's attributes.
    expect(trustedMath('<span contenteditable="true" role="textbox">a</span>')).toBe("<span>a</span>");
    const editor = policies.get("default")!;
    const field = '<span contenteditable="true" role="textbox" aria-multiline="false" class="ML__content">a</span>';
    expect(editor.createHTML(field)).toBe(field);
    expect(trustedTypesReport).toMatchObject({ defaultWrites: 1, stripped: 0 });
    expect(editor.createHTML('<div onclick="alert(1)" class="MLK__keycap app-button">a</div>')).toBe(
      '<div class="MLK__keycap">a</div>',
    );
    expect(trustedTypesReport.stripped).toBe(1);
    expect(trustedTypesReport.samples[0]).toContain("onclick");
    expect(trustedTypesReport.samples[0]).toContain("app-button");
  });

  it("the editor's allowlist keeps its icons but no links, scripts, frames or outside references", async () => {
    const { sanitizeEditorMarkup } = await import("../ui/math/equationMarkup");
    const icon = '<svg><use xlink:href="#svg-arrow"></use></svg>';
    expect(sanitizeEditorMarkup(icon)).toBe(icon);
    expect(sanitizeEditorMarkup('<svg><use href="https://evil.example/x.svg#a"></use></svg>')).toBe(
      "<svg><use></use></svg>",
    );
    expect(sanitizeEditorMarkup('<a href="javascript:alert(1)">k</a><iframe src="x"></iframe><script>1</script>')).toBe(
      "k",
    );
    expect(sanitizeEditorMarkup('<div style="position:fixed;color:red" data-x="1">k</div>')).toBe(
      '<div style="color:red">k</div>',
    );
  });

  it("enforcing adds a meta policy that requires them and names the allowed policies", async () => {
    fakeTrustedTypes();
    const { enforceTrustedTypes } = await import("./trustedTypes");
    enforceTrustedTypes();
    const meta = document.head.querySelector('meta[http-equiv="Content-Security-Policy"]');
    expect(meta).toHaveAttribute(
      "content",
      "require-trusted-types-for 'script'; trusted-types mathcanvas default dompurify",
    );
    meta?.remove();
  });
});
