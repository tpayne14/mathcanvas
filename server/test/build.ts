/** Bundles a Worker entry with wrangler itself (`deploy --dry-run`), so tests run what a deploy would upload. */
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const root = path.resolve(import.meta.dirname, "../..");

export interface Bundle {
  code: string;
  /** Every source file in the bundle, as paths from the repository root. */
  inputs: string[];
}

export async function bundleWorker(entry: string): Promise<Bundle> {
  const out = await mkdtemp(path.join(tmpdir(), "mathcanvas-worker-"));
  try {
    await promisify(execFile)(
      process.execPath,
      [
        path.join(root, "node_modules/wrangler/bin/wrangler.js"),
        "deploy",
        path.join(root, entry),
        "--dry-run",
        "--outdir",
        out,
        "--metafile",
        "--config",
        path.join(root, "server/wrangler.jsonc"),
        "--env=",
      ],
      { cwd: root, env: { ...process.env, WRANGLER_SEND_METRICS: "false", WRANGLER_HIDE_BANNER: "true" } },
    );
    const meta = JSON.parse(await readFile(path.join(out, "bundle-meta.json"), "utf8")) as {
      inputs: Record<string, unknown>;
    };
    const entryName = `${path.basename(entry, ".ts")}.js`;
    return {
      code: await readFile(path.join(out, entryName), "utf8"),
      // With the entry named on the command line, the metafile's paths are from where wrangler ran.
      inputs: Object.keys(meta.inputs).map((input) => path.relative(root, path.resolve(root, input))),
    };
  } finally {
    await rm(out, { recursive: true, force: true });
  }
}
