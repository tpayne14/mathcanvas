// Copies Excalidraw's font files into public/ so the app never fetches them
// from a third-party CDN (Excalidraw's default is esm.sh). Keeps the app
// local-first: see SPEC.md section 3, principle 4.
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pkgDir = join(root, "node_modules", "@excalidraw", "excalidraw");
const source = join(pkgDir, "dist", "prod", "fonts");
const target = join(root, "public", "excalidraw-assets", "fonts");
const stamp = join(root, "public", "excalidraw-assets", ".version");

const version = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8")).version;
if (existsSync(stamp) && readFileSync(stamp, "utf8") === version) {
  process.exit(0);
}
mkdirSync(target, { recursive: true });
cpSync(source, target, { recursive: true });
writeFileSync(stamp, version);
console.log(`Copied Excalidraw ${version} fonts to public/excalidraw-assets/fonts`);
