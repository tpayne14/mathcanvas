import { describe, expect, it } from "vitest";
import { DETAILS_SECTION_ORDER, detailsSectionsFor } from "./sections";
import type { DocObject } from "../../doc/types";
import { DEFAULT_SETTINGS, migrateSettings } from "../../settings/settings";

const of = (type: string, extra: object = {}) => ({ type, ...extra }) as unknown as DocObject;

describe("Details sections (Track Q, Q6)", () => {
  const everything = {
    hasWords: true,
    hasSound: true,
    linked: "linked to a table",
    hasDoc: true,
  };
  const kinds = [
    "text",
    "note",
    "shape",
    "freehand",
    "equation",
    "system",
    "graph",
    "geometry",
    "image",
    "frame",
    "table",
    "xbox",
    "calculator",
    "tiles",
    "gridMath",
    "glossaryCard",
  ];
  it.each(kinds)("a %s gets its sections in the one order, with Position last", (type) => {
    const got = detailsSectionsFor(of(type), everything);
    const order = got.map((id) => DETAILS_SECTION_ORDER.indexOf(id));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(got.at(-1)).toBe("position");
  });
  it("leaves out sections that don't apply instead of moving them", () => {
    expect(detailsSectionsFor(of("equation"), { hasWords: false })).toEqual(["content", "look", "listen", "position"]);
    expect(detailsSectionsFor(of("equation"), { hasWords: true })).toEqual([
      "content",
      "look",
      "words",
      "listen",
      "position",
    ]);
    expect(detailsSectionsFor(of("graph"), { hasSound: true, linked: "x" })).toEqual([
      "content",
      "look",
      "listen",
      "links",
      "position",
    ]);
    expect(detailsSectionsFor(of("image"))).toEqual(["content", "links", "position"]);
    expect(detailsSectionsFor(of("text"))).toEqual(["content", "look", "links", "position"]);
  });
});

describe("Details sections remembered", () => {
  it("starts with none chosen", () => {
    expect(DEFAULT_SETTINGS.detailsSections).toEqual({});
  });
  it("keeps what was chosen and drops what isn't true or false", () => {
    expect(migrateSettings({ detailsSections: { Position: true, Words: "yes" } }, 24).detailsSections).toEqual({
      Position: true,
    });
    expect(migrateSettings({ detailsSections: 5 }, 24).detailsSections).toEqual({});
  });
});

describe("Details uses no native select or checkbox", () => {
  const sources = {
    ...import.meta.glob("../Inspector.tsx", { query: "?raw", import: "default", eager: true }),
    ...import.meta.glob("./*.tsx", { query: "?raw", import: "default", eager: true }),
  } as Record<string, string>;
  const files = Object.entries(sources).filter(([name]) => !name.includes(".test."));
  it("looks at the Inspector and every file in inspector/", () => {
    expect(files.length).toBeGreaterThan(10);
  });
  it.each(files)("%s", (_name, text) => {
    expect(text).not.toMatch(/<select\b/);
    expect(text).not.toMatch(/type="checkbox"/);
    expect(text).not.toMatch(/\bSelectField\b/);
  });
});
