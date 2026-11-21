import type { Command } from "./commands";
import { deepEqual } from "./equality";
import { displayName } from "./naming";
import type { DocObject, GeoBackground, Geometry, ObjectId, Point } from "./types";
import { movePoints, type GeoContent } from "../math/geoEdits";
import { describeVertex } from "../math/geoDescribe";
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
  /** Moves one corner to typed coordinates. */
  moveGeoPoint(id: ObjectId, pointId: string, to: Point): boolean;
  /** Dragged corners snap to whole-number side lengths, or go where they're let go. */
  setWholeSides(id: ObjectId, on: boolean): boolean;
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

export function createGeometryActions({ get, execute }: Context): GeometryActions {
  const geometry = (id: ObjectId) => {
    const obj = get(id);
    return obj?.type === "geometry" ? obj : undefined;
  };

  return {
    setGeometryContent(id, wanted, label, coalesce, view) {
      const geo = geometry(id);
      if (!geo) return false;
      const { content, freed } = dropBrokenConstraints(wanted);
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

    setWholeSides(id, on) {
      const geo = geometry(id);
      if (!geo || Boolean(geo.wholeSides) === on) return false;
      const said = on ? `Sides of ${displayName(geo)} snap to whole numbers` : `Sides of ${displayName(geo)} are free`;
      // Off, the field goes: missing means free.
      return execute(
        on
          ? { type: "update", id, patch: { wholeSides: true } }
          : { type: "update", id, patch: {}, clear: ["wholeSides"] },
        said,
      );
    },

    moveGeoPoint(id, pointId, to) {
      const geo = geometry(id);
      const point = geo?.geoPoints.find((p) => p.id === pointId);
      if (!geo || !point || !Number.isFinite(to.x) || !Number.isFinite(to.y)) return false;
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
}
