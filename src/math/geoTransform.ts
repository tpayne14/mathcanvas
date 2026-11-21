/**
 * Transformations (docs/geometry-spec.md, section 7): turning a shape about a
 * point, flipping it across a line, sliding it by a vector, and dilating it
 * from a point. Each makes a
 * copy by default, its points named with primes (A′, B′, C′) as a textbook
 * names an image, or moves the shape itself. Pure.
 */
import type { GeoPoint, Point } from "../doc/types";
import { duplicateFigures, movePoints, nextPointNames, pointsOfFigures, type GeoContent } from "./geoEdits";
import { formatCoords, formatMeasure, pointsById } from "./geoMeasure";
import { groupName } from "./geoDescribe";

export type Transform =
  /** Turned `degrees` counterclockwise (negative: clockwise) about `about`, said as `aboutName` ("its middle", "point C"). */
  | { readonly kind: "rotate"; readonly degrees: number; readonly about: Point; readonly aboutName: string }
  /** Flipped across the line through `a` and `b`, said as `acrossName` ("the y-axis", "side DE"). */
  | { readonly kind: "reflect"; readonly a: Point; readonly b: Point; readonly acrossName: string }
  | { readonly kind: "translate"; readonly dx: number; readonly dy: number }
  /** Grown (or shrunk) by `factor` away from (or toward) `center`, said as `centerName`: a dilation. */
  | { readonly kind: "dilate"; readonly factor: number; readonly center: Point; readonly centerName: string };

/** Where a transformation takes a point. */
export function applyTransform(t: Transform, p: Point): Point {
  switch (t.kind) {
    case "rotate": {
      const r = (t.degrees * Math.PI) / 180;
      const dx = p.x - t.about.x;
      const dy = p.y - t.about.y;
      // Quarter turns land exactly, not 1e-16 off.
      const cos = Math.round(Math.cos(r) * 1e12) / 1e12;
      const sin = Math.round(Math.sin(r) * 1e12) / 1e12;
      return { x: t.about.x + dx * cos - dy * sin, y: t.about.y + dx * sin + dy * cos };
    }
    case "reflect": {
      const ux = t.b.x - t.a.x;
      const uy = t.b.y - t.a.y;
      const l2 = ux * ux + uy * uy;
      if (l2 < 1e-24) return p;
      const k = ((p.x - t.a.x) * ux + (p.y - t.a.y) * uy) / l2;
      const fx = t.a.x + ux * k;
      const fy = t.a.y + uy * k;
      return { x: 2 * fx - p.x, y: 2 * fy - p.y };
    }
    case "translate":
      return { x: p.x + t.dx, y: p.y + t.dy };
    case "dilate":
      return { x: t.center.x + (p.x - t.center.x) * t.factor, y: t.center.y + (p.y - t.center.y) * t.factor };
  }
}

/** What a transformation did, in words: "turned 90 degrees counterclockwise about its middle". */
export function transformPhrase(t: Transform): string {
  switch (t.kind) {
    case "rotate": {
      const way = t.degrees < 0 ? "clockwise" : "counterclockwise";
      const turn = Math.abs(t.degrees) % 360 === 180 ? "" : ` ${way}`;
      return `turned ${formatMeasure(Math.abs(t.degrees))} degrees${turn} about ${t.aboutName}`;
    }
    case "reflect":
      return `flipped across ${t.acrossName}`;
    case "translate":
      return `slid by ${formatCoords({ x: t.dx, y: t.dy })}`;
    case "dilate":
      return `dilated by a scale factor of ${formatMeasure(t.factor)} from ${t.centerName}`;
  }
}

/**
 * The name an image's point takes: its original's with a prime (A′), or two
 * (A″) if that's taken, or else the next free letter.
 */
export function primeName(original: GeoPoint, taken: readonly string[]): string {
  for (const mark of ["′", "″", "‴"]) {
    const name = `${original.name.replace(/[′″‴]+$/, "")}${mark}`;
    if (name !== original.name && !taken.includes(name) && !original.name.endsWith(mark)) return name;
  }
  return nextPointNames(
    taken.map((name) => ({ id: name, name, x: 0, y: 0 })),
    1,
  )[0]!;
}

/**
 * Shapes transformed: copies of them (`copy`, the default), named with primes,
 * or the shapes themselves (a corner they share with another shape takes that
 * one with it). Constructed points follow. Gives the new content, the ids of
 * the shapes transformed (the copies, when copying), and what was done in words.
 */
export function transformFigures(
  content: GeoContent,
  figureIds: readonly string[],
  t: Transform,
  copy: boolean,
  newId: () => string,
): { content: GeoContent; ids: string[]; label: string } {
  const before = content.figures.filter((f) => figureIds.includes(f.id));
  const who = groupName(before, pointsById(content));
  const made = copy
    ? duplicateFigures(content, figureIds, { x: 0, y: 0 }, newId, primeName)
    : { content, ids: [...figureIds] };
  const byId = pointsById(made.content);
  const to = new Map<string, Point>();
  for (const id of pointsOfFigures(made.content, made.ids)) {
    const p = byId.get(id);
    if (p && !p.rule) to.set(id, applyTransform(t, p));
  }
  const moved = movePoints(made.content, to);
  // A dilation grows a circle's radius too.
  const next =
    t.kind === "dilate"
      ? {
          ...moved,
          figures: moved.figures.map((f) =>
            f.type === "circle" && made.ids.includes(f.id) ? { ...f, radius: f.radius * Math.abs(t.factor) } : f,
          ),
        }
      : moved;
  const after = next.figures.filter((f) => made.ids.includes(f.id));
  const phrase = transformPhrase(t);
  const label = copy
    ? `Made ${groupName(after, pointsById(next))}: ${who} ${phrase}`
    : `${who.charAt(0).toUpperCase()}${who.slice(1)} ${phrase}`;
  return { content: next, ids: made.ids, label };
}
