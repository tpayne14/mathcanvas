import { Check, Trash, X } from "lucide-react";
import { useEffect } from "react";
import { colorName } from "../../doc/palette";
import { formatPair } from "../../math/format";
import { endOpen } from "../../math/pieces";
import { Button } from "../Button";
import { useBesideSpot, useCloseOnOutsidePress, type Spot } from "../floatingMenu";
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
  const { menu, at } = useBesideSpot(anchor);
  const single = selected.length === 1 ? selected[0]! : null;
  const name = single ? pieceName(pieces, single) : groupName(selected);
  const title = name.charAt(0).toUpperCase() + name.slice(1);

  // Opens with its first choice focused, so the keyboard and screen readers land in it.
  const ids = selected.map((p) => p.value.id).join(" ");
  useEffect(() => {
    menu.current?.querySelector<HTMLElement>("button")?.focus();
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

  const group = (label: string, children: React.ReactNode) => (
    <div key={label} role="group" aria-label={label} className="flex flex-wrap items-center gap-1">
      <span aria-hidden="true" className="min-w-16 text-sm text-muted">
        {label}
      </span>
      {children}
    </div>
  );
  // A choice is pressed when every selected piece has it.
  const pressed = (is: (p: Piece) => boolean) => all(is);
  const color = selected.every((p) => p.value.color === selected[0]?.value.color) ? selected[0]?.value.color : null;

  return (
    <div
      ref={menu}
      role="dialog"
      aria-label={`${title} options`}
      data-testid="piece-menu"
      className="fixed z-[40] flex max-w-[min(22rem,calc(100vw-1rem))] flex-col gap-2 rounded-lg border-2 border-accent bg-bg p-2 text-fg shadow-lg"
      style={{ left: at.left, top: at.top }}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="font-bold">{title}</p>
        <Button variant="ghost" iconOnly icon={<X size={18} />} title="Close" onClick={onClose}>
          Close options
        </Button>
      </div>
      {options.map((o) =>
        group(
          o.label,
          o.choices.map((c) => (
            <Button key={c.label} variant="tool" aria-pressed={pressed(c.is)} onClick={() => onChange(c.change)}>
              {c.label}
            </Button>
          )),
        ),
      )}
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
      <Button variant="danger" icon={<Trash size={18} />} onClick={onDelete} className="self-start">
        Delete {name}
      </Button>
      {single ? null : <p className="text-sm text-muted">Delete or Backspace removes them all.</p>}
    </div>
  );
}
