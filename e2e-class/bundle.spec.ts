// Nothing made for tests is in the app a visitor gets (the Worker's bundle: server/test/worker.test.ts).
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { build } from "vite";

test("the production build holds nothing of the bench", async () => {
  test.setTimeout(300_000);
  const out = await mkdtemp(path.join(tmpdir(), "mathcanvas-production-"));
  const modules = new Set<string>();
  try {
    await build({
      logLevel: "error",
      build: { outDir: out },
      plugins: [{ name: "collect", moduleParsed: (info) => void modules.add(info.id) }],
    });
    // The check can see the app's own class area, so it would see the bench.
    expect([...modules].some((id) => id.includes("/src/class/"))).toBe(true);
    expect([...modules].filter((id) => /\/(server|e2e|e2e-class|functions)\//.test(id))).toEqual([]);
    const files = (await readdir(out, { recursive: true })).filter((name) => /\.(js|html|css)$/.test(name));
    expect(files.length).toBeGreaterThan(5);
    for (const name of files) {
      const content = await readFile(path.join(out, name), "utf8");
      for (const marker of ["mathcanvas-bench", "/bench/", "test-client.apps", "BEGIN PRIVATE KEY"]) {
        expect(content.includes(marker), `${marker} in ${name}`).toBe(false);
      }
    }
  } finally {
    await rm(out, { recursive: true, force: true });
  }
});
