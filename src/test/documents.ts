/**
 * Documents for tests: one valid object of every type (the fuzz test's
 * samples), and a fast-check arbitrary of random valid documents.
 */
import fc from "fast-check";
import { generateNKeysBetween } from "fractional-indexing";
import { boxFor, createGridMath, spanFor } from "../doc/gridMath";
import {
  createEquation,
  createNote,
  createGlossaryCard,
  createSystem,
  createFrame,
  createTable,
  createTiles,
  createXBox,
  createCalculator,
  createFreehand,
  createGeometry,
  createGraph,
  createPicture,
  createShape,
  createText,
} from "../doc/factories";
import type {
  DocObject,
  Figure,
  FigureMarks,
  GeoPoint,
  Graph,
  NumberLinePiece,
  ObjectStyle,
  Page,
  Point,
  WorkspaceDocument,
} from "../doc/types";
import { NOTE_COLORS } from "../doc/types";
import { validateDocument } from "../doc/validate";

/** One valid object of every type. */
export function sampleObjects(): DocObject[] {
  const at = { x: 10, y: 20 };
  return [
    { ...createText({ text: "Solve for x", position: at, id: "t" }), link: "https://example.com/" },
    createShape({ kind: "rectangle", position: at, size: { width: 40, height: 30 }, id: "s" }),
    createShape({
      kind: "arrow",
      position: at,
      points: [
        { x: 0, y: 0 },
        { x: 30, y: 10 },
      ],
      id: "a",
    }),
    // A line joined at both ends (from the rectangle to the text), so the fuzz tests change what it's joined to.
    {
      ...createShape({
        kind: "line",
        position: at,
        points: [
          { x: 0, y: 0 },
          { x: 20, y: 0 },
        ],
        id: "j",
      }),
      from: "s",
      to: "t",
    },
    createFreehand({
      position: at,
      points: [
        { x: 0, y: 0 },
        { x: 1, y: 2 },
      ],
      id: "f",
    }),
    createEquation({ latex: "2x+3=7", position: at, id: "e" }),
    createGraph({ position: at, functions: ["y=2x+1"], id: "g" }),
    createGeometry({ position: at, id: "geo" }),
    createPicture({ position: at, src: "data:image/png;base64,AAAA", size: { width: 5, height: 5 }, id: "p" }),
    createFrame({ position: at, size: { width: 200, height: 200 }, id: "fr" }),
  ];
}

/** A document of the sample objects, in that order. */
export function sampleDocument(): WorkspaceDocument {
  return documentOf(sampleObjects());
}

/** A document holding `objects`, bottom first. */
export function documentOf(objects: readonly DocObject[]): WorkspaceDocument {
  return {
    schemaVersion: 1,
    objects: Object.fromEntries(objects.map((o) => [o.id, o])),
    order: objects.map((o) => o.id),
  };
}

// Numbers as a board holds them: whole, fractional, large, and -0.
const num = fc.oneof(
  fc.integer({ min: -2000, max: 2000 }),
  fc.double({ min: -1e6, max: 1e6, noNaN: true }),
  fc.constant(-0),
);
const positive = fc.oneof(fc.integer({ min: 1, max: 2000 }), fc.double({ min: 0.5, max: 1e4, noNaN: true }));
const point: fc.Arbitrary<Point> = fc.record({ x: num, y: num });
const size = fc.record({ width: positive, height: positive });
const text = fc.string({ maxLength: 16, unit: "grapheme" });
const color = fc.constantFrom("#1e1e1e", "#e03131", "#1971c2", "#2f9e44", "#abc", "#12345678");
const style: fc.Arbitrary<ObjectStyle> = fc.record({
  stroke: color,
  fill: fc.option(color, { nil: null }),
  strokeWidth: fc.constantFrom(1, 2, 4, 0.5),
});
const link = fc.option(fc.constantFrom("https://example.com/", "https://example.org/a?b=1#c", "mailto:a@example.com"), {
  nil: undefined,
});
const latex = fc.constantFrom("y=2x+1", "y=x^2", "y=mx+b", "x>3", "2x+3=7", "\\frac{1}{2}", "");
const picture = fc.constantFrom(
  "data:image/png;base64,AAAA",
  "data:image/svg+xml,%3Csvg%3E%3C/svg%3E",
  `data:image/jpeg;base64,${"QUJD".repeat(500)}`,
);
const pieceId = fc.stringMatching(/^[A-Za-z0-9_-]{1,12}$/);

/** Fields every object has; `id` is given. */
const common = fc.record({ position: point, label: text, style, link, rotation: fc.constantFrom(0, 0, 45, -90.5) });
type Common = typeof common extends fc.Arbitrary<infer T> ? T : never;

function withCommon<T extends DocObject>(obj: T, c: Common): T {
  return { ...obj, rotation: c.rotation, style: c.style, ...(c.link ? { link: c.link } : {}) };
}

const pointList = (min: number) => fc.array(point, { minLength: min, maxLength: 8 });

const numberLinePiece: fc.Arbitrary<NumberLinePiece> = fc.oneof(
  fc.record({ id: pieceId, kind: fc.constant("point" as const), at: num, open: fc.boolean(), color }),
  fc
    .record({ id: pieceId, from: num, to: num, fromOpen: fc.boolean(), toOpen: fc.boolean(), color })
    .filter(({ from, to }) => from < to)
    .map((p) => ({ ...p, kind: "segment" as const })),
  fc.record({
    id: pieceId,
    kind: fc.constant("ray" as const),
    at: num,
    open: fc.boolean(),
    toward: fc.constantFrom("left" as const, "right" as const),
    color,
  }),
);

const graphExtras = fc.record({
  plotPoints: fc.array(
    fc.record(
      { id: pieceId, name: text, x: num, y: num, open: fc.boolean(), color, hideName: fc.boolean() },
      { requiredKeys: ["id", "name", "x", "y"] },
    ),
    { maxLength: 4 },
  ),
  plotLines: fc.option(
    fc.array(
      fc
        .record({
          id: pieceId,
          kind: fc.constantFrom("line" as const, "segment" as const),
          a: point,
          b: point,
          dashed: fc.boolean(),
          color,
        })
        .filter(({ a, b }) => a.x !== b.x || a.y !== b.y),
      { maxLength: 3 },
    ),
    { nil: undefined },
  ),
  shadedRegions: fc.option(fc.array(fc.record({ id: pieceId, at: point, color }), { maxLength: 2 }), {
    nil: undefined,
  }),
  numberLinePieces: fc.option(fc.array(numberLinePiece, { maxLength: 3 }), { nil: undefined }),
  lineWidth: fc.option(positive, { nil: undefined }),
});

const marks: fc.Arbitrary<FigureMarks> = fc.record(
  {
    lengths: fc.constantFrom("none" as const, "all" as const, "unknown" as const),
    angles: fc.constantFrom("none" as const, "all" as const, "unknown" as const),
    sideLabels: fc.constant({ "0": { text: "x" }, "1": { hidden: true as const } }),
    angleArcs: fc.constant({ "0": 2 }),
    equalMarks: fc.boolean(),
    letters: fc.boolean(),
    angleSum: fc.constant(true as const),
  },
  { requiredKeys: ["lengths", "angles", "equalMarks", "letters"] },
);

/** A geometry's points (some free, one a midpoint) and figures made of them. */
const geoContent = fc
  .tuple(fc.array(point, { minLength: 3, maxLength: 7 }), fc.boolean(), fc.option(marks, { nil: undefined }), color)
  .map(([at, midpoint, polygonMarks, figureColor]) => {
    const geoPoints: GeoPoint[] = at.map((p, i) => ({
      id: `P${i}`,
      name: String.fromCharCode(65 + i),
      x: p.x,
      y: p.y,
    }));
    if (midpoint) geoPoints.push({ id: "M", name: "M", x: 0, y: 0, rule: { kind: "midpoint", a: "P0", b: "P1" } });
    const figureStyle = { color: figureColor, filled: midpoint, dashed: !midpoint };
    const figures: Figure[] = [
      {
        id: "poly",
        type: "polygon",
        vertexIds: ["P0", "P1", "P2"],
        style: figureStyle,
        ...(polygonMarks ? { marks: polygonMarks } : {}),
      },
      { id: "circ", type: "circle", centerId: "P0", radius: 2.5, style: figureStyle },
      { id: "seg", type: "segment", kind: "ray", aId: "P1", bId: "P2", style: figureStyle },
      { id: "pt", type: "point", pointId: midpoint ? "M" : "P2", style: figureStyle },
    ];
    return { geoPoints, figures };
  });

/** The type each of objectKinds' arbitraries makes, in the same order. */
const KIND_TYPES: readonly DocObject["type"][] = [
  "text",
  "shape",
  "shape",
  "freehand",
  "equation",
  "system",
  "note",
  "glossaryCard",
  "graph",
  "geometry",
  "image",
  "frame",
  "table",
  "tiles",
  "xbox",
  "calculator",
  "gridMath",
];

/** Random objects with this id, one arbitrary per kind (frameId set later). */
function objectKinds(id: string): fc.Arbitrary<DocObject>[] {
  return [
    fc
      .tuple(common, text, fc.constantFrom(16, 28, 40))
      .map(([c, t, fontSize]) =>
        withCommon(createText({ id, text: t, position: c.position, label: c.label, fontSize }), c),
      ),
    fc
      .tuple(common, fc.constantFrom("rectangle" as const, "ellipse" as const, "diamond" as const), size, text)
      .map(([c, kind, s, t]) =>
        withCommon(createShape({ id, kind, position: c.position, size: s, text: t, label: c.label }), c),
      ),
    fc
      .tuple(common, fc.constantFrom("line" as const, "arrow" as const), pointList(2), text)
      .map(([c, kind, points, t]) =>
        withCommon(createShape({ id, kind, position: c.position, points, text: t, label: c.label }), c),
      ),
    fc
      .tuple(common, pointList(1))
      .map(([c, points]) => withCommon(createFreehand({ id, position: c.position, points, label: c.label }), c)),
    fc.tuple(common, latex, fc.boolean(), fc.integer({ min: 0, max: 5 })).map(([c, l, solving, hintsUsed]) => ({
      ...withCommon(createEquation({ id, latex: l, position: c.position, label: c.label }), c),
      ...(solving
        ? { solving: { variable: "x", steps: [{ id: "s1", latex: "2x=4" }], ...(hintsUsed ? { hintsUsed } : {}) } }
        : {}),
    })),
    fc
      .tuple(common, fc.array(latex, { minLength: 1, maxLength: 4 }), fc.constantFrom(20, 28, 40))
      .map(([c, rows, fontSize]) => ({
        ...withCommon(createSystem({ id, functions: rows, position: c.position, label: c.label, fontSize }), c),
        // Ids from the position, so a run's systems are always the same.
        rows: rows.map((l, i) => ({ id: `r${i}`, latex: l })),
      })),
    fc
      .tuple(common, text, size, fc.constantFrom(...NOTE_COLORS))
      .map(([c, t, s, noteColor]) =>
        withCommon(createNote({ id, text: t, position: c.position, label: c.label, size: s, color: noteColor }), c),
      ),
    fc
      .tuple(
        common,
        fc.constantFrom("slope", "like terms", "vertex", "not in the glossary"),
        fc.integer({ min: 14, max: 48 }),
      )
      .map(([c, term, fontSize]) =>
        withCommon(createGlossaryCard({ id, term, position: c.position, label: c.label, fontSize }), c),
      ),
    fc
      .tuple(common, fc.subarray(["y=2x+1", "y=x^2", "y=mx+b", "x>3"], { maxLength: 3 }), graphExtras)
      .map(([c, functions, extras]) => {
        const graph = createGraph({ id, position: c.position, functions, label: c.label });
        return withCommon({ ...graph, ...extras } as Graph, c);
      }),
    fc
      .tuple(common, geoContent, fc.constantFrom("blank" as const, "dots" as const, "grid" as const), fc.boolean())
      .map(([c, content, background, wholeSides]) => ({
        ...withCommon(createGeometry({ id, position: c.position, label: c.label, background }), c),
        ...content,
        ...(wholeSides ? { wholeSides: true, lengthUnit: "cm" as const, textSize: 24 } : {}),
      })),
    fc
      .tuple(common, picture, size, text)
      .map(([c, src, s, alt]) =>
        withCommon(createPicture({ id, position: c.position, src, size: s, alt, label: c.label }), c),
      ),
    fc.tuple(common, size).map(([c, s]) => ({
      ...withCommon(createFrame({ id, position: c.position, size: s, label: c.label }), c),
      rotation: 0,
    })),
    fc
      .tuple(
        common,
        fc.integer({ min: 1, max: 4 }),
        fc.integer({ min: 1, max: 3 }),
        fc.array(text, { maxLength: 12 }),
        fc.boolean(),
      )
      .map(([c, rows, columns, words, across]) => {
        const cells = Array.from({ length: rows }, (_, r) =>
          Array.from({ length: columns }, (_, col) => words[r * columns + col] ?? ""),
        );
        const table = withCommon(createTable({ id, position: c.position, cells, label: c.label }), c);
        // Some tables have their variables across (item 57): the document must keep and converge on that.
        return across && table.type === "table" ? { ...table, layout: "across" as const } : table;
      }),
    fc
      .tuple(
        common,
        fc.array(fc.integer({ min: 0, max: 6 }), { minLength: 6, maxLength: 6 }),
        fc.constantFrom(20, 28, 40),
        fc.option(fc.array(fc.integer({ min: 0, max: 6 }), { minLength: 6, maxLength: 6 }), { nil: undefined }),
        fc.boolean(),
      )
      .map(([c, [one, negOne, x, negX, xx, negXx], unit, right, linked]) =>
        withCommon(
          createTiles({
            id,
            position: c.position,
            label: c.label,
            unit,
            counts: { one, negOne, x, negX, xx, negXx },
            ...(right
              ? {
                  right: {
                    one: right[0],
                    negOne: right[1],
                    x: right[2],
                    negX: right[3],
                    xx: right[4],
                    negXx: right[5],
                  },
                  ...(linked ? { equation: "some-equation" } : {}),
                }
              : {}),
          }),
          c,
        ),
      ),
    fc
      .tuple(
        common,
        fc.integer({ min: 1, max: 9 }),
        fc.integer({ min: -9, max: 9 }),
        fc.integer({ min: -9, max: 9 }),
        fc.record(
          { top: fc.integer({ min: -50, max: 50 }), left: fc.integer({ min: -9, max: 9 }) },
          { requiredKeys: [] },
        ),
      )
      .map(([c, a, b, cc, entries]) =>
        withCommon(createXBox({ id, position: c.position, label: c.label, a, b, c: cc, entries }), c),
      ),
    fc
      .tuple(
        common,
        fc.constantFrom<"degrees" | "radians">("degrees", "radians"),
        fc.array(fc.record({ expr: fc.string({ maxLength: 20 }), result: fc.string({ maxLength: 12 }) }), {
          maxLength: 6,
        }),
        fc.string({ maxLength: 30 }),
      )
      .map(([c, angle, lines, input]) =>
        withCommon(createCalculator({ id, position: c.position, label: c.label, angle, lines, input }), c),
      ),
    // Grid math: rows and boxes with ids from their places, so a run's blocks are always the same.
    fc
      .tuple(
        common,
        fc.constantFrom(20, 28, 36),
        fc.array(
          fc.array(
            fc.tuple(
              fc.constantFrom("math" as const, "sign" as const, "text" as const),
              fc.constantFrom("2x", "+", "-125x^2", "\\frac{1}{2}", "check", ""),
            ),
            { minLength: 1, maxLength: 5 },
          ),
          { minLength: 1, maxLength: 4 },
        ),
      )
      .map(([c, fontSize, rows]) => {
        const box = boxFor(fontSize);
        const keys = generateNKeysBetween(null, null, rows.length);
        const gridRows = rows.map((cells, r) => ({
          id: `row${r}`,
          key: keys[r]!,
          cells: cells.map(([kind, content], i) => {
            const cell = { id: `r${r}c${i}`, kind, content, span: 1 };
            return { ...cell, span: spanFor(cell, box) };
          }),
        }));
        return withCommon(createGridMath({ id, position: c.position, label: c.label, box, rows: gridRows }), c);
      }),
  ];
}

/**
 * One random object with this id, of any type or of `type`, in no frame. Not
 * yet in the clean form validateObject makes (derived sizes and constructed
 * points aren't worked out).
 */
export function anyObject(id: string, type?: DocObject["type"]): fc.Arbitrary<DocObject> {
  const kinds = objectKinds(id);
  return fc.oneof(...(type ? kinds.filter((_, i) => KIND_TYPES[i] === type) : kinds));
}

/**
 * Random valid documents: every object type, random positions, labels,
 * styles and order, objects in frames (some of them missing). Each is what
 * validateDocument makes of it, so it's in the clean form the app holds.
 */
/** Page ids the generated boards use (and an id no board has, "ghost", for an object whose page is gone). */
const PAGE_IDS = ["page-1", "pa", "pb", "pc"] as const;

/** A board's pages: none (the default page), or one to three of PAGE_IDS in some order, some named. */
export function somePages(): fc.Arbitrary<Page[] | undefined> {
  return fc.option(
    fc
      .uniqueArray(fc.constantFrom(...PAGE_IDS), { minLength: 1, maxLength: 3 })
      .chain((ids) =>
        fc.tuple(...ids.map((id) => fc.stringMatching(/^[A-Za-z0-9 ]{0,12}$/).map((name): Page => ({ id, name })))),
      ),
    { nil: undefined },
  );
}

export function validDocument(maxObjects = 12): fc.Arbitrary<WorkspaceDocument> {
  return fc
    .uniqueArray(pieceId, { maxLength: maxObjects })
    .chain((ids) =>
      fc.tuple(
        fc.tuple(...ids.map((id) => anyObject(id))),
        fc.array(fc.nat(), { minLength: ids.length, maxLength: ids.length }),
        fc.shuffledSubarray(ids, { minLength: ids.length, maxLength: ids.length }),
        fc.array(fc.nat(), { minLength: ids.length, maxLength: ids.length }),
        somePages(),
      ),
    )
    .map(([objects, frameChoice, order, pageChoice, pages]) => {
      const frames = objects.filter((o) => o.type === "frame").map((o) => o.id);
      const choices = [...frames, "no-such-frame"];
      const placed = objects.map((o, i) => {
        const pick = frameChoice[i]! % (choices.length + 1);
        if (o.type === "frame" || pick === choices.length) return o;
        return { ...o, frameId: choices[pick]! };
      });
      // Each object on one of the pages, on none (the default page), or on one no board has.
      const paged = placed.map((o, i) => {
        const at = pageChoice[i]! % (PAGE_IDS.length + 2);
        return at === PAGE_IDS.length ? o : { ...o, page: at === PAGE_IDS.length + 1 ? "ghost" : PAGE_IDS[at]! };
      });
      return validateDocument({ ...documentOf(paged), order, ...(pages ? { pages } : {}) });
    });
}
