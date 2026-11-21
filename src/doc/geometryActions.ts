import type { Command } from "./commands";
import { deepEqual } from "./equality";
import { displayName } from "./naming";
import type { DocObject, GeoBackground, Geometry, ObjectId, Point } from "./types";
import { movePoints, type GeoContent } from "../math/geoEdits";
import { describeVertex } from "../math/geoDescribe";
import { formatMeasure } from "../math/geoMeasure";

/** Changes to geometry objects: what's in them, their view and background. Each is one undo step. */
export interface GeometryActions {
  /**
   * Replaces a geometry's points and figures (a shape placed, moved, restyled or
   * deleted), said as `label`. Changes with the same `coalesce` key in quick
   * succession (arrow-key nudges) merge into one undo step.
   */
  setGeometryContent(id: ObjectId, content: GeoContent, label: string, coalesce?: string): boolean;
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

const BACKGROUND_NAMES: Record<GeoBackground, string> = { blank: "blank", dots: "dots", grid: "a grid" };

export function createGeometryActions({ get, execute }: Context): GeometryActions {
  const geometry = (id: ObjectId) => {
    const obj = get(id);
    return obj?.type === "geometry" ? obj : undefined;
  };

  return {
    setGeometryContent(id, content, label, coalesce) {
      const geo = geometry(id);
      if (!geo) return false;
      const patch = {
        ...(deepEqual(geo.geoPoints, content.geoPoints) ? {} : { geoPoints: content.geoPoints }),
        ...(deepEqual(geo.figures, content.figures) ? {} : { figures: content.figures }),
      };
      if (!Object.keys(patch).length) return false;
      return execute({ type: "update", id, patch }, label, coalesce);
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
      const moved = { ...geo, ...movePoints(geo, new Map([[pointId, to]])) };
      return execute(
        { type: "update", id, patch: { geoPoints: moved.geoPoints } },
        `Moved ${describeVertex(moved, pointId)}`,
      );
    },
  };
}
