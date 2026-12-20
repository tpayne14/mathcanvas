import { Check, Copy, MoreHorizontal, Trash, Unlink } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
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
import { Button, ToggleButton, Tooltip } from "../base";
import { ISLAND } from "../base/styles";
import { FIELD_LOOK, FIELD_SIZE } from "../fields";
import { useCloseOnOutsidePress, useUnderSpot, type Spot } from "../floatingMenu";
import { ModePanel } from "../shell/ModePanel";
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
  const { menu, at } = useUnderSpot(anchor);
  const [more, setMore] = useState(false);
  // The More panel hangs off the bar (under it, or over it when there's no room below) and is not part of the
  // bar's own size, so opening it never moves the bar (the owner's report).
  const morePanel = useRef<HTMLDivElement>(null);
  const [moreAbove, setMoreAbove] = useState(false);
  // The most height the panel may take: the room on the side it opens to (below or above the bar), so its last
  // row is reached by scrolling inside it, never cut off by the window's edge.
  const [moreRoom, setMoreRoom] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (!more || !menu.current || !morePanel.current) return;
    const bar = menu.current.getBoundingClientRect();
    const below = window.innerHeight - bar.bottom - 8 - 8;
    const over = bar.top - 8 - 8;
    const natural = morePanel.current.firstElementChild?.scrollHeight ?? 0;
    const up = natural > below && over > below;
    setMoreAbove(up);
    setMoreRoom(Math.max(120, Math.floor(up ? over : below)));
  }, [more, menu, at.left, at.top]);
  // A press anywhere outside the More panel closes it (the bar's other buttons and empty edge too), not only a
  // press outside the whole menu; the More button itself toggles it.
  useEffect(() => {
    if (!more) return;
    const onDown = (e: PointerEvent) => {
      if (!(e.target instanceof Element)) return;
      if (morePanel.current?.contains(e.target) || e.target.closest("[data-more-toggle]")) return;
      setMore(false);
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [more]);
  const name = groupName(selected, byId);
  const title = name.charAt(0).toUpperCase() + name.slice(1);
  const all = (test: (f: Figure) => boolean) => selected.length > 0 && selected.every(test);
  const color = all((f) => f.style.color === selected[0]?.style.color) ? selected[0]?.style.color : null;

  // Opens with its first choice focused, so the keyboard and screen readers land in it.
  const ids = selected.map((f) => f.id).join(" ");
  useEffect(() => {
    menu.current?.querySelector<HTMLElement>("button, [role=radio]")?.focus();
  }, [ids, menu]);
  useCloseOnOutsidePress(menu, onClose);

  const group = (label: string, choices: { label: string; apply(): void; is: (f: Figure) => boolean }[]) => (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-1">
      <span aria-hidden="true" className="min-w-16 text-sm text-muted">
        {label}
      </span>
      {choices.map((c) => (
        <ToggleButton key={c.label} pressed={all(c.is)} onPressedChange={() => c.apply()}>
          {c.label}
        </ToggleButton>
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

  const toggle = (label: string, pressed: boolean, apply: () => void, title: string) => (
    <ToggleButton key={label} variant="quiet" pressed={pressed} onPressedChange={apply} title={title}>
      {label}
    </ToggleButton>
  );
  const marksOnAll = (key: "lengths" | "angles") => all((f) => marksOf(f)[key] !== "none");

  return (
    <div
      ref={menu}
      role="group"
      aria-label={`${title} options`}
      data-testid="figure-menu"
      className="fixed z-[40] flex w-max max-w-[min(44rem,calc(100vw-1rem))] flex-col items-center gap-2 text-fg"
      style={{ left: at.left, top: at.top }}
    >
      <div role="toolbar" aria-label="Shape actions" className={`${ISLAND} flex-wrap gap-x-2`}>
        <div role="group" aria-label="Color" className="flex items-center">
          {PIECE_COLORS.map((c) => (
            <Tooltip label={colorName(c)}>
              <button
                key={c}
                type="button"
                aria-pressed={color === c}
                aria-label={colorName(c)}
                onClick={() => onChange({ color: c })}
                className="flex size-(--mc-size-target) items-center justify-center rounded-(--mc-radius) border-2 border-transparent hover:bg-surface-2 aria-pressed:border-fg"
              >
                <span
                  aria-hidden="true"
                  className="flex size-6 items-center justify-center rounded-full text-white"
                  style={{ background: c }}
                >
                  {color === c ? <Check size={16} strokeWidth={3} /> : null}
                </span>
              </button>
            </Tooltip>
          ))}
        </div>
        {polygons ? (
          <>
            <span aria-hidden="true" className="mx-1 my-1.5 w-px self-stretch bg-line" />
            {toggle(
              "Letters",
              all((f) => Boolean(marksOf(f).letters)),
              () => onMarks({ letters: !all((f) => Boolean(marksOf(f).letters)) }),
              "Write the letters on the corners",
            )}
            {toggle(
              "Lengths",
              marksOnAll("lengths"),
              () => onMarks({ lengths: marksOnAll("lengths") ? "none" : "all" }),
              "Write the side lengths",
            )}
            {toggle(
              "Angles",
              marksOnAll("angles"),
              () => onMarks({ angles: marksOnAll("angles") ? "none" : "all" }),
              "Write the angles",
            )}
            {toggle(
              "Equal marks",
              all((f) => Boolean(marksOf(f).equalMarks)),
              () => onMarks({ equalMarks: !all((f) => Boolean(marksOf(f).equalMarks)) }),
              "Mark equal sides and angles",
            )}
            <span aria-hidden="true" className="mx-1 my-1.5 w-px self-stretch bg-line" />
            <Button
              variant="quiet"
              onClick={() => onReset("angles")}
              title="Make every angle the same (R)"
              data-reset="angles"
              data-testid="reset-angles"
            >
              Reset angles
            </Button>
            <Button
              variant="quiet"
              onClick={() => onReset("sides")}
              title="Make every side the same length (E)"
              data-reset="sides"
              data-testid="reset-sides"
            >
              Reset sides
            </Button>
          </>
        ) : null}
        <span aria-hidden="true" className="mx-1 my-1.5 w-px self-stretch bg-line" />
        <ToggleButton
          variant="quiet"
          iconOnly
          icon={<MoreHorizontal size={20} />}
          aria-label="More options"
          data-more-toggle=""
          tooltip="More options for this shape"
          aria-expanded={more}
          pressed={more}
          onPressedChange={setMore}
        />
        <Button variant="quiet" iconOnly icon={<Copy size={20} />} aria-label="Duplicate" onClick={onDuplicate} />
        <Button
          variant="danger"
          iconOnly
          icon={<Trash size={20} />}
          aria-label={`Delete ${selected.length === 1 ? name : `${selected.length} shapes`}`}
          tooltip={selected.length > 1 ? "Delete or Backspace removes them all" : undefined}
          onClick={onDelete}
        />
      </div>
      {more ? (
        <div
          ref={morePanel}
          data-testid="figure-more-wrap"
          style={moreRoom ? { maxHeight: moreRoom } : undefined}
          className={`absolute inset-x-0 mx-auto flex w-full max-w-[300px] max-md:max-w-none ${moreAbove ? "bottom-full mb-2" : "top-full mt-2"}`}
        >
          <ModePanel
            title={`More options for ${name}`}
            testId="figure-more"
            onClose={() => setMore(false)}
            className="overflow-y-auto"
          >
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
                  <ToggleButton
                    pressed={all((f) => !shows(f).length)}
                    onPressedChange={() => onCircle?.({ shows: [] })}
                  >
                    None
                  </ToggleButton>
                  {CIRCLE_MEASURES.map((m) => {
                    const on = all((f) => shows(f).includes(m));
                    return (
                      <ToggleButton
                        key={m}
                        pressed={on}
                        data-circle-shows={m}
                        onPressedChange={() =>
                          onCircle?.({
                            shows: on ? shows(selected[0]!).filter((x) => x !== m) : [...shows(selected[0]!), m],
                          })
                        }
                      >
                        {m.charAt(0).toUpperCase() + m.slice(1)}
                      </ToggleButton>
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
                <Button onClick={onSnapWhole} title="Move to the nearest shape whose sides are all whole numbers (W)">
                  Snap to whole sides
                </Button>
                {kept.some(Boolean) ? (
                  <div role="group" aria-label="Kept as" className="flex flex-wrap items-center gap-2">
                    {keptAs ? (
                      <Tooltip label={`Dragging a corner keeps it ${/^[aeiou]/.test(keptAs) ? "an" : "a"} ${keptAs}`}>
                        <span
                          data-testid="kept-chip"
                          className="rounded-full border-2 border-fg px-2 py-0.5 text-sm font-semibold"
                        >
                          {keptAs.charAt(0).toUpperCase() + keptAs.slice(1)}
                        </span>
                      </Tooltip>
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
                      className={`${FIELD_SIZE} w-20 ${FIELD_LOOK}`}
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
          </ModePanel>
        </div>
      ) : null}
    </div>
  );
}
