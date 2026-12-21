import { Trash, Triangle } from "lucide-react";
import { GROUP, GROUP_TITLE } from "./sections";
import type { WorkspaceActions } from "../../doc/actions";
import { geometryTextSize } from "../../doc/factories";
import type { GeoBackground, Geometry } from "../../doc/types";
import { describeFigure, describeVertex, removedLabel } from "../../math/geoDescribe";
import { UNIT_OPTIONS } from "../geometry/units";
import { GEOMETRY_TEXT_SIZES } from "../../doc/factories";
import { TextSizeControl } from "./TextSizeControl";
import { isGuide, removeFigures } from "../../math/geoEdits";
import { figureName, figurePoints, pointsById } from "../../math/geoMeasure";
import { Button } from "../base";
import { NumberField } from "../fields";
import { ChoiceField } from "./ChoiceField";
import { Switch } from "../base/Switch";
import { rememberTextSize } from "../../settings/settings";

const ICON = 20;

/** The sizes of a geometry's letters, with the current size too if it's none of them (set in a file). */
function textSizeChoices(current: number) {
  const choices: { value: number; label?: string }[] = GEOMETRY_TEXT_SIZES.map((c) => ({
    value: c.value,
    label: c.label,
  }));
  return choices.some((c) => c.value === current) ? choices : [...choices, { value: current }];
}

const BACKGROUNDS: { value: GeoBackground; label: string }[] = [
  { value: "grid", label: "Unit grid" },
  { value: "dots", label: "Dots" },
  { value: "blank", label: "Blank" },
];

/** A geometry's look, in Details' Look section: its background, axes, units and the size of its letters. */
export function GeometryLook({ geometry, actions }: { geometry: Geometry; actions: WorkspaceActions }) {
  return (
    <>
      <ChoiceField
        label="Background"
        hint="In Geometry mode, and on the board when it's shown there."
        value={geometry.background}
        options={BACKGROUNDS}
        onChange={(background) => actions.setGeometryBackground(geometry.id, background)}
      />
      <Switch
        label="Show it on the board"
        description="Off, the shapes are drawn on their own on the board. On a blank background, this turns on a grid."
        checked={Boolean(geometry.backgroundOnBoard)}
        onCheckedChange={(on) => actions.setBackgroundOnBoard(geometry.id, on)}
        data-testid="geometry-background-on-board"
      />
      <Switch
        label="Bold axes"
        description="Draw the x and y axes dark and thick, where they're in view."
        checked={Boolean(geometry.axesBold)}
        onCheckedChange={(on) => actions.setAxesBold(geometry.id, on)}
        data-testid="geometry-axes-bold"
      />
      <ChoiceField
        label="Units"
        value={geometry.lengthUnit ?? ""}
        options={UNIT_OPTIONS}
        onChange={(unit) => actions.setLengthUnit(geometry.id, unit === "" ? null : unit)}
      />
      <TextSizeControl
        label="Text size"
        value={geometryTextSize(geometry)}
        options={textSizeChoices(geometryTextSize(geometry))}
        onChange={(size) => {
          rememberTextSize("geometry", size);
          actions.setGeometryTextSize(geometry.id, size);
        }}
      />
    </>
  );
}

/**
 * A geometry's details: Geometry mode, and each shape with its
 * corners' coordinates to type (y going up), so every shape can be placed and
 * reshaped without dragging. Each typed value is one undo step.
 */
export function GeometryDetails({
  geometry,
  actions,
  registerFirstField,
  onGeometry,
}: {
  geometry: Geometry;
  actions: WorkspaceActions;
  registerFirstField(el: HTMLElement | null): void;
  /** Opens it in Geometry mode. */
  onGeometry?(): void;
}) {
  const byId = pointsById(geometry);
  return (
    <div className="flex flex-col gap-4">
      {onGeometry ? (
        <Button
          variant="primary"
          icon={<Triangle size={ICON} />}
          onClick={onGeometry}
          className="self-start"
          ref={registerFirstField}
        >
          Open geometry
        </Button>
      ) : null}
      {geometry.figures.length ? null : (
        <p className="text-muted">No shapes yet. Open Geometry mode to add triangles, quadrilaterals and polygons.</p>
      )}
      {geometry.figures.map((figure) => {
        const name = figureName(figure, byId);
        return (
          // min-w-0: a fieldset is never narrower than its contents by default.
          <fieldset key={figure.id} className={GROUP} data-testid="geometry-figure">
            <legend className={GROUP_TITLE}>{name}</legend>
            <p className="text-sm text-muted">{describeFigure(figure, byId, geometry.lengthUnit)}.</p>
            {figurePoints(figure, byId).map((p) =>
              // A guide sets a constructed line's direction; a constructed point follows others.
              isGuide(p) ? null : p.rule ? (
                <p key={p.id} className="text-sm">
                  {describeVertex(geometry, p.id)}.
                </p>
              ) : (
                <div key={p.id} role="group" aria-label={`Vertex ${p.name}`} className="grid grid-cols-2 gap-2">
                  <NumberField
                    label={`${p.name}: x`}
                    value={p.x}
                    step={1}
                    onCommit={(x) => actions.moveGeoPoint(geometry.id, p.id, { x, y: p.y })}
                  />
                  <NumberField
                    label={`${p.name}: y`}
                    value={p.y}
                    step={1}
                    onCommit={(y) => actions.moveGeoPoint(geometry.id, p.id, { x: p.x, y })}
                  />
                </div>
              ),
            )}
            <Button
              variant="danger"
              icon={<Trash size={18} />}
              className="self-start"
              onClick={() =>
                actions.setGeometryContent(
                  geometry.id,
                  removeFigures(geometry, [figure.id]),
                  removedLabel([figure], byId),
                )
              }
            >
              Delete {name}
            </Button>
          </fieldset>
        );
      })}
      <p className="text-sm text-muted">
        Corners are in the geometry's own units: x grows to the right, y grows upward.
      </p>
    </div>
  );
}
