/**
 * Fuzzing the board-file checks (docs/security-design.md, section 8.4). Board
 * files come from anywhere, and shared boards will soon arrive from other
 * people, so whatever a file holds, validateDocument must either return a clean
 * document or throw DocumentFormatError: never crash some other way, never
 * hand back something it wouldn't accept again, and never let through a link
 * or picture the board would fetch from elsewhere.
 */
import fc, { type JsonValue } from "fast-check";
import { describe, expect, it } from "vitest";
import { createText } from "./factories";
import type { WorkspaceDocument } from "./types";
import { DocumentFormatError, PICTURE_DATA, validateDocument } from "./validate";
import { parseDocumentFile, serializeDocument } from "../persistence/file";
import { sampleDocument } from "../test/documents";

// Set FUZZ_RUNS to fuzz harder locally, e.g. FUZZ_RUNS=20000 npx vitest run src/doc/validate.fuzz.test.ts.
const RUNS = Number(import.meta.env.FUZZ_RUNS ?? 300);

/** Runs validateDocument, and fails the test if it throws anything but DocumentFormatError. */
function check(value: unknown): WorkspaceDocument | null {
  try {
    return validateDocument(value);
  } catch (error) {
    if (error instanceof DocumentFormatError) return null;
    throw error;
  }
}

/** What a clean document must always be: accepted again, unchanged, after a save and load. */
function expectClean(doc: WorkspaceDocument) {
  // Compared after a save and load, which turns -0 into 0.
  const saved = JSON.parse(JSON.stringify(doc)) as unknown;
  expect(validateDocument(saved)).toEqual(JSON.parse(JSON.stringify(doc)));
  expect(Object.getPrototypeOf(doc.objects)).toBe(Object.prototype);
  expect(Object.keys(doc.objects).sort()).toEqual([...doc.order].sort());
  for (const obj of Object.values(doc.objects)) {
    if (obj.type === "image") expect(obj.src).toMatch(PICTURE_DATA);
    if ("link" in obj && obj.link !== undefined) expect(obj.link).toMatch(/^(https?|mailto):/i);
    // A line's ends are only ever joined to another object on the board that has an edge.
    if (obj.type === "shape") {
      for (const end of [obj.from, obj.to]) {
        if (end === undefined) continue;
        const target = Object.hasOwn(doc.objects, end) ? doc.objects[end] : undefined;
        expect(target).toBeDefined();
        expect(end).not.toBe(obj.id);
        expect(target!.type === "shape" && (target!.kind === "line" || target!.kind === "arrow")).toBe(false);
      }
    }
  }
}

/** Replaces the value at a path inside a JSON tree (a copy), or adds the key if it's missing. */
function replaceAt(tree: JsonValue, path: readonly (string | number)[], value: JsonValue): JsonValue {
  if (path.length === 0) return value;
  const head = path[0] as string | number;
  const rest = path.slice(1);
  if (Array.isArray(tree)) {
    const copy = [...tree];
    const i = Number(head) % Math.max(copy.length, 1);
    copy[i] = replaceAt(copy[i] ?? null, rest, value);
    return copy;
  }
  if (tree !== null && typeof tree === "object") {
    const copy: { [key: string]: JsonValue | undefined } = { ...tree };
    Object.defineProperty(copy, String(head), {
      value: replaceAt(tree[head] ?? null, rest, value),
      enumerable: true,
      writable: true,
      configurable: true,
    });
    return copy;
  }
  return value;
}

/** Every path to a value in a JSON tree, so mutations can land anywhere. */
function pathsOf(tree: JsonValue, prefix: (string | number)[] = []): (string | number)[][] {
  const here = [prefix];
  if (Array.isArray(tree)) return here.concat(...tree.map((v, i) => pathsOf(v, [...prefix, i])));
  if (tree !== null && typeof tree === "object") {
    return here.concat(...Object.entries(tree).map(([k, v]) => pathsOf(v ?? null, [...prefix, k])));
  }
  return here;
}

// Values a hostile or broken file might hold: odd numbers, prototype keys, script links, huge and empty things.
const nasty = fc.oneof(
  fc.jsonValue({ maxDepth: 3 }),
  fc.constantFrom<JsonValue>(
    "__proto__",
    "constructor",
    "javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "https://example.com/picture.png",
    "",
    -1,
    0,
    1e308,
    -0,
    [],
    {},
    { __proto__: null } as unknown as JsonValue,
  ),
);

describe("validateDocument, fuzzed", () => {
  it("the sample document is valid to start with", () => {
    expectClean(validateDocument(JSON.parse(JSON.stringify(sampleDocument()))));
  });

  it("any JSON value is either a clean document or a DocumentFormatError", () => {
    fc.assert(
      fc.property(fc.jsonValue(), (value) => {
        const doc = check(value);
        if (doc) expectClean(doc);
      }),
      { numRuns: RUNS },
    );
  });

  it("documents with arbitrary objects are either clean or a DocumentFormatError", () => {
    const anyObjects = fc.dictionary(fc.oneof(fc.string(), fc.constantFrom("__proto__", "constructor")), nasty, {
      maxKeys: 6,
    });
    fc.assert(
      fc.property(anyObjects, fc.boolean(), (objects, shuffle) => {
        const order = Object.keys(objects);
        if (shuffle) order.reverse();
        const doc = check({ schemaVersion: 1, objects, order });
        if (doc) expectClean(doc);
      }),
      { numRuns: RUNS },
    );
  });

  it("a valid document with any one value changed is either clean or a DocumentFormatError", () => {
    const base = JSON.parse(JSON.stringify(sampleDocument())) as JsonValue;
    const paths = pathsOf(base);
    fc.assert(
      fc.property(fc.constantFrom(...paths), nasty, (path, value) => {
        const doc = check(replaceAt(base, path, value));
        if (doc) expectClean(doc);
      }),
      { numRuns: RUNS * 4 },
    );
  });

  it("a valid document with several values changed is either clean or a DocumentFormatError", () => {
    const base = JSON.parse(JSON.stringify(sampleDocument())) as JsonValue;
    const paths = pathsOf(base);
    const change = fc.tuple(fc.constantFrom(...paths), nasty);
    fc.assert(
      fc.property(fc.array(change, { minLength: 2, maxLength: 6 }), (changes) => {
        const mutated = changes.reduce((tree, [path, value]) => replaceAt(tree, path, value), base);
        const doc = check(mutated);
        if (doc) expectClean(doc);
      }),
      { numRuns: RUNS * 2 },
    );
  });

  it("any text opened as a file is either a clean document or a DocumentFormatError", () => {
    const valid = serializeDocument(sampleDocument());
    const text = fc.oneof(
      fc.string(),
      // Cut a real file short, or splice junk into it.
      fc.nat({ max: valid.length }).map((n) => valid.slice(0, n)),
      fc.tuple(fc.nat({ max: valid.length }), fc.string()).map(([n, s]) => valid.slice(0, n) + s + valid.slice(n)),
    );
    fc.assert(
      fc.property(text, (t) => {
        try {
          expectClean(parseDocumentFile(t));
        } catch (error) {
          if (!(error instanceof DocumentFormatError)) throw error;
        }
      }),
      { numRuns: RUNS },
    );
  });

  it("an object called __proto__ is kept as an object, not a prototype", () => {
    const text = createText({ text: "hi", position: { x: 0, y: 0 }, id: "__proto__" });
    const file = `{"schemaVersion":1,"order":["__proto__"],"objects":{"__proto__":${JSON.stringify(text)}}}`;
    const doc = check(JSON.parse(file));
    if (doc) expectClean(doc);
    expect(({} as Record<string, unknown>).text).toBeUndefined();
  });
});
