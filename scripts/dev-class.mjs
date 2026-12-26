/**
 * Starts the class test bench (server/test/bench/server.ts): the built app, the API Worker with local storage and a
 * made-up sign-in provider at one address. `npm run dev:class`, then open the address it prints.
 *
 * PW_CLASS_PORT (or PW_PORT) picks the port; BENCH_DIST a build already made (else it builds one into dist-class).
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build, runnerImport } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
process.chdir(root);
const port = Number(process.env.PW_CLASS_PORT || process.env.PW_PORT) || 4475;
let dist = process.env.BENCH_DIST;
if (!dist) {
  dist = "dist-class";
  // The board's "Classes" item (off in any build that doesn't ask for it).
  process.env.VITE_CLASSES = "on";
  // As the e2e build: a production build with a read-only test hook.
  await build({ mode: "e2e", logLevel: "warn", build: { outDir: dist } });
  // The bench's own pages (question boxes, the class's room), built beside the app (and never part of any other build).
  await build({
    mode: "e2e",
    logLevel: "warn",
    build: {
      outDir: dist,
      emptyOutDir: false,
      rollupOptions: { input: ["e2e-class/page/questions.html", "e2e-class/page/live.html"] },
    },
  });
}
const { module } = await runnerImport(path.join(root, "server/test/bench/server.ts"), { configFile: false });
const bench = await module.startBench({ port, dist: path.resolve(dist) });

const { people, school } = bench.first;
console.log(`\nMathCanvas classes, on this computer only: ${bench.url}/class`);
console.log("Sign in with Google there, then pick one of these made-up people:");
for (const { person, label } of Object.values(people)) console.log(`  ${person.name} (${label})`);
console.log(`The school is ${school.name}. Everything is forgotten when you stop this (Ctrl+C).\n`);

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => void bench.close().then(() => process.exit(0)));
}
