import { useId, useState, type FormEvent, type ReactNode } from "react";
import type { Figure, GeoPoint, LengthUnit, Point } from "../../doc/types";
import { angleSum, areaText, lengthText } from "../../math/geoDescribe";
import { isGuide } from "../../math/geoEdits";
import { figureName, figurePoints, formatMeasure, perimeter, polygonArea, sidesCross } from "../../math/geoMeasure";
import { parseAngle } from "../../math/geoSolve";
import type { Transform } from "../../math/geoTransform";
import { parseTypedNumber } from "../../math/format";
import { Button } from "../Button";
import { NumberField } from "../fields";
import { UNIT_OPTIONS } from "./units";

const INPUT =
  "min-h-(--mc-target) w-20 rounded-md border-2 border-border bg-bg px-2 py-1 text-base text-fg placeholder:text-muted";
const SELECT = "min-h-(--mc-target) max-w-full rounded-md border-2 border-border bg-bg px-2 py-1 text-base text-fg";

/** A folded part of a shape's options: its heading opens it (native, so Enter and Space work). */
function Section({ title, children, testId }: { title: string; children: ReactNode; testId: string }) {
  return (
    <details className="group rounded-md border-2 border-border" data-testid={testId}>
      <summary className="flex min-h-(--mc-target) cursor-pointer items-center px-2 font-semibold">{title}</summary>
      <div className="flex flex-col gap-2 p-2 pt-0">{children}</div>
    </details>
  );
}

/**
 * Measures: each polygon's perimeter, area and what its angles add up to (in
 * the geometry's unit), Show the angle sum on it, and the geometry's unit.
 */
export function MeasuresSection({
  selected,
  byId,
  unit,
  onUnit,
  angleSumShown,
  onAngleSum,
}: {
  selected: readonly Figure[];
  byId: ReadonlyMap<string, GeoPoint>;
  unit: LengthUnit | undefined;
  onUnit(unit: LengthUnit | null): void;
  angleSumShown: boolean;
  onAngleSum(on: boolean): void;
}) {
  const unitId = useId();
  const polygons = selected.filter((f) => f.type === "polygon");
  return (
    <Section title="Measures" testId="measures-section">
      {polygons.map((f) => {
        const corners = figurePoints(f, byId);
        const crossing = sidesCross(corners);
        return (
          <p key={f.id} className="text-sm" data-testid="measures">
            {polygons.length > 1 ? <strong>{figureName(f, byId)}: </strong> : null}
            Perimeter {lengthText(perimeter(corners), unit)}
            {crossing ? null : (
              <>
                {" · "}Area {areaText(polygonArea(corners), unit, true)}
                {" · "}Angles add up to {formatMeasure(angleSum(corners.length))}°
              </>
            )}
          </p>
        );
      })}
      {polygons.length ? (
        <Button
          variant="tool"
          aria-pressed={angleSumShown}
          className="self-start"
          onClick={() => onAngleSum(!angleSumShown)}
        >
          Show the angle sum
        </Button>
      ) : null}
      <div className="flex flex-col gap-1">
        <label htmlFor={unitId} className="text-sm font-semibold">
          Units (the whole geometry)
        </label>
        <select
          id={unitId}
          className={SELECT}
          value={unit ?? ""}
          onChange={(e) => onUnit(e.target.value === "" ? null : (e.target.value as LengthUnit))}
        >
          {UNIT_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
    </Section>
  );
}

/** A line a shape can be flipped across: through `a` and `b`, said as `name`. */
export interface LineChoice {
  readonly key: string;
  readonly name: string;
  readonly a: Point;
  readonly b: Point;
  /** A side's or line's two points, by id (none for an axis or a line through the middle). */
  readonly ids?: readonly [string, string];
}

/**
 * Turn, flip or slide: a copy (Make a copy, on to start with) or the shapes
 * themselves, turned by 90, −90 or 180 degrees or any typed angle about their
 * middle or a point; flipped across a line through their middle, an axis, or
 * any side or line; slid by a typed x and y. Each is one undo step.
 */
export function TransformSection({
  points,
  lines,
  middle,
  onTransform,
}: {
  /** Points they can be turned about (the geometry's, not guides). */
  points: readonly GeoPoint[];
  lines: readonly LineChoice[];
  /** The middle of the shapes selected. */
  middle: Point;
  onTransform(t: Transform, copy: boolean): void;
}) {
  const ids = {
    copy: useId(),
    degrees: useId(),
    about: useId(),
    across: useId(),
    dx: useId(),
    dy: useId(),
    error: useId(),
  };
  const [copy, setCopy] = useState(true);
  const [degrees, setDegrees] = useState("45");
  const [about, setAbout] = useState("middle");
  const [across, setAcross] = useState(lines[0]?.key ?? "");
  const [dx, setDx] = useState("2");
  const [dy, setDy] = useState("0");
  const [error, setError] = useState("");
  const center = (): { at: Point; name: string } => {
    const p = points.find((q) => q.id === about);
    return p ? { at: p, name: `point ${p.name}` } : { at: middle, name: "its middle" };
  };
  const turn = (by: number) => {
    setError("");
    const c = center();
    onTransform({ kind: "rotate", degrees: by, about: c.at, aboutName: c.name }, copy);
  };
  const typedTurn = (e: FormEvent) => {
    e.preventDefault();
    const t = degrees.trim().replace(/°|degrees?/gi, "");
    const negative = t.startsWith("-") || t.startsWith("−");
    const read = parseAngle(t.replace(/^[-−]/, ""));
    if ("error" in read) {
      setError("Type how many degrees to turn, like 45, or −45 to turn clockwise.");
      return;
    }
    turn(negative ? -read.value : read.value);
  };
  const flip = (e: FormEvent) => {
    e.preventDefault();
    const line = lines.find((l) => l.key === across);
    if (!line) return;
    setError("");
    onTransform({ kind: "reflect", a: line.a, b: line.b, acrossName: line.name }, copy);
  };
  const slide = (e: FormEvent) => {
    e.preventDefault();
    const x = parseTypedNumber(dx);
    const y = parseTypedNumber(dy);
    if (x === null || y === null) {
      setError("Type how far to slide across and up, like 3 and −2.");
      return;
    }
    setError("");
    onTransform({ kind: "translate", dx: x, dy: y }, copy);
  };
  return (
    <Section title="Turn, flip or slide" testId="transform-section">
      <label htmlFor={ids.copy} className="flex min-h-(--mc-target) items-center gap-2 text-sm">
        <input
          id={ids.copy}
          type="checkbox"
          className="size-5"
          checked={copy}
          onChange={(e) => setCopy(e.target.checked)}
        />
        Make a copy (the image), leaving the shape where it is
      </label>
      <div className="flex flex-col gap-1">
        <label htmlFor={ids.about} className="text-sm font-semibold">
          Turn about
        </label>
        <select id={ids.about} className={SELECT} value={about} onChange={(e) => setAbout(e.target.value)}>
          <option value="middle">Its middle</option>
          {points.map((p) => (
            <option key={p.id} value={p.id}>
              Point {p.name}
            </option>
          ))}
        </select>
      </div>
      <div role="group" aria-label="Turn" className="flex flex-wrap gap-1">
        <Button onClick={() => turn(90)}>Turn 90° left</Button>
        <Button onClick={() => turn(-90)}>Turn 90° right</Button>
        <Button onClick={() => turn(180)}>Turn 180°</Button>
      </div>
      <form onSubmit={typedTurn} className="flex flex-wrap items-end gap-2">
        <div className="flex flex-col gap-1">
          <label htmlFor={ids.degrees} className="text-sm font-semibold">
            Degrees (left)
          </label>
          <input
            id={ids.degrees}
            className={INPUT}
            inputMode="decimal"
            autoComplete="off"
            value={degrees}
            onChange={(e) => setDegrees(e.target.value)}
          />
        </div>
        <Button type="submit">Turn</Button>
      </form>
      <form onSubmit={flip} className="flex flex-wrap items-end gap-2 border-t-2 border-border pt-2">
        <div className="flex min-w-0 flex-col gap-1">
          <label htmlFor={ids.across} className="text-sm font-semibold">
            Flip across
          </label>
          <select id={ids.across} className={SELECT} value={across} onChange={(e) => setAcross(e.target.value)}>
            {lines.map((l) => (
              <option key={l.key} value={l.key}>
                {l.name.charAt(0).toUpperCase() + l.name.slice(1)}
              </option>
            ))}
          </select>
        </div>
        <Button type="submit">Flip</Button>
      </form>
      <form onSubmit={slide} className="flex flex-wrap items-end gap-2 border-t-2 border-border pt-2">
        <div className="flex flex-col gap-1">
          <label htmlFor={ids.dx} className="text-sm font-semibold">
            Slide across
          </label>
          <input
            id={ids.dx}
            className={INPUT}
            inputMode="decimal"
            autoComplete="off"
            value={dx}
            onChange={(e) => setDx(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={ids.dy} className="text-sm font-semibold">
            and up
          </label>
          <input
            id={ids.dy}
            className={INPUT}
            inputMode="decimal"
            autoComplete="off"
            value={dy}
            onChange={(e) => setDy(e.target.value)}
          />
        </div>
        <Button type="submit">Slide</Button>
      </form>
      {error ? (
        <p id={ids.error} role="alert" className="text-sm font-semibold text-danger">
          {error}
        </p>
      ) : null}
    </Section>
  );
}

/**
 * Coordinates: each point of the shape with its x and y to type (y going up),
 * the typed alternative to dragging. A constructed point says what it follows.
 */
export function CornersSection({
  figure,
  byId,
  describe,
  onMove,
}: {
  figure: Figure;
  byId: ReadonlyMap<string, GeoPoint>;
  /** A constructed point in words ("Point D, the midpoint of AB…"). */
  describe(pointId: string): string;
  onMove(pointId: string, to: Point): void;
}) {
  return (
    <Section title="Coordinates" testId="corners-section">
      {figurePoints(figure, byId).map((p) =>
        isGuide(p) ? null : p.rule ? (
          <p key={p.id} className="text-sm">
            {describe(p.id)}.
          </p>
        ) : (
          <div key={p.id} role="group" aria-label={`Point ${p.name}`} className="grid grid-cols-2 gap-2">
            <NumberField label={`${p.name}: x`} value={p.x} step={1} onCommit={(x) => onMove(p.id, { x, y: p.y })} />
            <NumberField label={`${p.name}: y`} value={p.y} step={1} onCommit={(y) => onMove(p.id, { x: p.x, y })} />
          </div>
        ),
      )}
      <p className="text-sm text-muted">x grows to the right, y grows upward.</p>
    </Section>
  );
}
