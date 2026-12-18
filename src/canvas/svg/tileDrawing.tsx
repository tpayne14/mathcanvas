import { frameState } from "../../doc/tileFrame";
import type { ReactNode } from "react";
import { labelOf, pieceList, pieceRect, tileFont } from "../../doc/tilePieces";
import type { TilePiece, Tiles } from "../../doc/types";

/**
 * The tiles of a mat, drawn (roadmap 2.26, Track O): used by the board (`drawTiles` in objects.tsx) and the tile
 * mode, so a mat looks the same in both. A positive tile has a plain tint, a solid edge and a plus sign; a negative
 * tile has diagonal hatching, a dashed edge and a minus sign, so the two never differ by color alone (the sign is
 * written on it, and the pattern and edge differ too).
 */
export interface TileDrawing {
  readonly pieces: Readonly<Record<string, TilePiece>>;
  /** Board units (or screen pixels in the mode) a 1 tile is across. */
  readonly unit: number;
  readonly variable?: string;
  readonly stroke: string;
  /** An id for the hatch pattern, unique on the page. */
  readonly hatchId: string;
  /** Tiles drawn as selected (a thick ring), and tiles in a highlighted zero pair (a dashed outline together). */
  readonly selected?: ReadonlySet<string>;
  readonly paired?: ReadonlySet<string>;
  /** Tiles lifted off the mat in a drag are drawn here by the mode, not here. */
  readonly skip?: ReadonlySet<string>;
  /** Tiles drawn faded (a tile being dragged where letting go takes it away). */
  readonly faded?: ReadonlySet<string>;
  /** The smallest text, in the same units as `unit`. */
  readonly minFont?: number;
}

/** One tile's picture, at its own place (`translate`): the edge, the pattern and the sign. */
export function TileShape({
  piece,
  unit,
  variable,
  stroke,
  hatchId,
  selected,
  paired,
  minFont,
  id,
  at,
  bare,
  faded,
}: {
  piece: TilePiece;
  unit: number;
  variable?: string;
  stroke: string;
  hatchId: string;
  selected?: boolean;
  paired?: boolean;
  minFont?: number;
  id?: string;
  at?: { x: number; y: number };
  /** No writing on it (the tray names a tile beside it, in text that can be as large as it needs). */
  bare?: boolean;
  faded?: boolean;
}): ReactNode {
  const r = pieceRect(piece);
  const w = r.w * unit;
  const h = r.h * unit;
  const negative = piece.sign === "negative";
  const text = labelOf(piece.kind, piece.sign, variable);
  const font = tileFont(unit, minFont);
  const wide = font * 0.62 * text.length + 6;
  return (
    <g
      data-part={negative ? "negative-tile" : "positive-tile"}
      data-tile-id={id}
      data-selected={selected ? "" : undefined}
      opacity={faded ? 0.45 : undefined}
      transform={`translate(${at ? at.x : piece.x * unit} ${at ? at.y : piece.y * unit})`}
    >
      <rect
        width={w}
        height={h}
        rx={2}
        fill={negative ? `url(#${hatchId})` : stroke}
        fillOpacity={negative ? 1 : 0.14}
        stroke={stroke}
        strokeWidth={2}
        strokeDasharray={negative ? "7 3" : undefined}
        vectorEffect="non-scaling-stroke"
      />
      {negative && !bare ? (
        <rect x={(w - wide) / 2} y={(h - font * 1.3) / 2} width={wide} height={font * 1.3} rx={3} fill="#ffffff" />
      ) : null}
      {bare ? null : (
        <text
          className="mc-text"
          x={w / 2}
          y={h / 2}
          fontSize={font}
          fontWeight={700}
          fill={stroke}
          textAnchor="middle"
          dominantBaseline="central"
        >
          {text}
        </text>
      )}
      {paired ? (
        <rect
          data-part="zero-pair"
          x={-3}
          y={-3}
          width={w + 6}
          height={h + 6}
          rx={4}
          fill="none"
          stroke={stroke}
          strokeWidth={3}
          strokeDasharray="3 4"
          vectorEffect="non-scaling-stroke"
        />
      ) : null}
      {selected ? (
        <rect
          data-part="selected-ring"
          x={-4}
          y={-4}
          width={w + 8}
          height={h + 8}
          rx={5}
          fill="none"
          stroke={stroke}
          strokeWidth={3}
          vectorEffect="non-scaling-stroke"
        />
      ) : null}
    </g>
  );
}

/** The hatch for negative tiles: a pattern to put in `<defs>` once. */
export function TileHatch({ id, stroke }: { id: string; stroke: string }): ReactNode {
  return (
    <pattern id={id} width={6} height={6} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width={6} height={6} fill="#ffffff" />
      <path d="M0 0V6" stroke={stroke} strokeWidth={2.5} />
    </pattern>
  );
}

/** Every tile of a mat, oldest first (so a newer one is drawn on top). */
export function TilePieces(d: TileDrawing): ReactNode {
  return pieceList(d.pieces)
    .filter((p) => !d.skip?.has(p.id))
    .map((p) => (
      <TileShape
        key={p.id}
        id={p.id}
        piece={p}
        unit={d.unit}
        variable={d.variable}
        stroke={d.stroke}
        hatchId={d.hatchId}
        selected={d.selected?.has(p.id)}
        paired={d.paired?.has(p.id)}
        faded={d.faded?.has(p.id)}
        minFont={d.minFont}
      />
    ));
}

/** The mat's area: a dashed outline, and for an equation mat the = line between the two sides. */
export function MatArea({
  mat,
  unit,
  width,
  height,
  stroke,
  balanced = true,
}: {
  mat: Pick<Tiles, "matLayout" | "equalsX" | "variable"> & { readonly frameAt?: Tiles["frameAt"] };
  unit: number;
  width: number;
  height: number;
  stroke: string;
  /** An equation mat whose sides have stopped matching what it was set to: the = becomes a quiet ≠. */
  balanced?: boolean;
}): ReactNode {
  const corner = mat.matLayout === "area" ? (mat.frameAt ?? { x: 5, y: 5 }) : null;
  const equalsX = mat.matLayout === "equation" ? (mat.equalsX ?? width / unit / 2) * unit : null;
  return (
    <>
      <rect
        data-part="mat"
        width={width}
        height={height}
        rx={6}
        // A faint tint, so the whole mat can be pressed and not only its edge.
        fill={stroke}
        fillOpacity={0.04}
        stroke={stroke}
        strokeOpacity={0.55}
        strokeWidth={1.5}
        strokeDasharray="6 5"
        vectorEffect="non-scaling-stroke"
      />
      {equalsX !== null ? (
        <>
          <line
            x1={equalsX}
            x2={equalsX}
            y1={0}
            y2={height}
            stroke={stroke}
            strokeOpacity={0.55}
            strokeWidth={1.5}
            vectorEffect="non-scaling-stroke"
          />
          <text
            data-part="equals"
            className="mc-text"
            x={equalsX}
            y={height / 2}
            fontSize={Math.max(14, unit * 1.2)}
            fontWeight={700}
            fill={stroke}
            textAnchor="middle"
            dominantBaseline="central"
            // Not balanced: a muted ≠ in the same place (the mark differs from =, so it isn't colour alone).
            fillOpacity={balanced ? 1 : 0.55}
            style={{ paintOrder: "stroke", stroke: "#ffffff", strokeWidth: 6 }}
          >
            {balanced ? "=" : "≠"}
          </text>
        </>
      ) : null}
      {corner ? (
        <>
          <line
            data-part="frame-edge"
            x1={corner.x * unit}
            x2={corner.x * unit}
            y1={0}
            y2={height}
            stroke={stroke}
            strokeOpacity={0.55}
            strokeWidth={1.5}
            vectorEffect="non-scaling-stroke"
          />
          <line
            data-part="frame-edge"
            x1={0}
            x2={width}
            y1={corner.y * unit}
            y2={corner.y * unit}
            stroke={stroke}
            strokeOpacity={0.55}
            strokeWidth={1.5}
            vectorEffect="non-scaling-stroke"
          />
          <text
            data-part="frame-times"
            className="mc-text"
            x={(corner.x * unit) / 2}
            y={(corner.y * unit) / 2}
            fontSize={Math.max(14, unit * 1.2)}
            fontWeight={700}
            fill={stroke}
            fillOpacity={0.55}
            textAnchor="middle"
            dominantBaseline="central"
          >
            ×
          </text>
        </>
      ) : null}
    </>
  );
}

/**
 * What a mat says in words, drawn with it: an area frame still to fill says so quietly inside its bottom edge; under
 * the mat go a paused link ("Not linked: …") and, once a frame is filled, the product it makes.
 */
export function MatNotes({
  mat,
  note,
  unit,
  height,
  stroke,
  insideOnly = false,
}: {
  mat: Parameters<typeof frameState>[0] & { readonly matLayout: Tiles["matLayout"] };
  note?: string;
  /** Only what goes inside the mat (the tile mode says the rest in its top line). */
  insideOnly?: boolean;
  unit: number;
  height: number;
  stroke: string;
}): ReactNode {
  const frame = mat.matLayout === "area" ? frameState(mat) : null;
  const under = [note, frame?.state === "filled" ? frame.written : undefined].filter(Boolean) as string[];
  const size = Math.max(14, unit * 0.55);
  return (
    <>
      {frame && frame.state === "fill" ? (
        <text
          data-part="frame-status"
          className="mc-text"
          x={8}
          y={height - 10}
          fontSize={Math.max(14, unit * 0.5)}
          fill={stroke}
          fillOpacity={0.7}
        >
          {frame.message}
        </text>
      ) : null}
      {(insideOnly ? [] : under).map((line, i) => (
        <text
          key={i}
          data-part="mat-note"
          className="mc-text"
          x={0}
          y={height + (i + 1) * Math.max(18, unit * 0.75)}
          fontSize={size}
          fontWeight={frame?.state === "filled" && line === frame.written ? 700 : 400}
          fill={stroke}
        >
          {line}
        </text>
      ))}
    </>
  );
}
