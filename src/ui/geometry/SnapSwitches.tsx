import { Check } from "lucide-react";
import { useId } from "react";
import type { SnapSwitch } from "../../doc/geometryActions";
import { Island } from "../Island";

const SWITCHES: { which: SnapSwitch; label: string; hint: string }[] = [
  {
    which: "grid",
    label: "Snap to grid",
    hint: "Corners land on a gridline crossing when they come close to one",
  },
  {
    which: "edges",
    label: "Snap to edges",
    hint: "Corners land on the edge of another shape when they come close to it",
  },
  {
    which: "sides",
    label: "Integer sides",
    hint: "A dragged corner lands where its sides are whole numbers",
  },
  {
    which: "angles",
    label: "Integer angles",
    hint: "A dragged corner lands where its angle is a whole number of degrees",
  },
];

/** One on/off switch with its name written above it. */
function Switch({
  label,
  hint,
  on,
  dimmed,
  onChange,
  testId,
}: {
  label: string;
  hint: string;
  on: boolean;
  dimmed: boolean;
  onChange(on: boolean): void;
  testId: string;
}) {
  const id = useId();
  return (
    <div className={`flex flex-col items-center gap-0.5 px-0.5 ${dimmed ? "opacity-50" : ""}`}>
      <span id={id} className="text-xs leading-none font-semibold whitespace-nowrap">
        {label}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-labelledby={id}
        title={`${hint}. Hold Ctrl (⌘ on a Mac) while dragging to turn snapping off for a moment.`}
        data-testid={testId}
        onClick={() => onChange(!on)}
        // A 44 by 28 pixel target: the track, its knob at the end that says which (a check when on).
        className="flex h-7 w-11 shrink-0 items-center rounded-full border-2 border-fg/60 bg-surface-2 p-0.5 transition-colors aria-checked:border-accent aria-checked:bg-accent"
      >
        <span
          aria-hidden="true"
          className={`flex size-5 items-center justify-center rounded-full bg-bg text-accent shadow-sm transition-transform ${
            on ? "translate-x-4" : "translate-x-0"
          }`}
        >
          {on ? <Check size={14} strokeWidth={3.5} /> : null}
        </span>
      </button>
    </div>
  );
}

/**
 * Geometry mode's four snapping switches: Snap to grid, Snap to edges, Integer
 * sides and Integer angles, each on or off for the whole geometry. While Ctrl (⌘) is
 * held nothing snaps, and they're drawn faded to say so.
 */
export function SnapSwitches({
  grid,
  edges,
  sides,
  angles,
  suspended,
  onChange,
}: {
  grid: boolean;
  edges: boolean;
  sides: boolean;
  angles: boolean;
  /** Ctrl (⌘) is held: snapping is off for now. */
  suspended: boolean;
  onChange(which: SnapSwitch, on: boolean): void;
}) {
  const state: Record<SnapSwitch, boolean> = { grid, edges, sides, angles };
  return (
    <Island
      role="group"
      aria-label={suspended ? "Snapping, off while Ctrl is held" : "Snapping"}
      className="items-end shadow-none"
      data-testid="snap-switches"
    >
      {SWITCHES.map((s) => (
        <Switch
          key={s.which}
          label={s.label}
          hint={s.hint}
          on={state[s.which]}
          dimmed={suspended}
          onChange={(on) => onChange(s.which, on)}
          testId={`snap-${s.which}`}
        />
      ))}
    </Island>
  );
}
