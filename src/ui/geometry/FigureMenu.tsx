import { Check, Copy, Lock, LockOpen, Trash, X } from "lucide-react";
import { useEffect } from "react";
import { colorName } from "../../doc/palette";
import type { Figure, FigureMarks, FigureStyle, GeoPoint, LabelsShown } from "../../doc/types";
import { groupName } from "../../math/geoDescribe";
import { marksOf } from "../../math/geoMarks";
import { Button } from "../Button";
import { useBesideSpot, useCloseOnOutsidePress, type Spot } from "../floatingMenu";
import { PIECE_COLORS } from "../graphing/pieceEdits";

/**
 * The options for the shapes selected (one tapped, or several in a box),
 * beside them, never over them: their color, filled or not, solid or dashed,
 * which side lengths and angles are written on them, equal marks, letters,
 * the geometry's Whole sides, Duplicate and Delete. Several selected show only
 * what they share, and each choice applies to them all as one undo step; a
 * choice is pressed when they all have it. Escape, × or tapping elsewhere closes it.
 */
export function FigureMenu({
  selected,
  byId,
  anchor,
  onChange,
  onMarks,
  wholeSides,
  onWholeSides,
  onDuplicate,
  onDelete,
  onClose,
}: {
  selected: readonly Figure[];
  byId: ReadonlyMap<string, GeoPoint>;
  anchor: Spot;
  onChange(change: Partial<FigureStyle>): void;
  onMarks(change: Partial<FigureMarks>): void;
  /** The geometry's Whole sides setting (it's the geometry's, not each shape's). */
  wholeSides: boolean;
  onWholeSides(on: boolean): void;
  onDuplicate(): void;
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

  return (
    <div
      ref={menu}
      role="dialog"
      aria-label={`${title} options`}
      data-testid="figure-menu"
      className="fixed z-[40] flex max-w-[min(22rem,calc(100vw-1rem))] flex-col gap-2 rounded-lg border-2 border-accent bg-bg p-2 text-fg shadow-lg"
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
      {group("Fill", [
        style("None", { filled: false }, (f) => !f.style.filled),
        style("Filled", { filled: true }, (f) => f.style.filled),
      ])}
      {group("Line", [
        style("Solid", { dashed: false }, (f) => !f.style.dashed),
        style("Dashed", { dashed: true }, (f) => f.style.dashed),
      ])}
      {polygons ? (
        <>
          {group("Lengths", shown("lengths"))}
          {group("Angles", shown("angles"))}
          {group("Equal marks", onOff("equalMarks"))}
          {group("Letters", onOff("letters"))}
        </>
      ) : null}
      <Button
        variant="tool"
        aria-pressed={wholeSides}
        icon={wholeSides ? <Lock size={18} /> : <LockOpen size={18} />}
        onClick={() => onWholeSides(!wholeSides)}
        className="self-start"
      >
        Whole sides
      </Button>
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
