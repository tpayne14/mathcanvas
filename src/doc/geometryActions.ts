import type { Command } from "./commands";
import { deepEqual } from "./equality";
import { DEFAULT_GEOMETRY_TEXT_SIZE, GEOMETRY_TEXT_SIZES, geometryTextSize } from "./factories";
import { displayName } from "./naming";
import type { CrossingMark, DocObject, GeoBackground, Geometry, LengthUnit, ObjectId, Point } from "./types";
import { movePoints, resolvePoints, type GeoContent } from "../math/geoEdits";
import { describeVertex, UNIT_WORDS } from "../math/geoDescribe";
import {
  constraintNoun,
  constraintOf,
  dropBrokenConstraints,
  keptFigureOf,
  moveKept,
  placeCorners,
} from "../math/geoConstraints";
import { figureName, figurePoints, formatMeasure, pointsById } from "../math/geoMeasure";
import type { Figure } from "./types";

/** Changes to geometry objects: what's in them, their view and background. Each is one undo step. */
export interface GeometryActions {
  /**
   * Replaces a geometry's points and figures (a shape placed, moved, restyled or
   * deleted), said as `label`. Changes with the same `coalesce` key in quick
   * succession (arrow-key nudges) merge into one undo step. A polygon the change
   * leaves no longer what its constraint says (a corner it shares was moved by
   * another shape) is freed of it, and the label says so. `view`: the view moves
   * too, in the same undo step (a big shape placed zooms out to show it).
   */
  setGeometryContent(
    id: ObjectId,
    content: GeoContent,
    label: string,
    coalesce?: string,
    view?: Pick<Geometry, "center" | "unit">,
  ): boolean;
  /** Moves and zooms a geometry's view: the point at its middle, and how many board units a unit is. */
  setGeometryView(id: ObjectId, view: Pick<Geometry, "center" | "unit">, label?: string, coalesce?: string): boolean;
  setGeometryBackground(id: ObjectId, background: GeoBackground): boolean;
  /** Shows its background on the board too, or only in Geometry mode; shown on a blank one, it gets a grid. */
  setBackgroundOnBoard(id: ObjectId, on: boolean): boolean;
  /** Moves one corner to typed coordinates. */
  moveGeoPoint(id: ObjectId, pointId: string, to: Point): boolean;
  /** Dragged corners snap to whole-number side lengths, or go where they're let go. */
  setWholeSides(id: ObjectId, on: boolean): boolean;
  /** One of the three snapping switches: gridline crossings, whole-number sides, whole-number angles. */
  setSnapping(id: ObjectId, which: SnapSwitch, on: boolean): boolean;
  /** The unit its lengths are in (null: none). */
  setLengthUnit(id: ObjectId, unit: LengthUnit | null): boolean;
  /** Each point's coordinates written beside it, or not. */
  setShowCoordinates(id: ObjectId, on: boolean): boolean;
  /** Draws the x and y axes dark and thick (or not). */
  setAxesBold(id: ObjectId, on: boolean): boolean;
  /** How big its letters and measurements are written, in board units (see GEOMETRY_TEXT_SIZES). */
  setGeometryTextSize(id: ObjectId, size: number): boolean;
  /** What one angle or length where lines cross shows (null: nothing but its +), said as `label`. */
  setCrossingMark(id: ObjectId, key: string, mark: CrossingMark | null, label: string): boolean;
}

interface Context {
  get(id: ObjectId): DocObject | undefined;
  execute(command: Command, label: string, coalesce?: string): boolean;
}

/** ". Square ABCD is no longer kept a square", for shapes a change freed of their constraints. */
function freedPhrase(content: GeoContent, freed: readonly Figure[]): string {
  const byId = pointsById(content);
  return freed
    .map((f) => {
      const c = f.type === "polygon" ? f.constraint : undefined;
      const noun = c && f.type === "polygon" ? constraintNoun(c, f.vertexIds.length) : "shape";
      return `. ${figureName(f, byId)} is no longer kept ${/^[aeiou]/.test(noun) ? "an" : "a"} ${noun}`;
    })
    .join("");
}

const BACKGROUND_NAMES: Record<GeoBackground, string> = { blank: "blank", dots: "dots", grid: "a grid" };

/** The four snapping switches in Geometry mode's top bar. */
export type SnapSwitch = "grid" | "sides" | "angles" | "edges";

/** Whether a snapping switch is on for a geometry. */
export function snapping(
  geo: Pick<Geometry, "gridSnap" | "edgeSnap" | "wholeSides" | "wholeAngles">,
  which: SnapSwitch,
): boolean {
  return which === "grid"
    ? geo.gridSnap !== false
    : which === "edges"
      ? geo.edgeSnap !== false
      : which === "sides"
        ? Boolean(geo.wholeSides)
        : Boolean(geo.wholeAngles);
}

export function createGeometryActions({ get, execute }: Context): GeometryActions {
  const geometry = (id: ObjectId) => {
    const obj = get(id);
    return obj?.type === "geometry" ? obj : undefined;
  };

  const actions: GeometryActions = {
    setGeometryContent(id, wanted, label, coalesce, view) {
      const geo = geometry(id);
      if (!geo) return false;
      const { content, freed } = dropBrokenConstraints(resolvePoints(wanted));
      const viewChanged =
        view &&
        view.unit > 0 &&
        Number.isFinite(view.center.x) &&
        Number.isFinite(view.center.y) &&
        (view.unit !== geo.unit || view.center.x !== geo.center.x || view.center.y !== geo.center.y);
      const patch = {
        ...(deepEqual(geo.geoPoints, content.geoPoints) ? {} : { geoPoints: content.geoPoints }),
        ...(deepEqual(geo.figures, content.figures) ? {} : { figures: content.figures }),
        ...(viewChanged ? { center: view.center, unit: view.unit } : {}),
      };
      if (!Object.keys(patch).length) return false;
      return execute({ type: "update", id, patch }, label + freedPhrase(content, freed), coalesce);
    },

    setGeometryView(id, view, label, coalesce) {
      const geo = geometry(id);
      if (!geo || !(view.unit > 0) || !Number.isFinite(view.center.x) || !Number.isFinite(view.center.y)) return false;
      const zoomed = Math.abs(view.unit - geo.unit) > 1e-9;
      return execute(
        { type: "update", id, patch: { center: view.center, unit: view.unit } },
        label ?? `${zoomed ? "Zoomed" : "Moved"} the view of ${displayName(geo)}`,
        coalesce,
      );
    },

    setGeometryBackground(id, background) {
      const geo = geometry(id);
      if (!geo || geo.background === background) return false;
      return execute(
        { type: "update", id, patch: { background } },
        `Made the background of ${displayName(geo)} ${BACKGROUND_NAMES[background]}`,
      );
    },

    setBackgroundOnBoard(id, on) {
      const geo = geometry(id);
      if (!geo || Boolean(geo.backgroundOnBoard) === on) return false;
      const patch =
        on && geo.background === "blank"
          ? { backgroundOnBoard: true, background: "grid" as const }
          : { backgroundOnBoard: on };
      return execute(
        { type: "update", id, patch },
        `${on ? "Showed" : "Hid"} the ${on && geo.background === "dots" ? "dots" : "grid"} of ${displayName(geo)} on the board`,
      );
    },

    setWholeSides(id, on) {
      return actions.setSnapping(id, "sides", on);
    },

    setSnapping(id, which, on) {
      const geo = geometry(id);
      if (!geo || snapping(geo, which) === on) return false;
      const name = displayName(geo);
      const said = {
        grid: on ? `Corners of ${name} snap to the grid` : `Corners of ${name} don't snap to the grid`,
        sides: on ? `Sides of ${name} snap to whole numbers` : `Sides of ${name} are free`,
        angles: on ? `Angles of ${name} snap to whole degrees` : `Angles of ${name} are free`,
        edges: on ? `Corners of ${name} snap to the edges of other shapes` : `Corners of ${name} don't snap to edges`,
      }[which];
      // Each is kept only when it isn't the usual: grid or edge snapping off, whole sides or angles on.
      const key =
        which === "grid"
          ? "gridSnap"
          : which === "edges"
            ? "edgeSnap"
            : which === "sides"
              ? "wholeSides"
              : "wholeAngles";
      const onByDefault = which === "grid" || which === "edges";
      const usual = onByDefault ? on : !on;
      return execute(
        usual
          ? { type: "update", id, patch: {}, clear: [key] }
          : { type: "update", id, patch: { [key]: !onByDefault } },
        said,
      );
    },

    setLengthUnit(id, unit) {
      const geo = geometry(id);
      if (!geo || (geo.lengthUnit ?? null) === unit) return false;
      return execute(
        unit
          ? { type: "update", id, patch: { lengthUnit: unit } }
          : { type: "update", id, patch: {}, clear: ["lengthUnit"] },
        unit
          ? `Lengths of ${displayName(geo)} are in ${UNIT_WORDS[unit]}`
          : `Lengths of ${displayName(geo)} have no unit`,
      );
    },

    setShowCoordinates(id, on) {
      const geo = geometry(id);
      if (!geo || Boolean(geo.showCoordinates) === on) return false;
      return execute(
        on
          ? { type: "update", id, patch: { showCoordinates: true } }
          : { type: "update", id, patch: {}, clear: ["showCoordinates"] },
        on
          ? `Showed the coordinates of the points of ${displayName(geo)}`
          : `Hid the coordinates of ${displayName(geo)}`,
      );
    },

    setAxesBold(id, on) {
      const geo = geometry(id);
      if (!geo || Boolean(geo.axesBold) === on) return false;
      return execute(
        on ? { type: "update", id, patch: { axesBold: true } } : { type: "update", id, patch: {}, clear: ["axesBold"] },
        on ? `Made the axes of ${displayName(geo)} bold` : `Made the axes of ${displayName(geo)} plain`,
      );
    },

    setGeometryTextSize(id, size) {
      const geo = geometry(id);
      if (!geo || !(size > 0) || !Number.isFinite(size) || geometryTextSize(geo) === size) return false;
      const name = GEOMETRY_TEXT_SIZES.find((c) => c.value === size)?.label ?? formatMeasure(size);
      // The usual size is left out: missing means the default.
      return execute(
        size === DEFAULT_GEOMETRY_TEXT_SIZE
          ? { type: "update", id, patch: {}, clear: ["textSize"] }
          : { type: "update", id, patch: { textSize: size } },
        `Set the text size of ${displayName(geo)} to ${name}`,
      );
    },

    setCrossingMark(id, key, mark, label) {
      const geo = geometry(id);
      if (!geo) return false;
      const { [key]: before, ...others } = geo.crossingMarks ?? {};
      const kept = mark && Object.keys(mark).length ? mark : null;
      if (deepEqual(before ?? null, kept)) return false;
      const all = kept ? { ...others, [key]: kept } : others;
      return execute(
        Object.keys(all).length
          ? { type: "update", id, patch: { crossingMarks: all } }
          : { type: "update", id, patch: {}, clear: ["crossingMarks"] },
        label,
      );
    },

    moveGeoPoint(id, pointId, to) {
      const geo = geometry(id);
      const point = geo?.geoPoints.find((p) => p.id === pointId);
      if (!geo || !point || point.rule || !Number.isFinite(to.x) || !Number.isFinite(to.y)) return false;
      if (formatMeasure(point.x) === formatMeasure(to.x) && formatMeasure(point.y) === formatMeasure(to.y))
        return false;
      // A corner of a shape kept as a rectangle, a rhombus… moves the others to keep it.
      const kept = keptFigureOf(geo, pointId);
      const c = kept && constraintOf(kept.figure);
      const placed =
        kept && c
          ? placeCorners(
              geo,
              kept.figure,
              moveKept(c, figurePoints(kept.figure, pointsById(geo)), kept.index, to, { whole: false, capture: 0 })
                .corners,
            )
          : movePoints(geo, new Map([[pointId, to]]));
      const { content, freed } = dropBrokenConstraints(placed);
      const moved = { ...geo, ...content };
      return execute(
        { type: "update", id, patch: { geoPoints: moved.geoPoints, figures: moved.figures } },
        `Moved ${describeVertex(moved, pointId)}${freedPhrase(moved, freed)}`,
      );
    },
  };
  return actions;
}
