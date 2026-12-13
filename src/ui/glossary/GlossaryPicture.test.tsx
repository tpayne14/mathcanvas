import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GLOSSARY } from "../../math/glossary";
import { GlossaryPicture } from "./GlossaryPicture";

describe("GlossaryPicture", () => {
  for (const entry of GLOSSARY) {
    it(`${entry.word}: named by its description, drawn with tokens only, no text under 14 px`, () => {
      const html = renderToStaticMarkup(<GlossaryPicture entry={entry} />);
      expect(html).toContain('role="img"');
      expect(html).toContain(`aria-label="`);
      // No literal colors, images, fonts or links: tokens only.
      expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgb\(|hsl\(|<image|href=|url\(/);
      const colors = [...html.matchAll(/(?:fill|stroke)="([^"]+)"/g)].map((m) => m[1]!);
      for (const c of colors) expect(c === "none" || c.startsWith("var(--mc-"), c).toBe(true);
      for (const m of html.matchAll(/font-size="(\d+)"/g)) expect(Number(m[1]), entry.word).toBeGreaterThanOrEqual(14);
    });
  }

  it("marks every part it names in words as well as color", () => {
    const vertex = GLOSSARY.find((e) => e.word === "vertex")!;
    expect(renderToStaticMarkup(<GlossaryPicture entry={vertex} />)).toContain(">vertex<");
    const roots = GLOSSARY.find((e) => e.word === "root")!;
    expect(renderToStaticMarkup(<GlossaryPicture entry={roots} />)).toContain(">roots<");
    const slope = GLOSSARY.find((e) => e.word === "slope")!;
    const html = renderToStaticMarkup(<GlossaryPicture entry={slope} />);
    expect(html).toContain(">rise<");
    expect(html).toContain(">run<");
  });
});
