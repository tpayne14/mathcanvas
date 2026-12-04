import { DEFAULT_GEOMETRY_TEXT_SIZE, geometryTextSize } from "../../doc/factories";
import type { Point } from "../../doc/types";
import { crossingDegrees, crossingLabel, crossingsOf } from "../../math/geoCrossings";
import {
  ARC_MIN,
  MARK_SPACING,
  polygonMarks,
  marksOf,
  SIDE_LABEL_OFFSET,
  TICK_LENGTH,
  type MeasureLabel,
  type PolygonMarks,
} from "../../math/geoMarks";
import { ANGLE_TOLERANCE, formatMeasure } from "../../math/geoMeasure";

/**
 * In Geometry mode, how far (screen pixels) a measurement is kept from its side
 * or corner at least, so its button never covers the side's or corner's grab
 * spot, however small the enlarged view is drawn.
 */
const SIDE_GAP = 36;
const ANGLE_GAP = 40;
import { figurePoints, pointsById } from "../../math/geoMeasure";
import { geoFrame } from "./geoFrame";
import type { GeometryPicture } from "./GeometryView";

/**
 * Where each polygon's marks go in a geometry's box (its drawing units, y
 * down): its side lengths, angle arcs and labels, and tick marks. Shared by the
 * drawing and Geometry mode's buttons on the labels, so they line up. `scale`
 * (screen pixels per drawing unit) is given in Geometry mode only.
 */
export function marksLayout(geometry: GeometryPicture, scale?: number): Map<string, PolygonMarks> {
  const textScale = geometryTextSize(geometry) / DEFAULT_GEOMETRY_TEXT_SIZE;
  const spacing = scale ? { sideOffset: SIDE_GAP / scale, angleOffset: ANGLE_GAP / scale, textScale } : { textScale };
  const { toBox } = geoFrame(geometry);
  const byId = pointsById(geometry);
  const out = new Map<string, PolygonMarks>();
  for (const figure of geometry.figures) {
    if (figure.type !== "polygon") continue;
    const measured = figurePoints(figure, byId);
    if (measured.length !== figure.vertexIds.length) continue;
    out.set(figure.id, polygonMarks(measured.map(toBox), measured, marksOf(figure), spacing));
  }
  return out;
}

/** One angle or length where lines cross, laid out in a geometry's box (drawing units, y down). */
export interface CrossingSpot {
  readonly key: string;
  readonly which: "angle" | "length";
  /** "angle 1 where Line AB meets Line CD". */
  readonly name: string;
  /** Its value as it reads: "60°", "4.24". */
  readonly value: string;
  /** What's written: its value, text in its place, or (hidden) its + in Geometry mode. */
  readonly label: MeasureLabel;
  readonly labelAt: Point;
  /** The crossing (an angle's corner) or the length's middle: where its button is nudged away from. */
  readonly anchor: Point;
  readonly arcs: readonly (readonly Point[])[];
  /** A right angle's square, when it's marked and 90 degrees. */
  readonly square: readonly Point[] | null;
  readonly ticks: readonly (readonly [Point, Point])[];
}

/** How far apart (screen pixels) two buttons on angles at one crossing are kept: a + is 28 across. */
const SPOT = 32;

/** An arc's radius where lines cross: a little bigger than a polygon's smallest, as lines run on. */
const CROSSING_ARC = ARC_MIN + 6;

/**
 * Where every angle and length lines make where they cross goes, and what each
 * shows (geoCrossings.ts). The same layout draws them and places Geometry mode's
 * buttons on them; `scale` is given in Geometry mode only.
 */
export function crossingLayout(geometry: GeometryPicture, scale?: number): CrossingSpot[] {
  const marks = geometry.crossingMarks ?? {};
  if (!geometry.figures.some((f) => f.type === "segment")) return [];
  const textScale = geometryTextSize(geometry) / DEFAULT_GEOMETRY_TEXT_SIZE;
  const { toBox } = geoFrame(geometry);
  const { angles, lengths } = crossingsOf(geometry);
  const label = (key: string, value: string): MeasureLabel => {
    const text = crossingLabel(marks[key], value);
    return text === null ? { kind: "hidden" } : marks[key]?.text ? { kind: "custom", text } : { kind: "value", text };
  };
  const out: CrossingSpot[] = [];
  for (const a of angles) {
    const p = toBox(a.at);
    const dir = (d: Point) => {
      const q = toBox({ x: a.at.x + d.x, y: a.at.y + d.y });
      const l = Math.hypot(q.x - p.x, q.y - p.y) || 1;
      return { x: (q.x - p.x) / l, y: (q.y - p.y) / l };
    };
    const u1 = dir(a.from);
    const u2 = dir(a.to);
    const start = Math.atan2(u1.y, u1.x);
    // Anticlockwise in the geometry's units (y up) is clockwise in the drawing (y down).
    const sweep = (-a.degrees * Math.PI) / 180;
    const shown = label(a.key, crossingDegrees(a));
    const mark = marks[a.key];
    const right = Math.abs(a.degrees - 90) < ANGLE_TOLERANCE;
    const count = mark?.marks ?? (shown.kind === "hidden" ? 0 : 1);
    const square = right && mark?.marks === undefined && shown.kind !== "hidden";
    const arcs = square
      ? []
      : Array.from({ length: count }, (_, k) => {
          const r = CROSSING_ARC + k * MARK_SPACING;
          const steps = Math.max(4, Math.ceil(a.degrees / 6));
          return Array.from({ length: steps + 1 }, (_, s) => {
            const t = start + (sweep * s) / steps;
            return { x: p.x + r * Math.cos(t), y: p.y + r * Math.sin(t) };
          });
        });
    const s = CROSSING_ARC * 0.7;
    // In Geometry mode, far enough out that its button clears its neighbors' around the crossing (a narrow
    // angle's further out), up to three times the usual.
    const spread = scale
      ? Math.min((3 * ANGLE_GAP) / scale, SPOT / scale / (2 * Math.sin((a.degrees * Math.PI) / 360)))
      : 0;
    const out1 = Math.max(
      CROSSING_ARC + Math.max(0, count - 1) * MARK_SPACING + 17 * textScale,
      scale ? ANGLE_GAP / scale : 0,
      spread,
    );
    const middle = start + sweep / 2;
    out.push({
      key: a.key,
      which: "angle",
      name: a.name,
      value: crossingDegrees(a),
      label: shown,
      labelAt: { x: p.x + out1 * Math.cos(middle), y: p.y + out1 * Math.sin(middle) },
      anchor: p,
      arcs,
      square: square
        ? [
            { x: p.x + u1.x * s, y: p.y + u1.y * s },
            { x: p.x + (u1.x + u2.x) * s, y: p.y + (u1.y + u2.y) * s },
            { x: p.x + u2.x * s, y: p.y + u2.y * s },
          ]
        : null,
      ticks: [],
    });
  }
  for (const l of lengths) {
    const a = toBox(l.a);
    const b = toBox(l.b);
    const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const along = { x: (b.x - a.x) / d, y: (b.y - a.y) / d };
    const across = { x: along.y, y: -along.x };
    const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const off = Math.max(SIDE_LABEL_OFFSET * textScale, scale ? SIDE_GAP / scale : 0);
    const count = marks[l.key]?.marks ?? 0;
    const ticks = Array.from({ length: count }, (_, k): [Point, Point] => {
      const t = (k - (count - 1) / 2) * MARK_SPACING;
      const c = { x: middle.x + along.x * t, y: middle.y + along.y * t };
      const h = TICK_LENGTH / 2;
      return [
        { x: c.x - across.x * h, y: c.y - across.y * h },
        { x: c.x + across.x * h, y: c.y + across.y * h },
      ];
    });
    out.push({
      key: l.key,
      which: "length",
      name: l.name,
      value: formatMeasure(l.length),
      label: label(l.key, formatMeasure(l.length)),
      labelAt: { x: middle.x + across.x * off, y: middle.y + across.y * off },
      anchor: middle,
      arcs: [],
      square: null,
      ticks,
    });
  }
  return out;
}

/** A box in a geometry's drawing units: its center and size. */
export interface Taken {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/**
 * Which buttons on angles and lengths where lines cross Geometry mode keeps, and where. A faint + that
 * would crowd another button (`taken`: corners, measurements) is nudged along its own direction, away from
 * its crossing or length (or a little to either side of that), a step at a time until it's clear; only if no spot within `tries` steps is clear
 * is it left out. A value already shown always stays where it is. `size` is each button's hit area, `gap`
 * the room kept between buttons, `step` how far one nudge goes (all in drawing units). Kept in layout order.
 */
export function placeCrossings(
  laid: readonly CrossingSpot[],
  taken: readonly Taken[],
  size: (spot: CrossingSpot) => { w: number; h: number },
  gap: number,
  step: number,
  tries = 8,
): CrossingSpot[] {
  const placed = [...taken];
  const result = new Map<CrossingSpot, CrossingSpot>();
  const clearAt = (at: Point, w: number, h: number) =>
    placed.every((t) => Math.abs(at.x - t.x) * 2 >= w + t.w + gap || Math.abs(at.y - t.y) * 2 >= h + t.h + gap);
  // Values first, so a + gives way to what's written rather than the other way round.
  const order = [...laid].sort((a, b) => Number(a.label.kind === "hidden") - Number(b.label.kind === "hidden"));
  for (const c of order) {
    const { w, h } = size(c);
    const hidden = c.label.kind === "hidden";
    let spot: CrossingSpot | null = null;
    if (!hidden) spot = c;
    else {
      const dx = c.labelAt.x - c.anchor.x;
      const dy = c.labelAt.y - c.anchor.y;
      const d = Math.hypot(dx, dy) || 1;
      // Straight out first, then a little to either side of that line.
      for (let k = 0; k <= tries && !spot; k++)
        for (const side of [0, 1, -1]) {
          const at = {
            x: c.labelAt.x + (dx / d) * step * k - (dy / d) * step * side * 0.75,
            y: c.labelAt.y + (dy / d) * step * k + (dx / d) * step * side * 0.75,
          };
          if (clearAt(at, w, h)) {
            spot = k === 0 && side === 0 ? c : { ...c, labelAt: at };
            break;
          }
        }
    }
    if (!spot) continue;
    result.set(c, spot);
    placed.push({ x: spot.labelAt.x, y: spot.labelAt.y, w, h });
  }
  return laid.flatMap((c) => result.get(c) ?? []);
}
