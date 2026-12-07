import axe from "axe-core";

/**
 * Runs axe-core on a rendered component. jsdom can't compute colors or
 * layout, so contrast and target-size rules run in the Playwright suite instead.
 */
export async function axeViolations(container: Element, off: string[] = []): Promise<string[]> {
  const result = await axe.run(container, {
    rules: {
      "color-contrast": { enabled: false },
      "target-size": { enabled: false },
      ...Object.fromEntries(off.map((id) => [id, { enabled: false }])),
    },
    resultTypes: ["violations"],
  });
  return result.violations.map(
    (v) => `${v.id} (${v.impact}): ${v.help} — ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
  );
}
