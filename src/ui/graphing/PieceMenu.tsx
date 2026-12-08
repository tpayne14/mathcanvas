import { Check, Trash } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { colorName } from "../../doc/palette";
import { formatPair } from "../../math/format";
import { endOpen } from "../../math/pieces";
import { Button, SegmentedControl } from "../base";
import { ISLAND } from "../base/styles";
import { useCloseOnOutsidePress, type Spot } from "../floatingMenu";
import { groupName, PIECE_COLORS, pieceName, type Piece, type Pieces, type Restyle } from "./pieceEdits";

export type { Spot } from "../floatingMenu";

/** One kind of option the selected pieces share, and its choices (`is` says whether a piece has that one). */
interface Option {
  readonly label: string;
  readonly choices: readonly { label: string; change: Restyle; is: (p: Piece) => boolean }[];
}

const isPoint = (p: Piece) => p.list === "plotPoints" || (p.list === "numberLinePieces" && p.value.kind === "point");
const isRay = (p: Piece) => p.list === "numberLinePieces" && p.value.kind === "ray";
const isSegment = (p: Piece) => p.list === "plotLines" && p.value.kind === "segment";
const isLineSegment = (p: Piece) => p.list === "numberLinePieces" && p.value.kind === "segment";
const open = (p: Piece) => Boolean((p.value as { open?: boolean }).open);
const value = <K extends string>(p: Piece, key: K) => (p.value as unknown as Record<K, unknown>)[key];

/**
 * The options for the pieces selected (one tapped, or several in a box), beside
 * them: what they all share of their look (closed or open, solid or dashed,
 * each end of a segment, which way a ray points), their color, and Delete. Each
 * choice applies to them all at once, as one undo step; a choice is shown
 * pressed when they all have it. Escape, × or tapping elsewhere closes it.
 */
export function PieceMenu({
  selected,
  pieces,
  anchor,
  onChange,
  onDelete,
  onClose,
}: {
  selected: readonly Piece[];
  pieces: Pieces;
  /** Where the pieces are on screen: the menu opens beside them, not over them. */
  anchor: Spot;
  onChange(change: Restyle): void;
  onDelete(): void;
  onClose(): void;
}) {
  const { menu, at } = useUnderSpot(anchor);
  const single = selected.length === 1 ? selected[0]! : null;
  const name = single ? pieceName(pieces, single) : groupName(selected);
  const title = name.charAt(0).toUpperCase() + name.slice(1);

  // Opens with its first choice focused, so the keyboard and screen readers land in it.
  const ids = selected.map((p) => p.value.id).join(" ");
  useEffect(() => {
    menu.current?.querySelector<HTMLElement>("button, [role=radio]")?.focus();
  }, [ids, menu]);

  // Tapping anywhere else closes it (Escape is handled by Interactive graphing, which closes it first).
  useCloseOnOutsidePress(menu, onClose);

  const options: Option[] = [];
  const all = (test: (p: Piece) => boolean) => selected.length > 0 && selected.every(test);
  const closedOpen = (key: "open" | "aOpen" | "bOpen" | "fromOpen" | "toOpen", is: (p: Piece) => boolean) => [
    { label: "Closed", change: { [key]: false } as Restyle, is: (p: Piece) => !is(p) },
    { label: "Open", change: { [key]: true } as Restyle, is },
  ];
  if (all(isPoint) || all(isRay) || all((p) => isPoint(p) || isRay(p))) {
    const label = all(isPoint) ? "Point" : all(isRay) ? "End" : "Dot";
    options.push({ label, choices: closedOpen("open", open) });
  }
  if (all((p) => p.list === "plotLines")) {
    options.push({
      label: "Line",
      choices: [
        { label: "Solid", change: { dashed: false }, is: (p) => !value(p, "dashed") },
        { label: "Dashed", change: { dashed: true }, is: (p) => Boolean(value(p, "dashed")) },
      ],
    });
  }
  // A segment's two ends, each closed or open, named as their handles are (with where they are, for one).
  if (all(isSegment)) {
    const where = (end: "a" | "b") =>
      single?.list === "plotLines" ? ` ${formatPair(single.value[end].x, single.value[end].y)}` : "";
    const end = (e: "a" | "b") => (p: Piece) => p.list === "plotLines" && endOpen(p.value, e);
    options.push(
      { label: `First point${where("a")}`, choices: closedOpen("aOpen", end("a")) },
      { label: `Second point${where("b")}`, choices: closedOpen("bOpen", end("b")) },
    );
  }
  if (all(isLineSegment)) {
    options.push(
      { label: "Left end", choices: closedOpen("fromOpen", (p) => Boolean(value(p, "fromOpen"))) },
      { label: "Right end", choices: closedOpen("toOpen", (p) => Boolean(value(p, "toOpen"))) },
    );
  }
  if (all(isRay)) {
    options.push({
      label: "Points",
      choices: [
        { label: "Left", change: { toward: "left" }, is: (p) => value(p, "toward") === "left" },
        { label: "Right", change: { toward: "right" }, is: (p) => value(p, "toward") === "right" },
      ],
    });
  }

  // A choice is pressed when every selected piece has it; with a mix, none is.
  const color = selected.every((p) => p.value.color === selected[0]?.value.color) ? selected[0]?.value.color : null;

  return (
    <div
      ref={menu}
      role="toolbar"
      aria-label={`${title} options`}
      data-testid="piece-menu"
      className={`${ISLAND} fixed z-[40] max-w-[calc(100vw-1rem)] flex-wrap gap-x-3 gap-y-1 text-fg`}
      style={{ left: at.left, top: at.top }}
    >
      {options.map((o) => (
        <SegmentedControl
          key={o.label}
          label={o.label}
          options={o.choices.map((c) => ({ value: c.label, label: c.label }))}
          value={o.choices.find((c) => all(c.is))?.label ?? ""}
          onValueChange={(v) => onChange(o.choices.find((c) => c.label === v)!.change)}
        />
      ))}
      <div role="group" aria-label="Color" className="flex items-center">
        {PIECE_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={color === c}
            aria-label={colorName(c)}
            title={colorName(c)}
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
        ))}
      </div>
      <span aria-hidden="true" className="mx-1 my-1.5 w-px self-stretch bg-line" />
      <Button
        variant="danger"
        iconOnly
        icon={<Trash size={20} />}
        aria-label={`Delete ${name}`}
        tooltip={single ? undefined : "Delete or Backspace removes them all"}
        onClick={onDelete}
      />
    </div>
  );
}

/** Where the bar goes: centered under the pieces (over them if there's no room), kept on screen. */
function useUnderSpot(anchor: Spot) {
  const menu = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState({ left: anchor.left, top: anchor.bottom + 12 });
  const { left: aLeft, top: aTop, right: aRight, bottom: aBottom } = anchor;
  useLayoutEffect(() => {
    const el = menu.current;
    if (!el) return;
    const { offsetWidth: w, offsetHeight: h } = el;
    const { innerWidth: width, innerHeight: height } = window;
    const gap = aRight - aLeft < 1 ? 28 : 12;
    const left = Math.min(width - w - 8, Math.max(8, (aLeft + aRight) / 2 - w / 2));
    const top = aBottom + gap + h <= height - 8 ? aBottom + gap : Math.max(8, aTop - gap - h);
    setAt({ left, top });
  }, [aLeft, aTop, aRight, aBottom]);
  return { menu, at };
}
