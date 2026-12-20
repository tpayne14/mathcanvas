import { ChevronDown, Copy, Trash } from "lucide-react";
import { useEffect, type ReactNode, type Ref } from "react";
import { colorName } from "../../doc/palette";
import {
  CIRCLE_MEASURES,
  type Figure,
  type FigureMarks,
  type FigureStyle,
  type GeoPoint,
  type LengthUnit,
} from "../../doc/types";
import type { CircleDisplay, SegmentDisplay } from "../../math/geoEdits";
import { TRIANGLE_EXTRAS, type TriangleExtra } from "../../math/geoConstruct";
import { constraintNoun, constraintOf } from "../../math/geoConstraints";
import { groupName } from "../../math/geoDescribe";
import { marksOf } from "../../math/geoMarks";
import { Button, Menu, type MenuItem } from "../base";
import { ISLAND } from "../base/styles";
import { useCloseOnOutsidePress, useUnderSpot, type Spot } from "../floatingMenu";
import { PIECE_COLORS } from "../graphing/pieceEdits";
import { UNIT_OPTIONS } from "./units";

/** A worded menu button: its name and a chevron ("Show ▾"). */
const Worded = ({ children }: { children: ReactNode }) => (
  <>
    {children}
    <ChevronDown aria-hidden="true" size={16} />
  </>
);

const Swatch = ({ color }: { color: string | null }) => (
  <span
    aria-hidden="true"
    className="block size-5 rounded-full border border-solid border-black/25"
    style={
      color
        ? { background: color }
        : { background: "repeating-linear-gradient(135deg, var(--mc-muted) 0 3px, var(--mc-bg) 3px 6px)" }
    }
  />
);

const Divider = () => <span aria-hidden="true" className="mx-1 my-1.5 w-px self-stretch bg-line" />;

/**
 * The options for the shapes selected (one tapped, or several in a box), beside them, never over them, in one short
 * row that never wraps: Color, Show, Style, Reset, then Exact… (a side panel for what needs typing), Duplicate and
 * Delete. Show, Style and Reset are menus: choosing an item applies it to them all as one undo step and leaves the
 * menu open, so several can be changed in a row. Several selected show only what they share, an item checked when
 * they all have it. Escape or tapping elsewhere closes it.
 */
export function FigureMenu({
  selected,
  byId,
  anchor,
  unit,
  onUnit,
  onChange,
  onMarks,
  onCircle,
  onSegment,
  bisectors,
  onHalves,
  triangleHas,
  onTriangleExtra,
  onReset,
  onSnapWhole,
  onFree,
  exactOpen,
  onExact,
  exactRef,
  onDuplicate,
  onDelete,
  onClose,
}: {
  selected: readonly Figure[];
  byId: ReadonlyMap<string, GeoPoint>;
  anchor: Spot;
  /** The geometry's length unit (the whole geometry's), and choosing another. */
  unit: LengthUnit | undefined;
  onUnit(unit: LengthUnit | null): void;
  onChange(change: Partial<FigureStyle>): void;
  onMarks(change: Partial<FigureMarks>): void;
  /** What circles show: their measures, center and letter. */
  onCircle?(change: CircleDisplay): void;
  /** What lines show: their points' letters, and their points on the board. */
  onSegment?(change: SegmentDisplay): void;
  /** The angle bisectors among them, and whether they all show their two angles. */
  bisectors: { all: boolean } | null;
  onHalves(on: boolean): void;
  /** For one triangle: which of its extras it has now (null when it isn't one triangle). */
  triangleHas: ReadonlySet<TriangleExtra> | null;
  onTriangleExtra(extra: TriangleExtra): void;
  /** Reset angles (equal angles) or Reset sides (equal sides). */
  onReset(what: "angles" | "sides"): void;
  /** Snap to whole sides: the nearest shape whose sides are all whole numbers. */
  onSnapWhole(): void;
  /** Takes the constraint off: each corner moves on its own again. */
  onFree(): void;
  /** Exact…, the side panel for what needs typing, is open. */
  exactOpen: boolean;
  onExact(): void;
  exactRef: Ref<HTMLButtonElement>;
  onDuplicate(): void;
  onDelete(): void;
  onClose(): void;
}) {
  const { menu, at } = useUnderSpot(anchor);
  const name = groupName(selected, byId);
  const title = name.charAt(0).toUpperCase() + name.slice(1);
  const all = (test: (f: Figure) => boolean) => selected.length > 0 && selected.every(test);
  const color = all((f) => f.style.color === selected[0]?.style.color) ? selected[0]?.style.color : null;
  // Its menus open away from the shape: below the bar when the bar is under it, above when the bar is over it.
  const barOverShape = at.top < anchor.top;

  // Opens with its first choice focused, so the keyboard and screen readers land in it (unless focus is already in
  // it: a choice that changes what is selected, such as a copy, mustn't take the focus from the menu being used).
  const ids = selected.map((f) => f.id).join(" ");
  useEffect(() => {
    if (menu.current?.contains(document.activeElement)) return;
    menu.current?.querySelector<HTMLElement>("button, [role=radio]")?.focus();
  }, [ids, menu]);
  useCloseOnOutsidePress(menu, onClose);

  const polygons = selected.every((f) => f.type === "polygon");
  const circles = selected.length > 0 && selected.every((f) => f.type === "circle");
  const segments = selected.length > 0 && selected.every((f) => f.type === "segment");
  const shows = (f: Figure) => (f.type === "circle" ? (f.shows ?? []) : []);
  const fillable = selected.every((f) => f.type === "polygon" || f.type === "circle");
  const lined = selected.every((f) => f.type !== "point");
  const measured = selected.some((f) => f.type === "polygon" || f.type === "circle");
  const kept = selected.map((f) => {
    const c = constraintOf(f);
    return c && f.type === "polygon" ? constraintNoun(c, f.vertexIds.length) : null;
  });
  const keptAs = kept[0] && kept.every((k) => k === kept[0]) ? kept[0] : null;

  /** A checkable item that leaves the menu open. */
  const check = (label: string, on: boolean, apply: () => void, heading?: string, groupStart?: boolean): MenuItem => ({
    label,
    check: { on },
    keepOpen: true,
    onSelect: apply,
    heading,
    groupStart,
  });
  /** One of a few choices, the chosen one checked. */
  const choice = (label: string, on: boolean, apply: () => void, heading?: string): MenuItem => ({
    label,
    check: { on, kind: "radio" },
    keepOpen: true,
    onSelect: apply,
    heading,
  });
  const marksOnAll = (key: "lengths" | "angles") => all((f) => marksOf(f)[key] !== "none");
  const markIs = (key: "lengths" | "angles", value: "unknown") => all((f) => marksOf(f)[key] === value);

  const showItems: MenuItem[] = [];
  if (polygons) {
    const lettersOn = all((f) => Boolean(marksOf(f).letters));
    const equalOn = all((f) => Boolean(marksOf(f).equalMarks));
    const sumOn = all((f) => Boolean(marksOf(f).angleSum));
    showItems.push(
      check("Letters", lettersOn, () => onMarks({ letters: !lettersOn }), "On the shape"),
      check("Side lengths", marksOnAll("lengths"), () => onMarks({ lengths: marksOnAll("lengths") ? "none" : "all" })),
      check("Angles", marksOnAll("angles"), () => onMarks({ angles: marksOnAll("angles") ? "none" : "all" })),
      check("Equal marks", equalOn, () => onMarks({ equalMarks: !equalOn })),
      check("The angle sum", sumOn, () => onMarks({ angleSum: !sumOn })),
      check(
        "Lengths as unknown (?)",
        markIs("lengths", "unknown"),
        () => onMarks({ lengths: markIs("lengths", "unknown") ? "all" : "unknown" }),
        "Hide for a puzzle",
        true,
      ),
      check("Angles as unknown (?)", markIs("angles", "unknown"), () =>
        onMarks({ angles: markIs("angles", "unknown") ? "all" : "unknown" }),
      ),
    );
    if (triangleHas)
      TRIANGLE_EXTRAS.forEach((x, i) =>
        showItems.push(
          check(
            x.label,
            triangleHas.has(x.id),
            () => onTriangleExtra(x.id),
            i === 0 ? "Triangle centers and more" : undefined,
            i === 0,
          ),
        ),
      );
  }
  if (circles) {
    showItems.push(
      check(
        "Center",
        all((f) => f.type === "circle" && !f.centerHidden),
        () => onCircle?.({ centerHidden: all((f) => f.type === "circle" && !f.centerHidden) }),
        "On the circle",
      ),
      check(
        "Letter",
        all((f) => f.type === "circle" && !f.letterHidden),
        () => onCircle?.({ letterHidden: all((f) => f.type === "circle" && !f.letterHidden) }),
      ),
    );
    CIRCLE_MEASURES.forEach((m, i) => {
      const on = all((f) => shows(f).includes(m));
      showItems.push({
        ...check(
          m.charAt(0).toUpperCase() + m.slice(1),
          on,
          () =>
            onCircle?.({
              shows: on ? shows(selected[0]!).filter((x) => x !== m) : [...shows(selected[0]!), m],
            }),
          i === 0 ? "Measures" : undefined,
          i === 0,
        ),
        data: { "data-circle-shows": m },
      });
    });
  }
  if (segments) {
    showItems.push(
      check(
        "Letters",
        all((f) => f.type === "segment" && Boolean(f.lettersShown)),
        () => onSegment?.({ lettersShown: !all((f) => f.type === "segment" && Boolean(f.lettersShown)) }),
      ),
      check(
        "Points on the board",
        all((f) => f.type === "segment" && Boolean(f.pointsShown)),
        () => onSegment?.({ pointsShown: !all((f) => f.type === "segment" && Boolean(f.pointsShown)) }),
      ),
    );
  }
  if (bisectors)
    showItems.push({
      ...check("The two angles", bisectors.all, () => onHalves(!bisectors.all)),
      data: { "data-testid": "show-halves" },
    });

  const styleItems: MenuItem[] = [];
  if (fillable)
    styleItems.push(
      choice(
        "No fill",
        all((f) => !f.style.filled),
        () => onChange({ filled: false }),
        "Fill",
      ),
      choice(
        "Filled",
        all((f) => f.style.filled),
        () => onChange({ filled: true }),
      ),
    );
  if (lined)
    styleItems.push(
      choice(
        "Solid line",
        all((f) => !f.style.dashed),
        () => onChange({ dashed: false }),
        "Line",
      ),
      choice(
        "Dashed line",
        all((f) => f.style.dashed),
        () => onChange({ dashed: true }),
      ),
    );
  if (measured)
    UNIT_OPTIONS.forEach((o, i) =>
      styleItems.push(
        choice(
          o.value === "" ? "No units" : o.label,
          (unit ?? "") === o.value,
          () => onUnit(o.value === "" ? null : o.value),
          i === 0 ? "Units (the whole geometry)" : undefined,
        ),
      ),
    );

  const resetItems: MenuItem[] = [];
  if (polygons) {
    resetItems.push(
      {
        label: "Reset angles (R)",
        onSelect: () => onReset("angles"),
        data: { "data-testid": "reset-angles", "data-reset": "angles" },
      },
      {
        label: "Reset sides (E)",
        onSelect: () => onReset("sides"),
        data: { "data-testid": "reset-sides", "data-reset": "sides" },
      },
      { label: "Snap to whole sides (W)", onSelect: onSnapWhole },
    );
    if (kept.some(Boolean))
      resetItems.push({
        label: keptAs
          ? `Free this shape (now kept ${/^[aeiou]/.test(keptAs) ? "an" : "a"} ${keptAs})`
          : "Free this shape",
        onSelect: onFree,
        data: { "data-testid": "free-shape" },
      });
  }

  const colorItems: MenuItem[] = PIECE_COLORS.map((c) => ({
    label: colorName(c),
    icon: <Swatch color={c} />,
    check: { on: color === c },
    onSelect: () => onChange({ color: c }),
  }));

  const placing = { preferAbove: barOverShape, beside: true, avoid: { top: anchor.top, bottom: anchor.bottom } };
  return (
    <div
      ref={menu}
      role="group"
      aria-label={`${title} options`}
      data-testid="figure-menu"
      className="fixed z-[40] flex w-max max-w-[calc(100vw-1rem)] flex-col items-center gap-2 text-fg"
      style={{ left: at.left, top: at.top }}
    >
      <div role="toolbar" aria-label="Shape actions" className={`${ISLAND} flex-nowrap gap-x-1`}>
        <Menu
          {...placing}
          variant="quiet"
          iconOnly
          icon={<Swatch color={color ?? null} />}
          aria-label={`Color: ${color ? colorName(color) : "mixed"}`}
          items={colorItems}
          data-testid="figure-color"
        />
        <Divider />
        {showItems.length ? (
          <Menu {...placing} variant="quiet" items={showItems} data-testid="figure-show">
            <Worded>Show</Worded>
          </Menu>
        ) : null}
        {styleItems.length ? (
          <Menu {...placing} variant="quiet" items={styleItems} data-testid="figure-style">
            <Worded>Style</Worded>
          </Menu>
        ) : null}
        {resetItems.length ? (
          <Menu {...placing} variant="quiet" items={resetItems} data-testid="figure-reset">
            <Worded>Reset</Worded>
          </Menu>
        ) : null}
        <Divider />
        <Button
          ref={exactRef}
          variant="quiet"
          aria-pressed={exactOpen}
          aria-expanded={exactOpen}
          data-testid="figure-exact"
          className="aria-pressed:border-accent"
          onClick={onExact}
        >
          Exact…
        </Button>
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
    </div>
  );
}
