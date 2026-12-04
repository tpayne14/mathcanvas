import { Check, Copy, Trash, Unlink, X } from "lucide-react";
import { useEffect, useId, useState, type FormEvent, type ReactNode } from "react";
import { colorName } from "../../doc/palette";
import {
  CIRCLE_MEASURES,
  type Figure,
  type FigureMarks,
  type FigureStyle,
  type GeoPoint,
  type LabelsShown,
} from "../../doc/types";
import type { CircleDisplay, SegmentDisplay } from "../../math/geoEdits";
import { constraintNoun, constraintOf } from "../../math/geoConstraints";
import { groupName } from "../../math/geoDescribe";
import { marksOf } from "../../math/geoMarks";
import { Button } from "../Button";
import { useBesideSpot, useCloseOnOutsidePress, type Spot } from "../floatingMenu";
import { PIECE_COLORS } from "../graphing/pieceEdits";

/**
 * The options for the shapes selected (one tapped, or several in a box),
 * beside them, never over them: their color, filled or not, solid or dashed,
 * which side lengths and angles are written on them, equal marks, letters,
 * what a shape is kept as (with Free this shape),
 * Reset angles, Reset sides, Snap to whole sides, Scale by, Duplicate and
 * Delete. Several selected show only
 * what they share, and each choice applies to them all as one undo step; a
 * choice is pressed when they all have it. Escape, × or tapping elsewhere closes it.
 */
export function FigureMenu({
  selected,
  byId,
  anchor,
  onChange,
  onMarks,
  onCircle,
  onSegment,
  onReset,
  onSnapWhole,
  onScale,
  onFree,
  onDuplicate,
  onDelete,
  onClose,
  children,
}: {
  selected: readonly Figure[];
  byId: ReadonlyMap<string, GeoPoint>;
  anchor: Spot;
  onChange(change: Partial<FigureStyle>): void;
  onMarks(change: Partial<FigureMarks>): void;
  /** What circles show: their measures, center and letter. */
  onCircle?(change: CircleDisplay): void;
  /** What lines show: their points' letters, and their points on the board. */
  onSegment?(change: SegmentDisplay): void;
  /** Reset angles (equal angles) or Reset sides (equal sides). */
  onReset(what: "angles" | "sides"): void;
  /** Snap to whole sides: the nearest shape whose sides are all whole numbers. */
  onSnapWhole(): void;
  /** Scales by a typed factor ("2", "1/2"); returns why it can't, or null when done. */
  onScale(typed: string): string | null;
  /** Takes the constraint off: each corner moves on its own again. */
  onFree(): void;
  onDuplicate(): void;
  /** More of its options, folded: measures, turning and flipping, coordinates. */
  children?: ReactNode;
  onDelete(): void;
  onClose(): void;
}) {
  const { menu, at } = useBesideSpot(anchor);
  const name = groupName(selected, byId);
  const title = name.charAt(0).toUpperCase() + name.slice(1);
  const all = (test: (f: Figure) => boolean) => selected.length > 0 && selected.every(test);
  const color = all((f) => f.style.color === selected[0]?.style.color) ? selected[0]?.style.color : null;

  // Opens with its first choice focused, so the keyboard and screen readers land in it.
  const ids = selected.map((f) => f.id).join(" ");
  useEffect(() => {
    menu.current?.querySelector<HTMLElement>("button")?.focus();
  }, [ids, menu]);
  useCloseOnOutsidePress(menu, onClose);

  const group = (label: string, choices: { label: string; apply(): void; is: (f: Figure) => boolean }[]) => (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-1">
      <span aria-hidden="true" className="min-w-16 text-sm text-muted">
        {label}
      </span>
      {choices.map((c) => (
        <Button key={c.label} variant="tool" aria-pressed={all(c.is)} onClick={c.apply}>
          {c.label}
        </Button>
      ))}
    </div>
  );
  const style = (label: string, change: Partial<FigureStyle>, is: (f: Figure) => boolean) => ({
    label,
    apply: () => onChange(change),
    is,
  });
  const shown = (key: "lengths" | "angles") =>
    (["none", "all", "unknown"] as const).map((value: LabelsShown) => ({
      label: value === "none" ? "None" : value === "all" ? "All" : "Unknown",
      apply: () => onMarks({ [key]: value }),
      is: (f: Figure) => marksOf(f)[key] === value,
    }));
  const onOff = (key: "equalMarks" | "letters") => [
    { label: "Off", apply: () => onMarks({ [key]: false }), is: (f: Figure) => !marksOf(f)[key] },
    { label: "On", apply: () => onMarks({ [key]: true }), is: (f: Figure) => marksOf(f)[key] },
  ];
  const polygons = selected.every((f) => f.type === "polygon");
  const circles = selected.length > 0 && selected.every((f) => f.type === "circle");
  const segments = selected.length > 0 && selected.every((f) => f.type === "segment");
  const shows = (f: Figure) => (f.type === "circle" ? (f.shows ?? []) : []);
  const fillable = selected.every((f) => f.type === "polygon" || f.type === "circle");
  const lined = selected.every((f) => f.type !== "point");
  const kept = selected.map((f) => {
    const c = constraintOf(f);
    return c && f.type === "polygon" ? constraintNoun(c, f.vertexIds.length) : null;
  });
  const keptAs = kept[0] && kept.every((k) => k === kept[0]) ? kept[0] : null;
  const scaleId = useId();
  const scaleErrorId = useId();
  const [scaleBy, setScaleBy] = useState("2");
  const [scaleError, setScaleError] = useState("");
  const scale = (e: FormEvent) => {
    e.preventDefault();
    setScaleError(onScale(scaleBy) ?? "");
  };

  return (
    <div
      ref={menu}
      role="dialog"
      aria-label={`${title} options`}
      data-testid="figure-menu"
      className="fixed z-[40] flex max-h-[calc(100vh-1rem)] max-w-[min(22rem,calc(100vw-1rem))] flex-col gap-2 overflow-y-auto rounded-lg border-2 border-accent bg-bg p-2 text-fg shadow-lg"
      style={{ left: at.left, top: at.top }}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="font-bold">{title}</p>
        <Button variant="ghost" iconOnly icon={<X size={18} />} title="Close" onClick={onClose}>
          Close options
        </Button>
      </div>
      <div role="group" aria-label="Color" className="flex flex-wrap items-center gap-1">
        <span aria-hidden="true" className="min-w-16 text-sm text-muted">
          Color
        </span>
        {PIECE_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={color === c}
            aria-label={colorName(c)}
            title={colorName(c)}
            onClick={() => onChange({ color: c })}
            className="flex size-(--mc-target) items-center justify-center rounded-md border-2 border-transparent hover:bg-surface-2 aria-pressed:border-fg"
          >
            <span
              aria-hidden="true"
              className="flex size-6 items-center justify-center rounded-full text-white"
              style={{ background: c }}
            >
              {color === c ? <Check size={16} strokeWidth={3} /> : null}
            </span>
          </button>
        ))}
      </div>
      {/* Only a shape with an inside can be filled, and a point has no line to dash. */}
      {fillable
        ? group("Fill", [
            style("None", { filled: false }, (f) => !f.style.filled),
            style("Filled", { filled: true }, (f) => f.style.filled),
          ])
        : null}
      {lined
        ? group("Line", [
            style("Solid", { dashed: false }, (f) => !f.style.dashed),
            style("Dashed", { dashed: true }, (f) => f.style.dashed),
          ])
        : null}
      {circles ? (
        <>
          {/* Any of its measures, each on or off; None takes them all off. */}
          <div role="group" aria-label="Show" className="flex flex-wrap items-center gap-1">
            <span aria-hidden="true" className="min-w-16 text-sm text-muted">
              Show
            </span>
            <Button
              variant="tool"
              aria-pressed={all((f) => !shows(f).length)}
              onClick={() => onCircle?.({ shows: [] })}
            >
              None
            </Button>
            {CIRCLE_MEASURES.map((m) => {
              const on = all((f) => shows(f).includes(m));
              return (
                <Button
                  key={m}
                  variant="tool"
                  aria-pressed={on}
                  data-circle-shows={m}
                  onClick={() =>
                    onCircle?.({
                      shows: on ? shows(selected[0]!).filter((x) => x !== m) : [...shows(selected[0]!), m],
                    })
                  }
                >
                  {m.charAt(0).toUpperCase() + m.slice(1)}
                </Button>
              );
            })}
          </div>
          {group("Center", [
            {
              label: "Shown",
              apply: () => onCircle?.({ centerHidden: false }),
              is: (f) => f.type === "circle" && !f.centerHidden,
            },
            {
              label: "Hidden",
              apply: () => onCircle?.({ centerHidden: true }),
              is: (f) => f.type === "circle" && Boolean(f.centerHidden),
            },
          ])}
          {group("Letter", [
            {
              label: "Off",
              apply: () => onCircle?.({ letterHidden: true }),
              is: (f) => f.type === "circle" && Boolean(f.letterHidden),
            },
            {
              label: "On",
              apply: () => onCircle?.({ letterHidden: false }),
              is: (f) => f.type === "circle" && !f.letterHidden,
            },
          ])}
        </>
      ) : null}
      {segments ? (
        <>
          {group("Letters", [
            {
              label: "Off",
              apply: () => onSegment?.({ lettersShown: false }),
              is: (f) => f.type === "segment" && !f.lettersShown,
            },
            {
              label: "On",
              apply: () => onSegment?.({ lettersShown: true }),
              is: (f) => f.type === "segment" && Boolean(f.lettersShown),
            },
          ])}
          {group("Points on the board", [
            {
              label: "Hidden",
              apply: () => onSegment?.({ pointsShown: false }),
              is: (f) => f.type === "segment" && !f.pointsShown,
            },
            {
              label: "Shown",
              apply: () => onSegment?.({ pointsShown: true }),
              is: (f) => f.type === "segment" && Boolean(f.pointsShown),
            },
          ])}
        </>
      ) : null}
      {polygons ? (
        <>
          {group("Lengths", shown("lengths"))}
          {group("Angles", shown("angles"))}
          {group("Equal marks", onOff("equalMarks"))}
          {group("Letters", onOff("letters"))}
          <div
            role="group"
            aria-label="Tidy up"
            className="flex flex-wrap items-center gap-1 border-t-2 border-border pt-2"
          >
            <Button onClick={() => onReset("angles")} title="Make every angle the same (R)" data-reset="angles">
              Reset angles
            </Button>
            <Button onClick={() => onReset("sides")} title="Make every side the same length (E)" data-reset="sides">
              Reset sides
            </Button>
            <Button onClick={onSnapWhole} title="Move to the nearest shape whose sides are all whole numbers (W)">
              Snap to whole sides
            </Button>
          </div>
          {kept.some(Boolean) ? (
            <div role="group" aria-label="Kept as" className="flex flex-wrap items-center gap-2">
              {keptAs ? (
                <span
                  data-testid="kept-chip"
                  className="rounded-full border-2 border-fg px-2 py-0.5 text-sm font-semibold"
                  title={`Dragging a corner keeps it ${/^[aeiou]/.test(keptAs) ? "an" : "a"} ${keptAs}`}
                >
                  {keptAs.charAt(0).toUpperCase() + keptAs.slice(1)}
                </span>
              ) : null}
              <Button icon={<Unlink size={18} />} onClick={onFree} title="Each corner moves on its own again">
                Free this shape
              </Button>
            </div>
          ) : null}
          <form onSubmit={scale} className="flex flex-wrap items-end gap-2">
            <div className="flex flex-col gap-1">
              <label htmlFor={scaleId} className="text-sm font-semibold">
                Scale by
              </label>
              <input
                id={scaleId}
                className="min-h-(--mc-target) w-20 rounded-md border-2 border-border bg-bg px-2 py-1 text-base text-fg"
                inputMode="decimal"
                autoComplete="off"
                value={scaleBy}
                aria-describedby={scaleError ? scaleErrorId : undefined}
                aria-invalid={scaleError ? true : undefined}
                onChange={(e) => {
                  setScaleBy(e.target.value);
                  setScaleError("");
                }}
              />
            </div>
            <Button type="submit">Scale</Button>
          </form>
          {scaleError ? (
            <p id={scaleErrorId} role="alert" className="text-sm font-semibold text-danger">
              {scaleError}
            </p>
          ) : null}
        </>
      ) : null}
      {children}
      <div className="flex flex-wrap gap-2">
        <Button icon={<Copy size={18} />} onClick={onDuplicate}>
          Duplicate
        </Button>
        <Button variant="danger" icon={<Trash size={18} />} onClick={onDelete}>
          Delete {selected.length === 1 ? name : `${selected.length} shapes`}
        </Button>
      </div>
      {selected.length > 1 ? <p className="text-sm text-muted">Delete or Backspace removes them all.</p> : null}
    </div>
  );
}
