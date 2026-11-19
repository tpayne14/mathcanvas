import { Check, Trash, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { colorName } from "../../doc/palette";
import { formatPair } from "../../math/format";
import { endOpen } from "../../math/pieces";
import { Button } from "../Button";
import { PIECE_COLORS, pieceName, type Piece, type Pieces, type Restyle } from "./pieceEdits";

/**
 * The options for one placed piece, beside it: its look (closed or open, solid
 * or dashed, which way a ray points), its color, and Delete. Each choice
 * applies at once, as its own undo step. Escape, × or tapping elsewhere closes it.
 */
export function PieceMenu({
  piece,
  pieces,
  anchor,
  onChange,
  onDelete,
  onClose,
}: {
  piece: Piece;
  pieces: Pieces;
  /** Where the piece is on screen: the menu opens beside it. */
  anchor: { x: number; y: number };
  onChange(change: Restyle): void;
  onDelete(): void;
  onClose(): void;
}) {
  const menu = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState({ left: anchor.x + 24, top: anchor.y - 24 });
  const name = pieceName(pieces, piece);
  const title = name.charAt(0).toUpperCase() + name.slice(1);

  // Beside the piece, kept on screen: to its right, or its left if there's no room.
  useLayoutEffect(() => {
    const el = menu.current;
    if (!el) return;
    const { offsetWidth: w, offsetHeight: h } = el;
    const gap = 28;
    const right = anchor.x + gap + w <= window.innerWidth - 8;
    const left = right ? anchor.x + gap : Math.max(8, anchor.x - gap - w);
    const top = Math.min(window.innerHeight - h - 8, Math.max(8, anchor.y - h / 2));
    setAt({ left, top });
  }, [anchor.x, anchor.y]);

  // Opens with its first choice focused, so the keyboard and screen readers land in it.
  useEffect(() => {
    menu.current?.querySelector<HTMLElement>("button")?.focus();
  }, [piece.value.id]);

  // Tapping anywhere else closes it (Escape is handled by Interactive graphing, which closes it first).
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (e.target instanceof Node && !menu.current?.contains(e.target)) onCloseRef.current();
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, []);

  const choice = (label: string, pressed: boolean, change: Restyle) => (
    <Button key={label} variant="tool" aria-pressed={pressed} onClick={() => onChange(change)}>
      {label}
    </Button>
  );
  const group = (label: string, children: React.ReactNode) => (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-1">
      <span aria-hidden="true" className="min-w-16 text-sm text-muted">
        {label}
      </span>
      {children}
    </div>
  );

  const groups: React.ReactNode[] = [];
  const v = piece.value;
  if (piece.list === "plotPoints" || (piece.list === "numberLinePieces" && piece.value.kind === "point")) {
    const open = Boolean((v as { open?: boolean }).open);
    groups.push(group("Point", [choice("Closed", !open, { open: false }), choice("Open", open, { open: true })]));
  }
  if (piece.list === "plotLines") {
    const line = piece.value;
    groups.push(
      group("Line", [
        choice("Solid", !line.dashed, { dashed: false }),
        choice("Dashed", line.dashed, { dashed: true }),
      ]),
    );
    // A segment's two ends, each closed or open, named as their handles are (with where they are).
    if (line.kind === "segment") {
      const aOpen = endOpen(line, "a");
      const bOpen = endOpen(line, "b");
      groups.push(
        group(`First point ${formatPair(line.a.x, line.a.y)}`, [
          choice("Closed", !aOpen, { aOpen: false }),
          choice("Open", aOpen, { aOpen: true }),
        ]),
        group(`Second point ${formatPair(line.b.x, line.b.y)}`, [
          choice("Closed", !bOpen, { bOpen: false }),
          choice("Open", bOpen, { bOpen: true }),
        ]),
      );
    }
  }
  if (piece.list === "numberLinePieces" && piece.value.kind === "segment") {
    const s = piece.value;
    groups.push(
      group("Left end", [
        choice("Closed", !s.fromOpen, { fromOpen: false }),
        choice("Open", s.fromOpen, { fromOpen: true }),
      ]),
      group("Right end", [choice("Closed", !s.toOpen, { toOpen: false }), choice("Open", s.toOpen, { toOpen: true })]),
    );
  }
  if (piece.list === "numberLinePieces" && piece.value.kind === "ray") {
    const r = piece.value;
    groups.push(
      group("End", [choice("Closed", !r.open, { open: false }), choice("Open", r.open, { open: true })]),
      group("Points", [
        choice("Left", r.toward === "left", { toward: "left" }),
        choice("Right", r.toward === "right", { toward: "right" }),
      ]),
    );
  }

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
      {groups}
      <div role="group" aria-label="Color" className="flex flex-wrap items-center gap-1">
        <span aria-hidden="true" className="min-w-16 text-sm text-muted">
          Color
        </span>
        {PIECE_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={v.color === c}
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
              {v.color === c ? <Check size={16} strokeWidth={3} /> : null}
            </span>
          </button>
        ))}
      </div>
      <Button variant="danger" icon={<Trash size={18} />} onClick={onDelete} className="self-start">
        Delete {name}
      </Button>
    </div>
  );
}
