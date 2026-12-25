import { isStickerKind, STICKER_MAX_SIZE, STICKER_MIN_SIZE } from "./stickers";
import { isClientId } from "../../shared/boards";
import { withValidLinks } from "./connections";
import { isSystemLatex, rowsOf } from "../math/systemRows";
import { DEFAULT_TILE_UNIT } from "./tiles";
import { defaultMatSize, migrateTiles } from "./tilePieces";
import { DEFAULT_CALCULATOR_UNIT, CALCULATOR_MAX_LINES } from "./calculator";
import { CALCULATOR_MAX_INPUT } from "../math/calculate";
import { DEFAULT_XBOX_UNIT } from "./xbox";
import { boxFor, DEFAULT_GRID_MATH_FONT_SIZE } from "./gridMath";
import { generateKeyBetween } from "fractional-indexing";
import {
  DEFAULT_EQUATION_FONT_SIZE,
  DEFAULT_FONT_SIZE,
  DEFAULT_NOTE_FONT_SIZE,
  DEFAULT_STYLE,
  DEFAULT_TABLE_FONT_SIZE,
} from "./factories";
import { sizeOfPoints } from "./geometry";
import {
  BOX_KINDS,
  CIRCLE_MEASURES,
  type CircleMeasure,
  type CrossingMark,
  LENGTH_UNITS,
  LINE_KINDS,
  MAX_HAND_MARKS,
  POLYGON_MAX,
  POLYGON_MIN,
  type DocObject,
  type Figure,
  type FigureConstraint,
  type FigureMarks,
  type FigureStyle,
  type LabelOverride,
  type LabelsShown,
  type LengthUnit,
  type PointRule,
  type TriangleCenter,
  TRIANGLE_CENTERS,
  type GeoBackground,
  type GraphLabelPlace,
  type GraphLabelSide,
  type GeoPoint,
  type GraphDisplay,
  type GraphLine,
  type GraphPoint,
  type GraphRegion,
  type NumberLinePiece,
  type ObjectStyle,
  type Page,
  PAGE_NAME_MAX,
  PAGES_MAX,
  type Point,
  type ShapeKind,
  type Size,
  type Solving,
  type Viewport,
  type WorkspaceDocument,
  TABLE_MAX_COLUMNS,
  TILES_MAX,
  TILE_KINDS,
  TILE_PIECES_MAX,
  type TilePiece,
  XBOX_MAX,
  withoutGraphLink,
  withPages,
  TABLE_MAX_ROWS,
  MAX_HINTS_USED,
  SYSTEM_FUNCTIONS_MAX,
  NOTE_COLORS,
  NOTE_DEFAULT_SIZE,
  GLOSSARY_CARD_DEFAULT_FONT_SIZE,
  GLOSSARY_CARD_DEFAULT_WIDTH,
  GLOSSARY_CARD_MAX_WIDTH,
  GLOSSARY_CARD_MIN_WIDTH,
  type NoteColor,
  GRID_CELL_KINDS,
  GRID_MATH_MAX_CELLS,
  GRID_MATH_MAX_CONTENT,
  GRID_MATH_MAX_ROWS,
  GRID_MATH_MAX_SPAN,
  type GridCell,
  type GridRow,
  QUESTION_MIN_SIZE,
} from "./types";
import { canLink, webLink } from "./links";
import { constraintFits, isConstraintKind } from "../math/geoConstraints";
import { resolvePoints } from "../math/geoEdits";

export class DocumentFormatError extends Error {
  override name = "DocumentFormatError";
}

type Json = Record<string, unknown>;

function fail(path: string, problem: string): never {
  throw new DocumentFormatError(`${path} ${problem}`);
}

/** A value for an error message. Never throws, whatever the file held. */
function shown(value: unknown): string {
  try {
    return JSON.stringify(value) ?? typeof value;
  } catch {
    return typeof value;
  }
}

function isRecord(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function record(value: unknown, path: string): Json {
  if (!isRecord(value)) fail(path, "should be an object.");
  return value;
}

function finite(value: unknown, path: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) fail(path, "should be a number.");
  return value;
}

function string(value: unknown, path: string): string {
  if (typeof value !== "string") fail(path, "should be text.");
  return value;
}

function point(value: unknown, path: string): Point {
  const p = record(value, path);
  return { x: finite(p.x, `${path}.x`), y: finite(p.y, `${path}.y`) };
}

function size(value: unknown, path: string): Size {
  const s = record(value, path);
  const width = finite(s.width, `${path}.width`);
  const height = finite(s.height, `${path}.height`);
  if (width < 0 || height < 0) fail(path, "can't be negative.");
  return { width, height };
}

function points(value: unknown, path: string): Point[] {
  if (!Array.isArray(value)) fail(path, "should be a list of points.");
  return value.map((p, i) => point(p, `${path}[${i}]`));
}

function list<T>(value: unknown, path: string, item: (value: unknown, path: string) => T): T[] {
  if (!Array.isArray(value)) fail(path, "should be a list.");
  return value.map((v, i) => item(v, `${path}[${i}]`));
}

function solving(value: unknown, path: string): Solving {
  const v = record(value, path);
  const variable = string(v.variable, `${path}.variable`);
  // One letter, or "system": a system of two equations is solved for both.
  if (!/^(?:[a-zA-Z]|system)$/.test(variable)) fail(`${path}.variable`, "should be one letter.");
  const hintsUsed = v.hintsUsed === undefined ? undefined : finite(v.hintsUsed, `${path}.hintsUsed`);
  if (hintsUsed !== undefined && (!Number.isInteger(hintsUsed) || hintsUsed < 0 || hintsUsed > MAX_HINTS_USED))
    fail(`${path}.hintsUsed`, `should be a whole number from 0 to ${MAX_HINTS_USED}.`);
  return {
    variable,
    steps: list(v.steps, `${path}.steps`, (s, p) => {
      const step = record(s, p);
      return { id: string(step.id, `${p}.id`), latex: string(step.latex, `${p}.latex`) };
    }),
    ...(hintsUsed ? { hintsUsed } : {}),
  };
}

function viewport(value: unknown, path: string): Viewport {
  const v = record(value, path);
  const result = {
    xMin: finite(v.xMin, `${path}.xMin`),
    xMax: finite(v.xMax, `${path}.xMax`),
    yMin: finite(v.yMin, `${path}.yMin`),
    yMax: finite(v.yMax, `${path}.yMax`),
  };
  if (result.xMin >= result.xMax || result.yMin >= result.yMax)
    fail(path, "needs each minimum smaller than its maximum.");
  return result;
}

function positive(value: unknown, path: string): number {
  const n = finite(value, path);
  if (n <= 0) fail(path, "should be more than 0.");
  return n;
}

function graphDisplay(value: unknown, path: string): GraphDisplay {
  if (value !== "plane" && value !== "numberLine") fail(path, 'should be "plane" or "numberLine".');
  return value;
}

function color(value: unknown, path: string): string {
  const c = string(value, path);
  if (!/^#[0-9a-f]{3,8}$/i.test(c)) fail(path, "should be a color like #1e1e1e.");
  return c;
}

function flag(value: unknown, path: string): boolean {
  if (typeof value !== "boolean") fail(path, "should be true or false.");
  return value;
}

function plotPoint(value: unknown, p: string): GraphPoint {
  const gp = record(value, p);
  return {
    id: string(gp.id, `${p}.id`),
    name: string(gp.name, `${p}.name`),
    x: finite(gp.x, `${p}.x`),
    y: finite(gp.y, `${p}.y`),
    ...(gp.open === undefined ? {} : { open: flag(gp.open, `${p}.open`) }),
    ...(gp.color === undefined ? {} : { color: color(gp.color, `${p}.color`) }),
    ...(gp.hideName === undefined ? {} : { hideName: flag(gp.hideName, `${p}.hideName`) }),
  };
}

function plotLine(value: unknown, p: string): GraphLine {
  const l = record(value, p);
  if (l.kind !== "line" && l.kind !== "segment") fail(`${p}.kind`, 'should be "line" or "segment".');
  const a = point(l.a, `${p}.a`);
  const b = point(l.b, `${p}.b`);
  if (a.x === b.x && a.y === b.y) fail(p, "needs two different points.");
  return {
    id: string(l.id, `${p}.id`),
    kind: l.kind,
    a,
    b,
    dashed: flag(l.dashed, `${p}.dashed`),
    color: color(l.color, `${p}.color`),
    ...(l.aOpen === undefined ? {} : { aOpen: flag(l.aOpen, `${p}.aOpen`) }),
    ...(l.bOpen === undefined ? {} : { bOpen: flag(l.bOpen, `${p}.bOpen`) }),
  };
}

function shadedRegion(value: unknown, p: string): GraphRegion {
  const r = record(value, p);
  return { id: string(r.id, `${p}.id`), at: point(r.at, `${p}.at`), color: color(r.color, `${p}.color`) };
}

function labelPlaces(value: unknown, path: string): Record<string, GraphLabelPlace> {
  const places: Record<string, GraphLabelPlace> = {};
  for (const [id, raw] of Object.entries(record(value, path))) {
    const place = record(raw, `${path}.${id}`);
    const side = place.side;
    if (side !== "top" && side !== "right" && side !== "bottom" && side !== "left")
      fail(`${path}.${id}.side`, 'should be "top", "right", "bottom" or "left".');
    const t = finite(place.t, `${path}.${id}.t`);
    if (t < 0 || t > 1) fail(`${path}.${id}.t`, "should be from 0 to 1.");
    places[id] = { side: side as GraphLabelSide, t };
  }
  return places;
}

function numberLinePiece(value: unknown, p: string): NumberLinePiece {
  const n = record(value, p);
  const id = string(n.id, `${p}.id`);
  const shade = color(n.color, `${p}.color`);
  switch (n.kind) {
    case "point":
      return { id, kind: "point", at: finite(n.at, `${p}.at`), open: flag(n.open, `${p}.open`), color: shade };
    case "segment": {
      const from = finite(n.from, `${p}.from`);
      const to = finite(n.to, `${p}.to`);
      if (!(from < to)) fail(p, "needs from smaller than to.");
      return {
        id,
        kind: "segment",
        from,
        to,
        fromOpen: flag(n.fromOpen, `${p}.fromOpen`),
        toOpen: flag(n.toOpen, `${p}.toOpen`),
        color: shade,
      };
    }
    case "ray":
      if (n.toward !== "left" && n.toward !== "right") fail(`${p}.toward`, 'should be "left" or "right".');
      return {
        id,
        kind: "ray",
        at: finite(n.at, `${p}.at`),
        open: flag(n.open, `${p}.open`),
        toward: n.toward,
        color: shade,
      };
    default:
      fail(`${p}.kind`, 'should be "point", "segment" or "ray".');
  }
}

function geoBackground(value: unknown, path: string): GeoBackground {
  if (value !== "blank" && value !== "dots" && value !== "grid") fail(path, 'should be "blank", "dots" or "grid".');
  return value;
}

/**
 * How a constructed point follows others. One that isn't understood is dropped
 * (the point stays, free) rather than turning the board away; one naming a
 * point the geometry doesn't have is dropped when the geometry is resolved.
 */
function pointRule(value: unknown): PointRule | undefined {
  if (value === null || typeof value !== "object") return undefined;
  const r = value as Record<string, unknown>;
  const ids = (...keys: string[]) => keys.every((k) => typeof r[k] === "string");
  switch (r.kind) {
    case "midpoint":
      return ids("a", "b") ? { kind: "midpoint", a: r.a as string, b: r.b as string } : undefined;
    case "perpendicular":
    case "parallel":
      return ids("through", "a", "b")
        ? { kind: r.kind, through: r.through as string, a: r.a as string, b: r.b as string }
        : undefined;
    case "bisector":
      return ids("vertex", "a", "c")
        ? {
            kind: "bisector",
            vertex: r.vertex as string,
            a: r.a as string,
            c: r.c as string,
            ...(r.reflex === true ? { reflex: true } : {}),
          }
        : undefined;
    case "center":
      return ids("a", "b", "c") && (TRIANGLE_CENTERS as readonly unknown[]).includes(r.which)
        ? { kind: "center", which: r.which as TriangleCenter, a: r.a as string, b: r.b as string, c: r.c as string }
        : undefined;
    case "foot":
      return ids("from", "a", "b")
        ? { kind: "foot", from: r.from as string, a: r.a as string, b: r.b as string }
        : undefined;
    case "square":
      return ids("a", "b") && (r.at === "a" || r.at === "b") && (r.turn === 1 || r.turn === -1)
        ? { kind: "square", a: r.a as string, b: r.b as string, at: r.at, turn: r.turn }
        : undefined;
    default:
      return undefined;
  }
}

function geoPoint(value: unknown, p: string): GeoPoint {
  const g = record(value, p);
  const rule = pointRule(g.rule);
  return {
    ...(rule ? { rule } : {}),
    id: string(g.id, `${p}.id`),
    name: string(g.name, `${p}.name`),
    x: finite(g.x, `${p}.x`),
    y: finite(g.y, `${p}.y`),
  };
}

function figureStyle(value: unknown, p: string): FigureStyle {
  const s = record(value, p);
  return {
    color: color(s.color, `${p}.color`),
    filled: s.filled === undefined ? false : flag(s.filled, `${p}.filled`),
    dashed: s.dashed === undefined ? false : flag(s.dashed, `${p}.dashed`),
  };
}

function labelsShown(value: unknown, path: string): LabelsShown {
  if (value !== "none" && value !== "all" && value !== "unknown") fail(path, 'should be "none", "all" or "unknown".');
  return value;
}

/** Each measurement's own setting, by side or corner index; ones past the polygon's last are dropped. */
function labelOverrides(value: unknown, path: string, count: number): Record<string, LabelOverride> {
  const r = record(value, path);
  const out: Record<string, LabelOverride> = {};
  for (const [key, v] of Object.entries(r)) {
    const index = Number(key);
    if (!Number.isInteger(index) || index < 0 || index >= count) continue;
    const o = record(v, `${path}["${key}"]`);
    if (o.hidden === true) out[key] = { hidden: true };
    else out[key] = { text: string(o.text, `${path}["${key}"].text`) };
  }
  return out;
}

/** Arcs (or ticks) chosen by hand, by corner (or side) index: whole numbers 0 to MAX_HAND_MARKS; others are dropped. */
function handMarks(value: unknown, path: string, count: number): Record<string, number> {
  const r = record(value, path);
  const out: Record<string, number> = {};
  for (const [key, v] of Object.entries(r)) {
    const index = Number(key);
    if (!Number.isInteger(index) || index < 0 || index >= count) continue;
    if (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= MAX_HAND_MARKS) out[key] = v;
  }
  return out;
}

/** What's shown where lines cross: each mark kept if it shows something; anything else is dropped. */
function crossingMarks(value: unknown, path: string): Record<string, CrossingMark> {
  const r = record(value, path);
  const out: Record<string, CrossingMark> = {};
  for (const [key, v] of Object.entries(r)) {
    if (!/^[al]:/.test(key) || key.length > 300 || typeof v !== "object" || v === null) continue;
    const m = v as Json;
    const text = typeof m.text === "string" && m.text.trim() ? m.text.trim().slice(0, 40) : undefined;
    const marks =
      typeof m.marks === "number" && Number.isInteger(m.marks) && m.marks >= 0 && m.marks <= MAX_HAND_MARKS
        ? m.marks
        : undefined;
    const mark: CrossingMark = {
      ...(m.value === true && !text ? { value: true as const } : {}),
      ...(text ? { text } : {}),
      ...(marks === undefined ? {} : { marks }),
    };
    if (Object.keys(mark).length) out[key] = mark;
  }
  return out;
}

function figureMarks(value: unknown, path: string, corners: number): FigureMarks {
  const m = record(value, path);
  const sideLabels = m.sideLabels === undefined ? {} : labelOverrides(m.sideLabels, `${path}.sideLabels`, corners);
  const angleLabels = m.angleLabels === undefined ? {} : labelOverrides(m.angleLabels, `${path}.angleLabels`, corners);
  const angleArcs = m.angleArcs === undefined ? {} : handMarks(m.angleArcs, `${path}.angleArcs`, corners);
  const sideTicks = m.sideTicks === undefined ? {} : handMarks(m.sideTicks, `${path}.sideTicks`, corners);
  return {
    lengths: labelsShown(m.lengths, `${path}.lengths`),
    angles: labelsShown(m.angles, `${path}.angles`),
    ...(Object.keys(sideLabels).length ? { sideLabels } : {}),
    ...(Object.keys(angleLabels).length ? { angleLabels } : {}),
    ...(Object.keys(angleArcs).length ? { angleArcs } : {}),
    ...(Object.keys(sideTicks).length ? { sideTicks } : {}),
    equalMarks: m.equalMarks === undefined ? true : flag(m.equalMarks, `${path}.equalMarks`),
    letters: m.letters === undefined ? true : flag(m.letters, `${path}.letters`),
    ...(m.angleSum === true ? { angleSum: true } : {}),
    ...(m.areaShown === true ? { areaShown: true } : {}),
  };
}

/**
 * What a polygon is kept as. One that doesn't fit it (a "square" with three
 * corners) or isn't known is dropped, leaving the shape free, rather than
 * turning the whole board away.
 */
function figureConstraint(value: unknown, corners: number): FigureConstraint | undefined {
  if (value === undefined || value === null || typeof value !== "object") return undefined;
  const c = value as Record<string, unknown>;
  if (!isConstraintKind(c.kind)) return undefined;
  const constraint: FigureConstraint = typeof c.at === "number" ? { kind: c.kind, at: c.at } : { kind: c.kind };
  return constraintFits(constraint, corners) ? constraint : undefined;
}

/** A figure, whose points must all be among `known` (the geometry's point ids). */
function figure(value: unknown, p: string, known: ReadonlySet<string>): Figure {
  const f = record(value, p);
  const id = string(f.id, `${p}.id`);
  const style = figureStyle(f.style, `${p}.style`);
  const pointRef = (v: unknown, path: string) => {
    const ref = string(v, path);
    if (!known.has(ref)) fail(path, `refers to a point "${ref}" the geometry doesn't have.`);
    return ref;
  };
  switch (f.type) {
    case "polygon": {
      const vertexIds = list(f.vertexIds, `${p}.vertexIds`, pointRef);
      if (vertexIds.length < POLYGON_MIN || vertexIds.length > POLYGON_MAX)
        fail(`${p}.vertexIds`, `should list ${POLYGON_MIN} to ${POLYGON_MAX} corners.`);
      if (new Set(vertexIds).size !== vertexIds.length) fail(`${p}.vertexIds`, "lists a corner twice.");
      const marks = f.marks === undefined ? undefined : figureMarks(f.marks, `${p}.marks`, vertexIds.length);
      const constraint = figureConstraint(f.constraint, vertexIds.length);
      return {
        id,
        type: "polygon",
        vertexIds,
        style,
        ...(marks ? { marks } : {}),
        ...(constraint ? { constraint } : {}),
      };
    }
    case "circle": {
      let shows: CircleMeasure[] | undefined;
      if (f.shows !== undefined) {
        shows = list(f.shows, `${p}.shows`, (v, path) => {
          if (!CIRCLE_MEASURES.includes(v as CircleMeasure))
            fail(path, `should be one of ${CIRCLE_MEASURES.map((m) => `"${m}"`).join(", ")}.`);
          return v as CircleMeasure;
        });
        if (new Set(shows).size !== shows.length) fail(`${p}.shows`, "lists a measure twice.");
      }
      return {
        id,
        type: "circle",
        centerId: pointRef(f.centerId, `${p}.centerId`),
        radius: positive(f.radius, `${p}.radius`),
        style,
        ...(shows?.length ? { shows } : {}),
        ...(f.centerHidden === true ? { centerHidden: true } : {}),
        ...(f.letterHidden === true ? { letterHidden: true } : {}),
      };
    }
    case "point":
      return { id, type: "point", pointId: pointRef(f.pointId, `${p}.pointId`), style };
    case "segment": {
      if (f.kind !== "segment" && f.kind !== "ray" && f.kind !== "line")
        fail(`${p}.kind`, 'should be "segment", "ray" or "line".');
      const aId = pointRef(f.aId, `${p}.aId`);
      const bId = pointRef(f.bId, `${p}.bId`);
      if (aId === bId) fail(p, "needs two different points.");
      return {
        id,
        type: "segment",
        kind: f.kind,
        aId,
        bId,
        style,
        ...(f.halves === true ? { halves: true } : {}),
        ...(f.lettersShown === true ? { lettersShown: true } : {}),
        ...(f.pointsShown === true ? { pointsShown: true } : {}),
      };
    }
    default:
      fail(`${p}.type`, 'should be "polygon", "circle", "point" or "segment".');
  }
}

function geometryContent(o: Json, path: string): { geoPoints: readonly GeoPoint[]; figures: readonly Figure[] } {
  const geoPoints = list(o.geoPoints, `${path}.geoPoints`, geoPoint);
  const ids = new Set(geoPoints.map((g) => g.id));
  if (ids.size !== geoPoints.length) fail(`${path}.geoPoints`, "has two points with the same id.");
  const figures = list(o.figures, `${path}.figures`, (f, p) => figure(f, p, ids));
  if (new Set(figures.map((f) => f.id)).size !== figures.length)
    fail(`${path}.figures`, "has two figures with the same id.");
  return resolvePoints({ geoPoints, figures });
}

/** Missing style fields fall back to defaults, so hand-edited files still open. */
function style(value: unknown, path: string): ObjectStyle {
  if (value === undefined) return DEFAULT_STYLE;
  const s = record(value, path);
  return {
    stroke: s.stroke === undefined ? DEFAULT_STYLE.stroke : color(s.stroke, `${path}.stroke`),
    fill: s.fill === undefined || s.fill === null ? null : color(s.fill, `${path}.fill`),
    strokeWidth: s.strokeWidth === undefined ? DEFAULT_STYLE.strokeWidth : finite(s.strokeWidth, `${path}.strokeWidth`),
  };
}

/** A picture as a data: URL of a kind browsers show: PNG, JPEG, GIF, WebP, BMP, ICO, AVIF or SVG. */
export const PICTURE_DATA = /^data:image\/(?:png|jpeg|gif|webp|bmp|x-icon|vnd\.microsoft\.icon|avif|svg\+xml)[;,]/;

/**
 * An object's link, if it has a web or email address. Any other kind (a
 * `javascript:` link in a file someone shared) is left out, and the file still
 * opens. Equations, graphs and frames never have one.
 */
function linkField(o: Record<string, unknown>, path: string): { link?: string } {
  if (o.link === undefined || o.link === null || !canLink({ type: o.type as DocObject["type"] })) return {};
  const link = webLink(string(o.link, `${path}.link`));
  return link ? { link } : {};
}

function object(value: unknown, path: string, expectedId: string): DocObject {
  const o = record(value, path);
  const id = string(o.id, `${path}.id`);
  if (id !== expectedId) fail(`${path}.id`, `should be "${expectedId}" to match its key.`);
  const base = {
    id,
    position: point(o.position, `${path}.position`),
    rotation: o.rotation === undefined ? 0 : finite(o.rotation, `${path}.rotation`),
    label: o.label === undefined ? "" : string(o.label, `${path}.label`),
    style: style(o.style, `${path}.style`),
    // Checked against the other objects once they're all read (see keepFramesThatExist).
    ...(o.frameId === undefined || o.frameId === null ? {} : { frameId: string(o.frameId, `${path}.frameId`) }),
    ...linkField(o, path),
    ...(o.locked === true ? { locked: true as const } : {}),
    ...(o.onBackground === true ? { onBackground: true as const } : {}),
    ...(o.byStudent === true ? { byStudent: true as const } : {}),
    ...(o.studentsMayChange === true && o.type !== "question" ? { studentsMayChange: true as const } : {}),
    // Not checked against the pages: one that names no page is shown on the first page (see pageOf).
    ...(o.page === undefined || o.page === null || o.page === "" ? {} : { page: string(o.page, `${path}.page`) }),
  };
  switch (o.type) {
    case "text":
      return {
        ...base,
        type: "text",
        text: string(o.text, `${path}.text`),
        fontSize: o.fontSize === undefined ? DEFAULT_FONT_SIZE : finite(o.fontSize, `${path}.fontSize`),
        ...(o.width === undefined || o.width === null ? {} : { width: positive(o.width, `${path}.width`) }),
        ...(o.bold === true ? { bold: true } : {}),
        ...(o.italic === true ? { italic: true } : {}),
        ...(o.underline === true ? { underline: true } : {}),
      };
    case "note": {
      const color = string(o.color, `${path}.color`) as NoteColor;
      if (!NOTE_COLORS.includes(color)) fail(`${path}.color`, `"${color}" is not a note color we know.`);
      const noteSize =
        o.size === undefined ? { width: NOTE_DEFAULT_SIZE, height: NOTE_DEFAULT_SIZE } : size(o.size, `${path}.size`);
      return {
        ...base,
        type: "note",
        text: string(o.text, `${path}.text`),
        fontSize: o.fontSize === undefined ? DEFAULT_NOTE_FONT_SIZE : finite(o.fontSize, `${path}.fontSize`),
        size: noteSize,
        color,
      };
    }
    case "glossaryCard": {
      // The term is kept as it is: a word the glossary doesn't have is shown as such, not refused.
      const width = o.width === undefined ? GLOSSARY_CARD_DEFAULT_WIDTH : finite(o.width, `${path}.width`);
      return {
        ...base,
        type: "glossaryCard",
        term: string(o.term, `${path}.term`),
        width: Math.min(GLOSSARY_CARD_MAX_WIDTH, Math.max(GLOSSARY_CARD_MIN_WIDTH, width)),
        fontSize: o.fontSize === undefined ? GLOSSARY_CARD_DEFAULT_FONT_SIZE : finite(o.fontSize, `${path}.fontSize`),
        ...(o.bold === true ? { bold: true } : {}),
        ...(o.italic === true ? { italic: true } : {}),
        ...(o.underline === true ? { underline: true } : {}),
      };
    }
    case "shape": {
      const kind = string(o.kind, `${path}.kind`) as ShapeKind;
      if (![...BOX_KINDS, ...LINE_KINDS].includes(kind)) fail(`${path}.kind`, `"${kind}" is not a shape we know.`);
      const isLine = (LINE_KINDS as readonly string[]).includes(kind);
      const pts = isLine ? points(o.points, `${path}.points`) : [];
      if (isLine && pts.length < 2) fail(`${path}.points`, "needs at least two points.");
      return {
        ...base,
        type: "shape",
        kind,
        size: isLine ? sizeOfPoints(pts) : size(o.size, `${path}.size`),
        points: pts,
        text: o.text === undefined ? "" : string(o.text, `${path}.text`),
        ...(o.fontSize === undefined ? {} : { fontSize: positive(o.fontSize, `${path}.fontSize`) }),
        // What a line's ends are joined to, checked against the other objects once they're all read.
        ...(isLine && typeof o.from === "string" ? { from: o.from } : {}),
        ...(isLine && typeof o.to === "string" ? { to: o.to } : {}),
        // And which attachment point of each (fractions of its box); one that isn't a point on the box is dropped.
        ...(isLine && typeof o.from === "string" && anchorOf(o.fromAnchor)
          ? { fromAnchor: anchorOf(o.fromAnchor) }
          : {}),
        ...(isLine && typeof o.to === "string" && anchorOf(o.toAnchor) ? { toAnchor: anchorOf(o.toAnchor) } : {}),
      };
    }
    case "freehand": {
      const pts = points(o.points, `${path}.points`);
      if (pts.length === 0) fail(`${path}.points`, "needs at least one point.");
      return {
        ...base,
        type: "freehand",
        points: pts,
        size: sizeOfPoints(pts),
        ...(o.highlighter === true ? { highlighter: true as const } : {}),
      };
    }
    case "equation": {
      const latex = string(o.latex, `${path}.latex`);
      // An equation written as a system (the old way, a `cases` environment) is a system of equations now: the same
      // id, place, size, steps and link, one function for each row. A row's id is its number, so two copies of the
      // board converting it make the same rows, and a graph's label for a row keeps its place.
      const rows = isSystemLatex(latex) ? rowsOf(latex) : [];
      if (rows.length >= 2 && rows.length <= SYSTEM_FUNCTIONS_MAX)
        return {
          ...base,
          type: "system",
          rows: rows.map((row, i) => ({ id: String(i + 1), latex: row })),
          fontSize: o.fontSize === undefined ? DEFAULT_EQUATION_FONT_SIZE : finite(o.fontSize, `${path}.fontSize`),
          ...(o.solving === undefined ? {} : { solving: solving(o.solving, `${path}.solving`) }),
          ...(o.graphLink === undefined ? {} : { graphLink: string(o.graphLink, `${path}.graphLink`) }),
        };
      return {
        ...base,
        type: "equation",
        latex,
        fontSize: o.fontSize === undefined ? DEFAULT_EQUATION_FONT_SIZE : finite(o.fontSize, `${path}.fontSize`),
        ...(o.solving === undefined ? {} : { solving: solving(o.solving, `${path}.solving`) }),
        ...(o.graphLink === undefined ? {} : { graphLink: string(o.graphLink, `${path}.graphLink`) }),
      };
    }
    case "system": {
      const rows = list(o.rows, `${path}.rows`, (r, p) => {
        const row = record(r, p);
        return { id: string(row.id, `${p}.id`), latex: string(row.latex, `${p}.latex`) };
      });
      if (rows.length < 1 || rows.length > SYSTEM_FUNCTIONS_MAX)
        fail(`${path}.rows`, `should hold 1 to ${SYSTEM_FUNCTIONS_MAX} functions.`);
      if (new Set(rows.map((r) => r.id)).size !== rows.length)
        fail(`${path}.rows`, "has two functions with the same id.");
      return {
        ...base,
        type: "system",
        rows,
        fontSize: o.fontSize === undefined ? DEFAULT_EQUATION_FONT_SIZE : finite(o.fontSize, `${path}.fontSize`),
        ...(o.solving === undefined ? {} : { solving: solving(o.solving, `${path}.solving`) }),
        ...(o.graphLink === undefined ? {} : { graphLink: string(o.graphLink, `${path}.graphLink`) }),
      };
    }
    case "graph":
      return {
        ...base,
        type: "graph",
        size: size(o.size, `${path}.size`),
        viewport: viewport(o.viewport, `${path}.viewport`),
        ...(o.display === undefined ? {} : { display: graphDisplay(o.display, `${path}.display`) }),
        ...(o.lineWidth === undefined ? {} : { lineWidth: positive(o.lineWidth, `${path}.lineWidth`) }),
        ...(o.textSize === undefined ? {} : { textSize: positive(o.textSize, `${path}.textSize`) }),
        ...(o.labelPlaces === undefined ? {} : { labelPlaces: labelPlaces(o.labelPlaces, `${path}.labelPlaces`) }),
        functions: list(o.functions, `${path}.functions`, (f, p) => {
          const fn = record(f, p);
          return {
            id: string(fn.id, `${p}.id`),
            latex: string(fn.latex, `${p}.latex`),
            color: color(fn.color, `${p}.color`),
            ...(fn.dash === undefined ? {} : { dash: flag(fn.dash, `${p}.dash`) }),
          };
        }),
        plotPoints: list(o.plotPoints ?? [], `${path}.plotPoints`, plotPoint),
        ...(o.plotLines === undefined ? {} : { plotLines: list(o.plotLines, `${path}.plotLines`, plotLine) }),
        ...(o.shadedRegions === undefined
          ? {}
          : { shadedRegions: list(o.shadedRegions, `${path}.shadedRegions`, shadedRegion) }),
        ...(o.numberLinePieces === undefined
          ? {}
          : { numberLinePieces: list(o.numberLinePieces, `${path}.numberLinePieces`, numberLinePiece) }),
        parameters: list(o.parameters ?? [], `${path}.parameters`, (param, p) => {
          const gp = record(param, p);
          const min = finite(gp.min, `${p}.min`);
          const max = finite(gp.max, `${p}.max`);
          if (min >= max) fail(p, "needs min smaller than max.");
          const step = finite(gp.step, `${p}.step`);
          if (step <= 0) fail(`${p}.step`, "must be more than 0.");
          return { name: string(gp.name, `${p}.name`), value: finite(gp.value, `${p}.value`), min, max, step };
        }),
      };
    case "geometry":
      return {
        ...base,
        type: "geometry",
        size: size(o.size, `${path}.size`),
        unit: positive(o.unit, `${path}.unit`),
        center: point(o.center, `${path}.center`),
        background: o.background === undefined ? "grid" : geoBackground(o.background, `${path}.background`),
        ...geometryContent(o, path),
        ...(o.wholeSides === true ? { wholeSides: true } : {}),
        ...(o.wholeAngles === true ? { wholeAngles: true } : {}),
        ...(o.gridSnap === false ? { gridSnap: false } : {}),
        ...(o.edgeSnap === false ? { edgeSnap: false } : {}),
        ...((LENGTH_UNITS as readonly unknown[]).includes(o.lengthUnit)
          ? { lengthUnit: o.lengthUnit as LengthUnit }
          : {}),
        ...(o.showCoordinates === true ? { showCoordinates: true } : {}),
        ...(o.axesBold === true ? { axesBold: true } : {}),
        ...(o.backgroundOnBoard === true ? { backgroundOnBoard: true } : {}),
        ...(o.textSize === undefined ? {} : { textSize: positive(o.textSize, `${path}.textSize`) }),
        ...(() => {
          const marks = o.crossingMarks === undefined ? {} : crossingMarks(o.crossingMarks, `${path}.crossingMarks`);
          return Object.keys(marks).length ? { crossingMarks: marks } : {};
        })(),
      };
    case "image": {
      // Only a picture carried inside the file: never a link the board would fetch from somewhere.
      const src = string(o.src, `${path}.src`);
      if (!PICTURE_DATA.test(src)) fail(`${path}.src`, "should be a picture saved in the file (a data: URL).");
      return {
        ...base,
        type: "image",
        size: size(o.size, `${path}.size`),
        src,
        alt: o.alt === undefined ? "" : string(o.alt, `${path}.alt`),
      };
    }
    case "table": {
      // Every row as long as the first, within the limits; cells are plain strings.
      const rowsIn = Array.isArray(o.cells) ? o.cells : fail(`${path}.cells`, "should be a list of rows.");
      if (!rowsIn.length || rowsIn.length > TABLE_MAX_ROWS)
        fail(`${path}.cells`, `should have 1 to ${TABLE_MAX_ROWS} rows.`);
      const width = Array.isArray(rowsIn[0]) ? rowsIn[0].length : 0;
      if (width < 1 || width > TABLE_MAX_COLUMNS)
        fail(`${path}.cells[0]`, `should have 1 to ${TABLE_MAX_COLUMNS} columns.`);
      const cells = rowsIn.map((row: unknown, r: number) => {
        if (!Array.isArray(row)) fail(`${path}.cells[${r}]`, "should be a list of cells.");
        return Array.from({ length: width }, (_, c) =>
          row[c] === undefined || row[c] === null ? "" : string(row[c], `${path}.cells[${r}][${c}]`),
        );
      });
      return {
        ...base,
        type: "table",
        size: size(o.size, `${path}.size`),
        cells,
        fontSize: o.fontSize === undefined ? DEFAULT_TABLE_FONT_SIZE : positive(o.fontSize, `${path}.fontSize`),
        ...(o.graphLink === undefined ? {} : { graphLink: string(o.graphLink, `${path}.graphLink`) }),
        ...(o.graphLink !== undefined && o.fillY === true ? { fillY: true as const } : {}),
        ...(o.layout === "across" ? { layout: "across" as const } : {}),
      };
    }
    case "tiles": {
      const unit = o.unit === undefined ? DEFAULT_TILE_UNIT : positive(o.unit, `${path}.unit`);
      // A mat saved before Track O has counts (and a right side) and no pieces: it becomes a mat with the same tiles
      // laid out in tidy rows as they looked (decision 18), the same way on every device that opens it.
      const counts = (value: Json, at: string) => {
        const count = (key: string) => {
          const v = value[key];
          if (v === undefined) return 0;
          if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v > TILES_MAX)
            fail(`${at}.${key}`, `should be a whole number from 0 to ${TILES_MAX}.`);
          return v;
        };
        return {
          one: count("one"),
          negOne: count("negOne"),
          x: count("x"),
          negX: count("negX"),
          xx: count("xx"),
          negXx: count("negXx"),
        };
      };
      const equation = o.equation !== undefined ? { equation: string(o.equation, `${path}.equation`) } : {};
      const old =
        o.pieces === undefined && (o.counts !== undefined || o.right !== undefined || o.matLayout === undefined);
      if (old) {
        const migrated = migrateTiles({
          counts: counts(o.counts === undefined ? {} : record(o.counts, `${path}.counts`), `${path}.counts`),
          ...(o.right === undefined ? {} : { right: counts(record(o.right, `${path}.right`), `${path}.right`) }),
          unit,
        });
        const empty = Object.keys(migrated.pieces).length === 0;
        return {
          ...base,
          type: "tiles",
          ...migrated,
          // An empty old set takes the size a new mat has, so it can be found and used.
          size: empty ? defaultMatSize(unit, migrated.matLayout) : migrated.size,
          unit,
          ...(o.right !== undefined && o.equation !== undefined ? equation : {}),
        };
      }
      const matLayout = o.matLayout === undefined ? "plain" : o.matLayout;
      if (matLayout !== "plain" && matLayout !== "equation" && matLayout !== "area")
        fail(`${path}.matLayout`, 'should be "plain", "equation" or "area".');
      const rawPieces = o.pieces === undefined ? {} : record(o.pieces, `${path}.pieces`);
      const pieces: Record<string, TilePiece> = {};
      // Past the most a mat holds, the rest are left out (the first by id are kept), so two people adding at once never make the mat invalid.
      for (const id of Object.keys(rawPieces).sort().slice(0, TILE_PIECES_MAX)) {
        const p = record(rawPieces[id], `${path}.pieces.${id}`);
        const at = `${path}.pieces.${id}`;
        if (typeof p.kind !== "string" || !(TILE_KINDS as readonly string[]).includes(p.kind))
          fail(`${at}.kind`, 'should be "one", "x" or "xx".');
        if (p.sign !== "positive" && p.sign !== "negative") fail(`${at}.sign`, 'should be "positive" or "negative".');
        const coord = (v: unknown, name: string) => {
          if (typeof v !== "number" || !Number.isFinite(v) || Math.abs(v) > 100000)
            fail(`${at}.${name}`, "should be a number.");
          return v as number;
        };
        pieces[id] = {
          kind: p.kind as TilePiece["kind"],
          sign: p.sign as TilePiece["sign"],
          x: coord(p.x, "x"),
          y: coord(p.y, "y"),
          turned: p.turned === true,
        };
      }
      let variable: string | undefined;
      if (o.variable !== undefined) {
        variable = string(o.variable, `${path}.variable`);
        if (!/^\p{L}$/u.test(variable)) fail(`${path}.variable`, "should be one letter.");
      }
      return {
        ...base,
        type: "tiles",
        pieces,
        matLayout,
        ...(variable && variable !== "x" ? { variable } : {}),
        unit,
        size: o.size === undefined ? defaultMatSize(unit, matLayout) : size(o.size, `${path}.size`),
        ...(matLayout === "equation"
          ? {
              equalsX:
                o.equalsX === undefined
                  ? (o.size === undefined
                      ? defaultMatSize(unit, matLayout).width
                      : size(o.size, `${path}.size`).width) /
                    unit /
                    2
                  : finite(o.equalsX, `${path}.equalsX`),
            }
          : {}),
        ...(matLayout === "area"
          ? {
              frameAt:
                o.frameAt === undefined
                  ? { x: 5, y: 5 }
                  : {
                      x: finite(record(o.frameAt, `${path}.frameAt`).x, `${path}.frameAt.x`),
                      y: finite(record(o.frameAt, `${path}.frameAt`).y, `${path}.frameAt.y`),
                    },
            }
          : {}),
        ...(typeof o.balancedFrom === "string" && o.balancedFrom.length <= 500 ? { balancedFrom: o.balancedFrom } : {}),
        ...equation,
      };
    }
    case "xbox": {
      const whole = (v: unknown, at: string, max: number) => {
        if (typeof v !== "number" || !Number.isInteger(v) || Math.abs(v) > max)
          fail(at, `should be a whole number from -${max} to ${max}.`);
        return v;
      };
      const e = o.entries === undefined ? {} : record(o.entries, `${path}.entries`);
      const entry = (key: string) =>
        e[key] === undefined || e[key] === null ? {} : { [key]: whole(e[key], `${path}.entries.${key}`, XBOX_MAX) };
      const a = whole(o.a, `${path}.a`, XBOX_MAX);
      if (a === 0) fail(`${path}.a`, "can't be 0: it is the number in front of x².");
      return {
        ...base,
        type: "xbox",
        a,
        b: whole(o.b, `${path}.b`, XBOX_MAX),
        c: whole(o.c, `${path}.c`, XBOX_MAX),
        entries: { ...entry("top"), ...entry("bottom"), ...entry("left"), ...entry("right") },
        unit: o.unit === undefined ? DEFAULT_XBOX_UNIT : positive(o.unit, `${path}.unit`),
        ...(o.equation === undefined ? {} : { equation: string(o.equation, `${path}.equation`) }),
      };
    }
    case "calculator": {
      const lines =
        o.lines === undefined
          ? []
          : list(o.lines, `${path}.lines`, (l, at) => {
              const line = record(l, at);
              return {
                expr: string(line.expr, `${at}.expr`).slice(0, CALCULATOR_MAX_INPUT),
                result: string(line.result, `${at}.result`).slice(0, 40),
              };
            });
      if (lines.length > CALCULATOR_MAX_LINES) fail(`${path}.lines`, `can hold at most ${CALCULATOR_MAX_LINES} lines.`);
      const angle = o.angle === undefined ? "degrees" : o.angle;
      if (angle !== "degrees" && angle !== "radians") fail(`${path}.angle`, 'should be "degrees" or "radians".');
      return {
        ...base,
        type: "calculator",
        angle,
        lines,
        input: o.input === undefined ? "" : string(o.input, `${path}.input`).slice(0, CALCULATOR_MAX_INPUT),
        unit: o.unit === undefined ? DEFAULT_CALCULATOR_UNIT : positive(o.unit, `${path}.unit`),
      };
    }
    case "gridMath": {
      const box = o.box === undefined ? boxFor(DEFAULT_GRID_MATH_FONT_SIZE) : size(o.box, `${path}.box`);
      if (box.width < 8 || box.height < 8) fail(`${path}.box`, "should be at least 8 by 8.");
      const rowsIn = Array.isArray(o.gridRows) ? o.gridRows : fail(`${path}.gridRows`, "should be a list of rows.");
      if (!rowsIn.length || rowsIn.length > GRID_MATH_MAX_ROWS)
        fail(`${path}.gridRows`, `should have 1 to ${GRID_MATH_MAX_ROWS} rows.`);
      const seenRows = new Set<string>();
      const read: { row: GridRow; at: number }[] = [];
      rowsIn.forEach((r: unknown, at: number) => {
        const row = record(r, `${path}.gridRows[${at}]`);
        const rowId = string(row.id, `${path}.gridRows[${at}].id`);
        if (seenRows.has(rowId)) return;
        seenRows.add(rowId);
        const cellsIn = Array.isArray(row.cells) ? row.cells : [];
        const seenCells = new Set<string>();
        const cells: GridCell[] = cellsIn.slice(0, GRID_MATH_MAX_CELLS).map((c: unknown, i: number) => {
          const cell = record(c, `${path}.gridRows[${at}].cells[${i}]`);
          let cellId = string(cell.id, `${path}.gridRows[${at}].cells[${i}].id`);
          while (seenCells.has(cellId)) cellId += "-";
          seenCells.add(cellId);
          const kind = cell.kind === undefined ? "math" : cell.kind;
          if (typeof kind !== "string" || !(GRID_CELL_KINDS as readonly string[]).includes(kind))
            fail(`${path}.gridRows[${at}].cells[${i}].kind`, 'should be "math", "sign" or "text".');
          const span = cell.span === undefined ? 1 : cell.span;
          if (typeof span !== "number" || !Number.isInteger(span) || span < 1 || span > GRID_MATH_MAX_SPAN)
            fail(
              `${path}.gridRows[${at}].cells[${i}].span`,
              `should be a whole number from 1 to ${GRID_MATH_MAX_SPAN}.`,
            );
          return {
            id: cellId,
            kind: kind as GridCell["kind"],
            content:
              cell.content === undefined
                ? ""
                : string(cell.content, `${path}.gridRows[${at}].cells[${i}].content`).slice(0, GRID_MATH_MAX_CONTENT),
            span,
          };
        });
        let key: string | null = typeof row.key === "string" ? row.key : null;
        try {
          if (key !== null) generateKeyBetween(key, null);
        } catch {
          key = null;
        }
        read.push({ row: { id: rowId, key: key ?? "", cells }, at });
      });
      // Rows by their key (a missing or malformed one last, by where it was), then by id, as objects are by `z`.
      read.sort((a, b) => {
        if (a.row.key !== b.row.key) {
          if (!a.row.key) return 1;
          if (!b.row.key) return -1;
          return a.row.key < b.row.key ? -1 : 1;
        }
        if (!a.row.key) return a.at - b.at;
        return a.row.id < b.row.id ? -1 : a.row.id > b.row.id ? 1 : 0;
      });
      // Every row gets a key of its own that sorts where it is: a row with none (a hand-made file) is given one.
      const gridRows: GridRow[] = [];
      for (const { row } of read) {
        let key = row.key;
        const before = gridRows.at(-1)?.key ?? null;
        if (!key || (before !== null && key <= before)) key = generateKeyBetween(before, null);
        gridRows.push(key === row.key ? row : { ...row, key });
      }
      return { ...base, type: "gridMath", box, gridRows };
    }
    case "question": {
      // The frame and the question's id, and nothing else: whatever else a file or another device carries is left
      // behind. Its name is only ever the app's own, so no words travel in it either.
      const questionId = string(o.questionId, `${path}.questionId`);
      if (!isClientId(questionId)) fail(`${path}.questionId`, "should be a question's id.");
      const box = size(o.size, `${path}.size`);
      const { link: _link, ...plain } = base;
      return {
        ...plain,
        rotation: 0,
        label: /^Question [1-9]\d{0,3}$/.test(base.label) ? base.label : "",
        type: "question",
        questionId,
        size: {
          width: Math.min(4000, Math.max(QUESTION_MIN_SIZE.width, box.width)),
          height: Math.min(4000, Math.max(QUESTION_MIN_SIZE.height, box.height)),
        },
      };
    }
    case "sticker": {
      // Which sticker and its frame, and nothing else: it has no words of its own and isn't turned.
      if (!isStickerKind(o.sticker)) fail(`${path}.sticker`, `${shown(o.sticker)} is not a sticker we know.`);
      const box = size(o.size, `${path}.size`);
      const { link: _link, studentsMayChange: _may, ...plain } = base;
      return {
        ...plain,
        rotation: 0,
        label: "",
        type: "sticker",
        sticker: o.sticker,
        size: {
          width: Math.min(STICKER_MAX_SIZE.width, Math.max(STICKER_MIN_SIZE.width, box.width)),
          height: Math.min(STICKER_MAX_SIZE.height, Math.max(STICKER_MIN_SIZE.height, box.height)),
        },
      };
    }
    case "frame": {
      // A frame is never in a frame, and can't be turned.
      const { frameId: _inFrame, ...frame } = base;
      return { ...frame, rotation: 0, type: "frame", size: size(o.size, `${path}.size`) };
    }
    default:
      fail(`${path}.type`, `${shown(o.type)} is not an object type we know.`);
  }
}

/**
 * Checks one untrusted object, stored under `id`, and returns it clean (with
 * defaults filled and derived fields recomputed), or throws DocumentFormatError.
 * Its `frameId` isn't checked against the other objects: that's
 * keepFramesThatExist's job once they're all read. Used for objects read one
 * at a time out of a Y.Doc (docs/yjs-plan.md, section 2).
 */
export function validateObject(value: unknown, id: string): DocObject {
  return object(value, `objects["${id}"]`, id);
}

/**
 * An object stays in its frame only if that frame is in the document. One whose
 * frame is missing (or isn't a frame) is simply in no frame: nothing else about
 * it is wrong, so the file still opens. Changes `objects` in place.
 */
export function keepFramesThatExist(objects: Map<string, DocObject>) {
  for (const [id, obj] of objects) {
    if (obj.frameId === undefined || objects.get(obj.frameId)?.type === "frame") continue;
    const { frameId: _missing, ...rest } = obj;
    objects.set(id, rest as DocObject);
  }
}

/**
 * Drops what a line's ends are joined to where that's not on the board: a missing object, the line itself, or
 * another line or arrow (an end is joined only to something with an edge).
 */
export function keepBindingsThatExist(objects: Map<string, DocObject>) {
  const joinable = (self: string, id: string | undefined) => {
    const target = id === undefined ? undefined : objects.get(id);
    return (
      id !== self &&
      target !== undefined &&
      !(target.type === "shape" && (LINE_KINDS as readonly string[]).includes(target.kind))
    );
  };
  for (const [id, obj] of objects) {
    if (obj.type !== "shape" || (obj.from === undefined && obj.to === undefined)) continue;
    const { from, to, fromAnchor, toAnchor, ...rest } = obj;
    objects.set(id, {
      ...rest,
      ...(joinable(id, from) ? { from, ...(fromAnchor ? { fromAnchor } : {}) } : {}),
      ...(joinable(id, to) ? { to, ...(toAnchor ? { toAnchor } : {}) } : {}),
    } as DocObject);
  }
}

/**
 * A table or equation stays linked to a graph only if that graph is in the document (Phase 2, step G1). One
 * whose graph is missing, or isn't a graph, is simply not linked: nothing else about it is wrong, so the file
 * still opens. Changes `objects` in place.
 */
export function keepGraphLinksThatExist(objects: Map<string, DocObject>) {
  for (const [id, obj] of objects) {
    if ((obj.type !== "table" && obj.type !== "equation" && obj.type !== "system") || obj.graphLink === undefined)
      continue;
    if (objects.get(obj.graphLink)?.type === "graph") continue;
    objects.set(id, withoutGraphLink(obj));
  }
}

/** An attachment point read from a file: fractions of a box from 0 to 1, or undefined if it isn't one. */
function anchorOf(value: unknown): { x: number; y: number } | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const { x, y } = value as Record<string, unknown>;
  const fraction = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1;
  return fraction(x) && fraction(y) ? { x, y } : undefined;
}

/**
 * A board's pages as read from a file or storage: a list of `{ id, name }` with distinct ids, as many as a
 * board has at most. A board with none (every board saved before pages) has just the default page.
 */
export function validatePages(value: unknown, path = "The document's pages"): Page[] | undefined {
  if (value === undefined || value === null) return undefined;
  if (!Array.isArray(value)) fail(path, "should be a list.");
  if (value.length > PAGES_MAX) fail(path, `has more than ${PAGES_MAX} pages.`);
  const seen = new Set<string>();
  return value.map((item, i): Page => {
    const page = record(item, `${path}[${i}]`);
    const id = string(page.id, `${path}[${i}].id`);
    if (id === "") fail(`${path}[${i}].id`, "should not be empty.");
    if (seen.has(id)) fail(path, `lists page "${id}" twice.`);
    seen.add(id);
    // A name too long is cut, not refused: the file still opens.
    const name = page.name === undefined ? "" : string(page.name, `${path}[${i}].name`);
    return { id, name: name.slice(0, PAGE_NAME_MAX) };
  });
}

/**
 * Checks untrusted data (an imported file, or what was in storage) and returns
 * a clean document. Throws DocumentFormatError with a readable message.
 */
export function validateDocument(value: unknown): WorkspaceDocument {
  const doc = record(value, "The document");
  if (doc.schemaVersion !== 1) {
    fail("The document", `uses format version ${shown(doc.schemaVersion)}, but this app reads version 1.`);
  }
  const rawObjects = record(doc.objects, "The document's objects");
  if (!Array.isArray(doc.order)) fail("The document's order", "should be a list.");
  const order = doc.order.map((id, i) => string(id, `order[${i}]`));
  if (new Set(order).size !== order.length) fail("The document's order", "lists an object twice.");

  // A Map, then Object.fromEntries, so ids like "__proto__" or "constructor" are only ever ids.
  const objects = new Map<string, DocObject>();
  for (const id of order) {
    if (!Object.hasOwn(rawObjects, id)) fail(`order lists "${id}"`, "but there is no such object.");
    objects.set(id, validateObject(rawObjects[id], id));
  }
  const extra = Object.keys(rawObjects).find((id) => !objects.has(id));
  if (extra) fail(`objects["${extra}"]`, "is not listed in the order.");
  keepFramesThatExist(objects);
  keepBindingsThatExist(objects);
  keepGraphLinksThatExist(objects);
  const paged = withPages(
    { schemaVersion: 1, objects: Object.fromEntries(objects), order },
    validatePages(doc.pages) ?? [],
  );
  // Links: a list (or the saved record) of them; the ones that don't hold are left out, never an error.
  const saved = doc.links;
  const candidates = Array.isArray(saved)
    ? saved
    : typeof saved === "object" && saved !== null
      ? Object.values(saved as Record<string, unknown>)
      : [];
  return candidates.length ? withValidLinks(paged, candidates) : paged;
}
