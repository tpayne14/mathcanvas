import type { Figure, GeoPoint, Point } from "../../doc/types";
import { constraintNoun, constraintOf } from "../../math/geoConstraints";
import { ARC_MAX, ARC_MIN, degreesText, marksOf } from "../../math/geoMarks";
import { angleBetween, centroid, distanceBetween, figurePoints, formatMeasure } from "../../math/geoMeasure";

const INK = "#1e1e1e";

type ToBox = (p: Point) => { x: number; y: number };

/** Text with a halo in the page's color, so lines under it don't blur it. */
function Haloed({
  at,
  size,
  children,
  testId,
  weight = 700,
  fill = INK,
}: {
  at: { x: number; y: number };
  size: number;
  children: string;
  testId?: string;
  weight?: number;
  fill?: string;
}) {
  return (
    <text
      data-testid={testId}
      x={at.x}
      y={at.y}
      fontSize={size}
      fontWeight={weight}
      textAnchor="middle"
      dominantBaseline="central"
      fill={fill}
      stroke="#ffffff"
      strokeWidth={Math.max(2.5, size / 4.5)}
      strokeLinejoin="round"
      paintOrder="stroke"
    >
      {children}
    </text>
  );
}

/** Points along an arc about `v` from angle `from` turning by `sweep` (radians, either way). */
function arcPoints(v: { x: number; y: number }, r: number, from: number, sweep: number): string {
  const steps = Math.max(4, Math.ceil(Math.abs(sweep) / (Math.PI / 30)));
  return Array.from({ length: steps + 1 }, (_, s) => {
    const a = from + (sweep * s) / steps;
    return `${v.x + r * Math.cos(a)},${v.y + r * Math.sin(a)}`;
  }).join(" ");
}

/** The turn from direction `from` to direction `to` the short way round (radians, −π to π). */
function shortTurn(from: number, to: number): number {
  let d = to - from;
  while (d <= -Math.PI) d += 2 * Math.PI;
  while (d > Math.PI) d -= 2 * Math.PI;
  return d;
}

/**
 * In Geometry mode, a small lock and what a shape is kept as ("right
 * triangle", "rectangle") in its middle, faint, so it's plain from the shapes
 * alone which ones keep their shape as they're dragged. Screen pixels per
 * drawing unit is `scale`, so it stays small however big the view is drawn.
 */
export function KeptBadges({
  figures,
  byId,
  toBox,
  scale,
  textSize,
}: {
  figures: readonly Figure[];
  byId: ReadonlyMap<string, GeoPoint>;
  toBox: ToBox;
  scale: number;
  textSize: number;
}) {
  const size = 13 / scale;
  return (
    <g data-testid="kept-badges" pointerEvents="none">
      {figures.map((f) => {
        const c = constraintOf(f);
        if (!c || f.type !== "polygon") return null;
        const corners = figurePoints(f, byId);
        if (corners.length < 3) return null;
        const noun = constraintNoun(c, corners.length);
        const middle = toBox(centroid(corners));
        // Below what's already written in the middle (its angle sum, or its area).
        const marks = marksOf(f);
        const below = marks.angleSum || marks.areaShown ? textSize * 0.9 + size : 0;
        const at = { x: middle.x, y: middle.y + below };
        const width = noun.length * size * 0.52;
        const icon = size * 0.95;
        const left = at.x - (width + icon * 1.15) / 2;
        return (
          <g key={f.id} data-testid="kept-badge" data-kept={c.kind} opacity={0.75}>
            {/* A padlock, drawn to the left of the words. */}
            <g
              transform={`translate(${left} ${at.y - icon / 2}) scale(${icon / 24})`}
              fill="none"
              stroke={f.style.color}
              strokeWidth={2.6}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <rect x={4} y={11} width={16} height={11} rx={2} fill="#ffffff" />
              <path d="M8 11V7a4 4 0 0 1 8 0v4" />
            </g>
            <text
              x={left + icon * 1.15}
              y={at.y}
              fontSize={size}
              fontWeight={600}
              dominantBaseline="central"
              fill={f.style.color}
              stroke="#ffffff"
              strokeWidth={size / 4}
              strokeLinejoin="round"
              paintOrder="stroke"
            >
              {noun}
            </text>
          </g>
        );
      })}
    </g>
  );
}

/**
 * The Measure tool's reading, drawn on the shapes: dashes marching along from
 * point to point (and round an arc at the middle point, for an angle), the
 * points ringed, and the value written where a side's length or an angle's
 * degrees would be.
 */
export function MeasureOverlay({
  points,
  toBox,
  textScale,
}: {
  points: readonly Point[];
  toBox: ToBox;
  textScale: number;
}) {
  if (!points.length) return null;
  const boxed = points.map(toBox);
  const line = boxed.map((p) => `${p.x},${p.y}`).join(" ");
  const ants = { strokeDasharray: "8 6", className: "mc-ants" } as const;
  let arc: string | null = null;
  let label: { at: { x: number; y: number }; text: string } | null = null;
  if (points.length === 2) {
    const [a, b] = boxed as [{ x: number; y: number }, { x: number; y: number }];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    // Set out from the middle of the line, on its upper side (its right, when it's upright).
    let n = { x: (a.y - b.y) / len, y: (b.x - a.x) / len };
    if (n.y > 0 || (Math.abs(n.y) < 1e-9 && n.x < 0)) n = { x: -n.x, y: -n.y };
    const out = 20 * textScale;
    label = {
      at: { x: (a.x + b.x) / 2 + n.x * out, y: (a.y + b.y) / 2 + n.y * out },
      text: formatMeasure(distanceBetween(points[0]!, points[1]!)),
    };
  } else if (points.length === 3) {
    const [a, v, c] = boxed as [{ x: number; y: number }, { x: number; y: number }, { x: number; y: number }];
    const r = Math.min(
      ARC_MAX + 6,
      Math.max(ARC_MIN + 6, 0.3 * Math.min(Math.hypot(a.x - v.x, a.y - v.y), Math.hypot(c.x - v.x, c.y - v.y))),
    );
    const from = Math.atan2(a.y - v.y, a.x - v.x);
    const sweep = shortTurn(from, Math.atan2(c.y - v.y, c.x - v.x));
    arc = arcPoints(v, r, from, sweep);
    const middle = from + sweep / 2;
    const out = r + 18 * textScale;
    label = {
      at: { x: v.x + out * Math.cos(middle), y: v.y + out * Math.sin(middle) },
      text: degreesText(angleBetween(points[0]!, points[1]!, points[2]!)),
    };
  }
  return (
    <g data-testid="measure-overlay" pointerEvents="none" fill="none" strokeLinecap="round">
      {/* A pale line under the dashes, so they show on any color. */}
      {boxed.length > 1 ? <polyline points={line} stroke="#ffffff" strokeWidth={5} /> : null}
      {boxed.length > 1 ? (
        <polyline data-testid="measure-line" points={line} stroke={INK} strokeWidth={2.5} {...ants} />
      ) : null}
      {arc ? (
        <>
          <polyline points={arc} stroke="#ffffff" strokeWidth={5} />
          <polyline data-testid="measure-arc" points={arc} stroke={INK} strokeWidth={2.5} {...ants} />
        </>
      ) : null}
      {boxed.map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y} r={13} stroke={INK} strokeWidth={2.5} />
      ))}
      {label ? (
        <Haloed at={label.at} size={17 * textScale} testId="measure-value">
          {label.text}
        </Haloed>
      ) : null}
    </g>
  );
}

/**
 * An angle bisector's two halves, each with its arc and its degrees (its
 * options turn them on and off). The arcs sit outside the angle's own.
 */
export function BisectorHalves({
  figures,
  byId,
  toBox,
  textScale,
}: {
  figures: readonly Figure[];
  byId: ReadonlyMap<string, GeoPoint>;
  toBox: ToBox;
  textScale: number;
}) {
  return (
    <g data-testid="bisector-halves" pointerEvents="none">
      {figures.map((f) => {
        if (f.type !== "segment" || !f.halves) return null;
        const guide = byId.get(f.bId);
        const rule = guide?.rule;
        if (!guide || rule?.kind !== "bisector") return null;
        const [v, a, c] = [byId.get(rule.vertex), byId.get(rule.a), byId.get(rule.c)];
        if (!v || !a || !c) return null;
        const angle = rule.reflex ? 360 - angleBetween(a, v, c) : angleBetween(a, v, c);
        if (angle < 1e-6) return null;
        const [bv, ba, bc, bg] = [toBox(v), toBox(a), toBox(c), toBox(guide)];
        const ray = Math.atan2(bg.y - bv.y, bg.x - bv.x);
        const shorter = Math.min(Math.hypot(ba.x - bv.x, ba.y - bv.y), Math.hypot(bc.x - bv.x, bc.y - bv.y));
        // Outside the corner's own arc (16 to 34 drawing units), so the two don't sit on each other.
        const r = Math.min(ARC_MAX + 22, Math.max(ARC_MIN + 22, 0.42 * shorter));
        const text = degreesText(angle / 2);
        const size = 14 * textScale;
        const sweeps = [ba, bc].map((side) => shortTurn(ray, Math.atan2(side.y - bv.y, side.x - bv.x)));
        // Each half's degrees go along its middle, out past its arc, and further out still if they'd sit on
        // each other or on the corner's own degrees (written on the ray, just past the corner's arc).
        const box = (at: { x: number; y: number }, chars: number, h: number) => ({
          x: at.x,
          y: at.y,
          w: chars * h * 0.58 + 4,
          h: h * 1.15,
        });
        const overlap = (p: ReturnType<typeof box>, q: ReturnType<typeof box>) =>
          Math.abs(p.x - q.x) * 2 < p.w + q.w && Math.abs(p.y - q.y) * 2 < p.h + q.h;
        const own = degreesText(angle);
        const ownOut = ARC_MAX + 17 * textScale;
        const ownBox = box(
          { x: bv.x + ownOut * Math.cos(ray), y: bv.y + ownOut * Math.sin(ray) },
          own.length,
          15 * textScale,
        );
        const place = (d: number) =>
          sweeps.map((sweep) => {
            const middle = ray + sweep / 2;
            return { x: bv.x + d * Math.cos(middle), y: bv.y + d * Math.sin(middle) };
          });
        let out = r + 16 * textScale;
        let spots = place(out);
        for (let tries = 0; tries < 80; tries++) {
          const [p, q] = spots.map((at) => box(at, text.length, size)) as [
            ReturnType<typeof box>,
            ReturnType<typeof box>,
          ];
          if (!overlap(p, q) && !overlap(p, ownBox) && !overlap(q, ownBox)) break;
          out += 4;
          spots = place(out);
        }
        return (
          <g key={f.id} data-testid="bisector-half-angles" fill="none" stroke={f.style.color} strokeWidth={2.5}>
            {sweeps.map((sweep, k) => (
              <g key={k}>
                <polyline points={arcPoints(bv, r, ray, sweep)} strokeLinecap="round" />
                <Haloed at={spots[k]!} size={size} testId="half-angle" weight={600}>
                  {text}
                </Haloed>
              </g>
            ))}
          </g>
        );
      })}
    </g>
  );
}
