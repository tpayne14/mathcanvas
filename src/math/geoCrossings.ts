/**
 * Where lines cross (the owner's request, 2 December 2026): wherever a line, ray
 * or segment meets another one, or a polygon's side, it makes angles (four
 * where two lines cross) and cuts off lengths (a transversal between two
 * parallel lines, a side cut in two). Each one can be shown (its value, or text
 * like x in its place, with arcs or tick marks), for problems about
 * alternate, corresponding and interior angles. In Geometry mode a grey + sits
 * on each one not shown yet. A polygon's own corners and sides aren't here:
 * its marks (geoMarks.ts) have them. Pure, in the geometry's own units (y up).
 */
import type { CrossingMark, Figure, GeoPoint, Geometry, Point } from "../doc/types";
import { figureName, figurePoints, formatMeasure, pointsById, sideNames } from "./geoMeasure";

/** Two places this close (in the geometry's units) are one. */
const SAME = 1e-6;

/** Something a crossing is on: a line, ray or segment, or one side of a polygon. */
interface Carrier {
  /** "<figure id>:<side index>" (0 for a line). */
  readonly id: string;
  readonly figure: Figure;
  readonly a: Point;
  readonly b: Point;
  /** How far along it (from a, as a share of a to b) it goes: a line both ways for ever, a ray from a on. */
  readonly from: number;
  readonly to: number;
  /** A line, ray or segment of its own (not a polygon's side). */
  readonly line: boolean;
}

function carriersOf(content: Pick<Geometry, "geoPoints" | "figures">): Carrier[] {
  const byId = pointsById(content);
  const out: Carrier[] = [];
  for (const figure of content.figures) {
    if (figure.type === "segment") {
      const a = byId.get(figure.aId);
      const b = byId.get(figure.bId);
      if (!a || !b || Math.hypot(b.x - a.x, b.y - a.y) < SAME) continue;
      const from = figure.kind === "line" ? -Infinity : 0;
      const to = figure.kind === "segment" ? 1 : Infinity;
      out.push({ id: `${figure.id}:0`, figure, a, b, from, to, line: true });
    } else if (figure.type === "polygon") {
      const corners = figurePoints(figure, byId);
      if (corners.length !== figure.vertexIds.length) continue;
      corners.forEach((a, i) => {
        const b = corners[(i + 1) % corners.length]!;
        if (Math.hypot(b.x - a.x, b.y - a.y) >= SAME)
          out.push({ id: `${figure.id}:${i}`, figure, a, b, from: 0, to: 1, line: false });
      });
    }
  }
  return out;
}

/** Where two carriers meet: how far along each (t on the first, u on the second), or null (parallel, or apart). */
function meet(p: Carrier, q: Carrier): { t: number; u: number } | null {
  const d = { x: p.b.x - p.a.x, y: p.b.y - p.a.y };
  const e = { x: q.b.x - q.a.x, y: q.b.y - q.a.y };
  const cross = d.x * e.y - d.y * e.x;
  if (Math.abs(cross) < 1e-12 * Math.hypot(d.x, d.y) * Math.hypot(e.x, e.y)) return null;
  const w = { x: q.a.x - p.a.x, y: q.a.y - p.a.y };
  const t = (w.x * e.y - w.y * e.x) / cross;
  const u = (w.x * d.y - w.y * d.x) / cross;
  // A little give at the ends, in units along each, so a line through a corner still meets its sides.
  const slackP = SAME / Math.hypot(d.x, d.y);
  const slackQ = SAME / Math.hypot(e.x, e.y);
  if (t < p.from - slackP || t > p.to + slackP || u < q.from - slackQ || u > q.to + slackQ) return null;
  return { t: Math.min(p.to, Math.max(p.from, t)), u: Math.min(q.to, Math.max(q.from, u)) };
}

/** One way out of a crossing along a carrier. */
interface Way {
  /** "<carrier id>:+" (towards its b) or ":-". */
  readonly id: string;
  readonly carrier: Carrier;
  /** Its direction, one unit long. */
  readonly dir: Point;
}

/** An angle made where lines cross, between two ways out of it, going round anticlockwise from `from` to `to`. */
export interface CrossingAngle {
  /** "a:<way>><way>": the same angle keeps it while the shapes move. */
  readonly key: string;
  readonly at: Point;
  readonly from: Point;
  readonly to: Point;
  readonly degrees: number;
  /** "angle 2 where Line AB meets Line CD". */
  readonly name: string;
}

/** A length cut off along a line (or a side) between two crossings, or a crossing and an end. */
export interface CrossingLength {
  /** "l:<carrier id>:<end>:<end>", each end a crossing's other carrier, or a and b for its own ends. */
  readonly key: string;
  readonly a: Point;
  readonly b: Point;
  readonly length: number;
  /** "the length along Line AB between Line CD and Line EF". */
  readonly name: string;
}

export interface Crossings {
  readonly angles: readonly CrossingAngle[];
  readonly lengths: readonly CrossingLength[];
}

/** A carrier's name: "Line AB", "side AB of Triangle ABC". */
function carrierName(c: Carrier, byId: ReadonlyMap<string, GeoPoint>): string {
  const name = figureName(c.figure, byId);
  if (c.line || c.figure.type !== "polygon") return name;
  const index = Number(c.id.split(":")[1]);
  const names = figurePoints(c.figure, byId).map((p) => p.name);
  return `side ${sideNames(names)[index]} of ${name}`;
}

/**
 * Every angle and length lines make where they cross each other or a polygon's
 * sides. Two sides of one polygon meeting is that polygon's own corner: left out.
 */
export function crossingsOf(content: Pick<Geometry, "geoPoints" | "figures">): Crossings {
  const byId = pointsById(content);
  const carriers = carriersOf(content);
  const at = (c: Carrier, t: number) => ({ x: c.a.x + (c.b.x - c.a.x) * t, y: c.a.y + (c.b.y - c.a.y) * t });
  // Each crossing place, with the carriers through it (and how far along each); and each carrier's crossings.
  const places: { at: Point; on: Map<Carrier, number> }[] = [];
  const along = new Map<Carrier, { t: number; end: string }[]>();
  const note = (c: Carrier, t: number, end: string) => {
    const list = along.get(c) ?? [];
    if (!list.some((x) => x.end === end)) list.push({ t, end });
    along.set(c, list);
  };
  // A line (going on both ways) is what makes these problems: a crossing needs one. A triangle's medians and
  // altitudes (segments) and an angle's bisector (a ray, its halves marked already) cross only lines.
  const isLine = (c: Carrier) => c.figure.type === "segment" && c.figure.kind === "line";
  carriers.forEach((p, i) => {
    for (const q of carriers.slice(i + 1)) {
      if (!isLine(p) && !isLine(q)) continue;
      if (p.figure.id === q.figure.id) continue;
      const m = meet(p, q);
      if (!m) continue;
      const point = at(p, m.t);
      let place = places.find((x) => Math.hypot(x.at.x - point.x, x.at.y - point.y) < SAME * 10);
      if (!place) {
        place = { at: point, on: new Map() };
        places.push(place);
      }
      place.on.set(p, m.t);
      place.on.set(q, m.u);
      note(p, m.t, q.id);
      note(q, m.u, p.id);
    }
  });

  const angles: CrossingAngle[] = [];
  for (const place of places) {
    const ways: Way[] = [];
    for (const [c, t] of place.on) {
      const length = Math.hypot(c.b.x - c.a.x, c.b.y - c.a.y);
      const dir = { x: (c.b.x - c.a.x) / length, y: (c.b.y - c.a.y) / length };
      const slack = (SAME * 10) / length;
      if (t < c.to - slack) ways.push({ id: `${c.id}:+`, carrier: c, dir });
      if (t > c.from + slack) ways.push({ id: `${c.id}:-`, carrier: c, dir: { x: -dir.x, y: -dir.y } });
    }
    if (ways.length < 2) continue;
    const turn = (w: Way) => (Math.atan2(w.dir.y, w.dir.x) + 2 * Math.PI) % (2 * Math.PI);
    ways.sort((p, q) => turn(p) - turn(q));
    let count = 0;
    ways.forEach((w, i) => {
      const next = ways[(i + 1) % ways.length]!;
      // A polygon's own corner, and the straight angle along one line, aren't crossings' angles.
      if (w.carrier.figure.id === next.carrier.figure.id) return;
      const sweep = (turn(next) - turn(w) + 2 * Math.PI) % (2 * Math.PI) || 2 * Math.PI;
      if (sweep >= Math.PI - 1e-9) return;
      count += 1;
      angles.push({
        key: `a:${w.id}>${next.id}`,
        at: place.at,
        from: w.dir,
        to: next.dir,
        degrees: (sweep * 180) / Math.PI,
        name: `angle ${count} where ${carrierName(w.carrier, byId)} meets ${carrierName(next.carrier, byId)}`,
      });
    });
  }

  const lengths: CrossingLength[] = [];
  for (const [c, list] of along) {
    // Its own ends, where it has them, close off a length too.
    const stops = [...list];
    if (Number.isFinite(c.from)) stops.push({ t: c.from, end: "a" });
    if (Number.isFinite(c.to)) stops.push({ t: c.to, end: "b" });
    stops.sort((p, q) => p.t - q.t);
    const scale = Math.hypot(c.b.x - c.a.x, c.b.y - c.a.y);
    stops.forEach((s, i) => {
      const next = stops[i + 1];
      if (!next) return;
      // From end to end is the side (or segment) itself: its own length shows that.
      if ((s.end === "a" || s.end === "b") && (next.end === "a" || next.end === "b")) return;
      const length = (next.t - s.t) * scale;
      if (length < SAME * 10) return;
      const endName = (e: string) => {
        if (e === "a" || e === "b")
          return byId.get(e === "a" ? figurePointIdAt(c, 0) : figurePointIdAt(c, 1))?.name ?? e;
        const other = carriers.find((x) => x.id === e);
        return other ? carrierName(other, byId) : e;
      };
      lengths.push({
        key: `l:${c.id}:${s.end}:${next.end}`,
        a: at(c, s.t),
        b: at(c, next.t),
        length,
        name: `the length along ${carrierName(c, byId)} from ${endName(s.end)} to ${endName(next.end)}`,
      });
    });
  }
  return { angles, lengths };
}

/** The id of a carrier's point at its start (0) or end (1). */
function figurePointIdAt(c: Carrier, end: 0 | 1): string {
  const f = c.figure;
  if (f.type === "segment") return end === 0 ? f.aId : f.bId;
  if (f.type === "polygon") {
    const i = Number(c.id.split(":")[1]);
    return f.vertexIds[(i + end) % f.vertexIds.length]!;
  }
  return "";
}

/** What a crossing's angle or length shows: its value, text in its place, or (null) nothing but its +. */
export function crossingLabel(mark: CrossingMark | undefined, value: string): string | null {
  if (mark?.text) return mark.text;
  return mark?.value ? value : null;
}

/** An angle's degrees as written: "60°". */
export const crossingDegrees = (a: CrossingAngle) => `${formatMeasure(a.degrees)}°`;
