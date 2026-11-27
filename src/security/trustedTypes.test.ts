import { afterEach, describe, expect, it, vi } from "vitest";

/** Trusted Types on the new board (docs/canvas-plan.md, step 16). */

vi.mock("../math/mathlive-setup", () => ({ plainLetters: () => {} }));

afterEach(() => {
  vi.resetModules();
  delete (window as unknown as { trustedTypes?: unknown }).trustedTypes;
});

/** A stand-in for the browser's factory: policies just call their rules. */
function fakeTrustedTypes() {
  const policies = new Map<string, { createHTML(s: string): string }>();
  (window as unknown as { trustedTypes: unknown }).trustedTypes = {
    createPolicy(name: string, rules: { createHTML(s: string): string }) {
      const policy = { createHTML: (s: string) => rules.createHTML(s) };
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

  it("makes one sanitizing policy, also the default, which counts what it had to remove", async () => {
    const policies = fakeTrustedTypes();
    const { installTrustedTypes, trustedMath, trustedTypesReport } = await import("./trustedTypes");
    installTrustedTypes();
    installTrustedTypes();
    expect([...policies.keys()]).toEqual(["mathcanvas", "default"]);
    expect(trustedMath("<span>x</span><script>alert(1)</script>")).toBe("<span>x</span>");
    expect(policies.get("default")!.createHTML("<span>ok</span>")).toBe("<span>ok</span>");
    expect(trustedTypesReport).toMatchObject({ defaultWrites: 1, stripped: 0 });
    expect(policies.get("default")!.createHTML('<span contenteditable="true" role="textbox">a</span>')).toBe(
      "<span>a</span>",
    );
    expect(trustedTypesReport.stripped).toBe(1);
    expect(trustedTypesReport.samples[0]).toContain("contenteditable");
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
