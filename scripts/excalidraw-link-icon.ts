/**
 * Excalidraw draws a small link icon (a blue box with an arrow) beside every
 * element that has a link, but only while the element is NOT selected. Every
 * equation and graph carries an internal `mathcanvas:` link, so the icon sat
 * on all of them all the time. MathCanvas wants the opposite: no icon until an
 * equation or graph is selected, and then its own (src/ui/LinkIcon.tsx).
 *
 * Excalidraw has no option for this, so its code is changed as it's bundled:
 * the check that draws the icon, and the check that makes the spot where it
 * would be clickable, both skip `mathcanvas:` links. Web links are untouched.
 * Each check must be found exactly once, or the build fails, so an Excalidraw
 * upgrade that moves them can't quietly bring the icons back.
 */
import { readFile } from "node:fs/promises";
import type { Plugin } from "vite";

const SCHEME = JSON.stringify("mathcanvas:");

/** Where the icon is drawn: `if (element.link && !appState.selectedElementIds[element.id])` (minified alike). */
const DRAW = /(\b[\w$]+)\.link(\s*)&&(\s*)!(\s*)([\w$]+)\.selectedElementIds\[\1\.id\]/g;
/** Whether a click hits it: `!element.link || appState.selectedElementIds[element.id]`. */
const HIT = /!(\s*)([\w$]+)\.link(\s*)\|\|(\s*)([\w$]+)\.selectedElementIds\[\2\.id\]/g;

/** Only Excalidraw's own bundles. */
export const EXCALIDRAW_FILE = /[\\/]@excalidraw[\\/]excalidraw[\\/]dist[\\/](?:dev|prod)[\\/][^\\/]+\.js$/;

export interface Patched {
  readonly code: string;
  /** How many times each check was changed. */
  readonly draw: number;
  readonly hit: number;
}

export function patchLinkIcon(code: string): Patched {
  let draw = 0;
  let hit = 0;
  const out = code
    .replace(DRAW, (_all, el: string, a: string, b: string, c: string, state: string) => {
      draw++;
      return `${el}.link${a}&&${b}!${el}.link.startsWith(${SCHEME})&&${c}!${state}.selectedElementIds[${el}.id]`;
    })
    .replace(HIT, (_all, a: string, el: string, b: string, c: string, state: string) => {
      hit++;
      return `!${a}${el}.link${b}||${c}${el}.link.startsWith(${SCHEME})||${state}.selectedElementIds[${el}.id]`;
    });
  return { code: out, draw, hit };
}

/**
 * The Vite plugin: patches Excalidraw both when it's bundled for a build and
 * when it's pre-bundled for the dev server, and fails a build that couldn't.
 */
export function excalidrawLinkIcon(): Plugin {
  const found = { draw: 0, hit: 0 };
  return {
    name: "mathcanvas:excalidraw-link-icon",
    config() {
      return {
        optimizeDeps: {
          esbuildOptions: {
            plugins: [
              {
                name: "mathcanvas:excalidraw-link-icon",
                setup(build) {
                  build.onLoad({ filter: EXCALIDRAW_FILE }, async (args) => {
                    const patched = patchLinkIcon(await readFile(args.path, "utf8"));
                    return { contents: patched.code, loader: "js" };
                  });
                },
              },
            ],
          },
        },
      };
    },
    transform(code, id) {
      if (!EXCALIDRAW_FILE.test(id.split("?")[0]!)) return null;
      const patched = patchLinkIcon(code);
      found.draw += patched.draw;
      found.hit += patched.hit;
      return patched.draw || patched.hit ? { code: patched.code, map: null } : null;
    },
    buildEnd(error) {
      if (error || this.meta.watchMode) return;
      if (found.draw !== 1 || found.hit !== 1) {
        this.error(
          `Excalidraw's link icon checks weren't found exactly once (drawn ${found.draw}, clicked ${found.hit}). ` +
            "Update scripts/excalidraw-link-icon.ts for this Excalidraw version.",
        );
      }
    },
  };
}
