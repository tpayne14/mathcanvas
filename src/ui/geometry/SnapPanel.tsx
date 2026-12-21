import { useId, type RefObject } from "react";
import type { SnapSwitch } from "../../doc/geometryActions";
import { SegmentedControl, Switch, Tooltip } from "../base";
import { ModePanel } from "../shell/ModePanel";

const SNAPS: { which: SnapSwitch; label: string; hint: string }[] = [
  { which: "grid", label: "Snap to grid", hint: "Corners land on a gridline crossing when they come close to one" },
  {
    which: "sides",
    label: "Whole-number sides",
    hint: "A dragged corner lands where its sides are whole numbers",
  },
  {
    which: "angles",
    label: "Whole-number angles",
    hint: "A dragged corner lands where its angle is a whole number of degrees",
  },
  {
    which: "edges",
    label: "Snap to edges",
    hint: "Corners land on the edge of another shape when they come close to it",
  },
];

export interface SnapPanelProps {
  snapping: Record<SnapSwitch, boolean>;
  /** Ctrl (⌘) is held: snapping is off for now, and the switches are drawn faded. */
  suspended: boolean;
  onSnap(which: SnapSwitch, on: boolean): void;
  /** "show" or "hide" when every figure has its letters so; "" when they differ. */
  letters: "show" | "hide" | "";
  onLetters(on: boolean): void;
  lengths: boolean;
  onLengths(): void;
  angles: boolean;
  onAngles(): void;
  coordinates: boolean;
  onCoordinates(): void;
  axes: boolean;
  onAxes(): void;
  textSize: string;
  textSizes: readonly { value: string; label: string }[];
  onTextSize(value: number): void;
  /** The letter keys are on: their keys are named in the tooltips. */
  keys: boolean;
  onClose(): void;
  returnFocus: RefObject<HTMLElement | null>;
}

/**
 * Geometry's "Snap and labels" panel (docs/modes-plan.md, Step 5), top right, in place of the header's islands:
 * the four snapping switches, then what is written on the figures: letters on points, side lengths, angles,
 * coordinates, axes and the text size.
 */
export function SnapPanel(props: SnapPanelProps) {
  const snapId = useId();
  const showId = useId();
  const textId = useId();
  const { snapping, suspended } = props;
  return (
    <ModePanel
      title="Snap and labels"
      largeTitle
      testId="snap-panel"
      onClose={props.onClose}
      returnFocus={props.returnFocus}
      className="max-h-full overflow-y-auto"
    >
      <div
        role="group"
        aria-labelledby={snapId}
        data-testid="snap-switches"
        className={`flex flex-col ${suspended ? "opacity-50" : ""}`}
      >
        <p id={snapId} className="px-3 text-(length:--mc-text-sm) font-bold text-muted">
          Snapping{suspended ? ", off while Ctrl is held" : ""}
        </p>
        {SNAPS.map((s) => (
          <Switch
            key={s.which}
            label={s.label}
            checked={snapping[s.which]}
            onCheckedChange={(on) => props.onSnap(s.which, on)}
            title={`${s.hint}. Hold Ctrl (⌘ on a Mac) while dragging to turn snapping off for a moment.`}
            data-testid={`snap-${s.which}`}
          />
        ))}
      </div>
      <hr className="border-t border-line" />
      <div role="group" aria-labelledby={showId} className="flex flex-col">
        <p id={showId} className="px-3 text-(length:--mc-text-sm) font-bold text-muted">
          Show on the figure
        </p>
        <Switch
          label="Letters on points"
          checked={props.letters === "show"}
          onCheckedChange={props.onLetters}
          title="Write each corner's letter beside it"
          data-testid="letters-on-points"
        />
        <Switch
          label="Side lengths"
          checked={props.lengths}
          onCheckedChange={props.onLengths}
          title={`Write the side lengths on the shapes${props.keys ? " (L)" : ""}`}
          data-geometry-marks="lengths"
        />
        <Switch
          label="Angles"
          checked={props.angles}
          onCheckedChange={props.onAngles}
          title={`Write the angles on the shapes${props.keys ? " (A)" : ""}`}
          data-geometry-marks="angles"
        />
        <Switch
          label="Coordinates"
          checked={props.coordinates}
          onCheckedChange={props.onCoordinates}
          title={`Write each point's coordinates beside it${props.keys ? " (C)" : ""}`}
          data-testid="show-coordinates"
        />
        <Switch
          label="Bold axes"
          checked={props.axes}
          onCheckedChange={props.onAxes}
          title="Bold axes: draw the x and y axes dark and thick"
          data-testid="bold-axes"
        />
        <div className="flex flex-col gap-1 px-3 py-1">
          <span id={textId} className="text-(length:--mc-text-base)">
            Text size
          </span>
          <Tooltip label="How big the letters and measurements are written">
            <SegmentedControl
              aria-labelledby={textId}
              options={props.textSizes.map((o) => ({ value: o.value, label: o.label }))}
              value={props.textSize}
              onValueChange={(v) => props.onTextSize(Number(v))}
              className="w-full [&>button]:px-1"
              data-testid="geometry-text-size"
            />
          </Tooltip>
        </div>
      </div>
    </ModePanel>
  );
}
