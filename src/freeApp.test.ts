// The free app downloads none of src/class. The browser test (e2e/class-chunk.spec.ts) sees the class area's screens
// in a download; this also sees any small part of it pulled into the board's own file.
import { describe, expect, it } from "vitest";

const sources = import.meta.glob<string>(["./**/*.{ts,tsx}", "!./**/*.test.{ts,tsx}", "!./class/**"], {
  query: "?raw",
  import: "default",
  eager: true,
});

describe("what the free app is built from", () => {
  it("imports nothing of src/class, except the class area itself, on demand", () => {
    expect(Object.keys(sources).length).toBeGreaterThan(100);
    // An import that is in the built file: not `import type`, and not the `import()` that loads on demand.
    const found = Object.entries(sources).flatMap(([file, text]) =>
      [
        ...text.matchAll(/^(?:import|export)\s+(?!type\b)(?:[^"';]*?\sfrom\s+)?["'](?:\.\.?\/)+class\/[^"']*["']/gm),
      ].map((match) => `${file}: ${match[0]}`),
    );
    expect(found).toEqual([]);
  });
});
