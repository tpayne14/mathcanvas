import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { EXCALIDRAW_FILE, patchLinkIcon } from "./excalidraw-link-icon";

const DIST = path.resolve(__dirname, "../node_modules/@excalidraw/excalidraw/dist");

describe("Excalidraw's link icon, kept off equations and graphs", () => {
  it("changes the drawing and the click check, and keeps web links as they were", () => {
    const code = [
      "if (element.link && !appState.selectedElementIds[element.id]) { draw(); }",
      "if (!element.link || appState.selectedElementIds[element.id]) { return false; }",
    ].join("\n");
    const patched = patchLinkIcon(code);
    expect(patched).toMatchObject({ draw: 1, hit: 1 });
    const tight = patched.code.replace(/\s+/g, "");
    expect(tight).toContain('element.link&&!element.link.startsWith("mathcanvas:")&&!appState.selectedElementIds');
    expect(tight).toContain('!element.link||element.link.startsWith("mathcanvas:")||appState.selectedElementIds');
  });

  it("works on minified code", () => {
    const patched = patchLinkIcon(
      "sp=(e,t,n)=>{if(e.link&&!n.selectedElementIds[e.id]){}};BO=(e,t,n)=>!e.link||n.selectedElementIds[e.id]?!1:1",
    );
    expect(patched).toMatchObject({ draw: 1, hit: 1 });
    expect(patched.code).toContain('e.link&&!e.link.startsWith("mathcanvas:")&&!n.selectedElementIds[e.id]');
  });

  for (const build of ["dev", "prod"]) {
    it(`finds each check exactly once in the installed ${build} build`, () => {
      const files = readdirSync(path.join(DIST, build))
        .filter((f) => f.endsWith(".js"))
        .map((f) => path.join(DIST, build, f));
      expect(files.every((f) => EXCALIDRAW_FILE.test(f))).toBe(true);
      const totals = files
        .map((f) => patchLinkIcon(readFileSync(f, "utf8")))
        .reduce((sum, p) => ({ draw: sum.draw + p.draw, hit: sum.hit + p.hit }), { draw: 0, hit: 0 });
      expect(totals).toEqual({ draw: 1, hit: 1 });
    });
  }
});
