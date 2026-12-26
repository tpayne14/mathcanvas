import { UNFILLED_QUESTION } from "../../doc/questionSlot";
import { hasInlineMath } from "../../doc/inlineMath";
import type { CSSProperties, ReactNode } from "react";
import { PICTURE_DATA } from "../../doc/validate";
import {
  isLineKind,
  type DocObject,
  type Frame,
  type Geometry,
  type Note,
  type GlossaryCard,
  type Picture,
  type Shape,
  type Table,
  type TextBlock,
  type Tiles,
  type XBox,
  type Calculator,
  type QuestionBox,
  type Sticker,
} from "../../doc/types";
import { STICKER_COLORS, STICKER_FONT_SIZE, STICKER_SIZE, STICKER_WORDS } from "../../doc/stickers";
import { STICKER_ICONS } from "../../ui/stickerIcons";
import { noteColor } from "../../doc/palette";
import { drawGridMath } from "./gridMathDraw";
import { MatArea, MatNotes, TileHatch, TilePieces } from "./tileDrawing";
import { isBalanced } from "../../doc/tileLink";
import { CALCULATOR_SHOWN_LINES, calculatorSize } from "../../doc/calculator";
import { CalculatorOffNote } from "./CalculatorOffNote";
import { BOX_NAMES, quadraticLatex, xboxBoxes, xboxChecks, xboxSize } from "../../doc/xbox";
import { GlossaryPictureArt } from "../../ui/glossary/GlossaryPicture";
import { GeometryView } from "../../ui/geometry/GeometryView";
import { layoutText, wrapText } from "./textLayout";
import {
  arrowheadPoints,
  clipIdFor,
  cornerRadius,
  diamondPoints,
  drawnStrokeWidth,
  freehandPath,
  darkHighlighterColor,
  HIGHLIGHTER_OPACITY,
  HIGHLIGHTER_SIZE_PER_WIDTH,
  LABEL_FONT_SIZE,
  LINE_HEIGHT,
  GLOSSARY_LINE_HEIGHT,
  glossaryCardLayout,
  localBox,
  noteLayout,
  midpointAlong,
  pointsAttribute,
  textLines,
} from "./drawing";

/**
 * What each document object draws as on the new board (docs/canvas-plan.md, section 2 and step 4), in its
 * own units from (0, 0); ObjectView places it. Colors are the object's own, from the document; the board
 * darkens the whole drawing for the dark theme (board.css), as the Excalidraw board does.
 */

/** A frame's edge and name, as the Excalidraw board draws them (build.ts: its fixed gray edge). */
const FRAME_EDGE = "#bbbbbb";
const FRAME_NAME = "#999999";
export const FRAME_NAME_SIZE = 14;
/** The gap between a frame's name and its top edge (the name's baseline). */
export const FRAME_NAME_GAP = 6;
const FRAME_RADIUS = 8;
/** Excalidraw writes this above a frame with no name. */
const UNNAMED_FRAME = "Frame";

/** Lines of text, each a `<tspan>`, starting `top` units down and centered on `x` when `anchor` is middle. */
function lines(
  text: string,
  fontSize: number,
  x: number,
  top: number,
  anchor: "start" | "middle",
  lineHeight = LINE_HEIGHT,
) {
  const step = fontSize * lineHeight;
  return textLines(text).map((line, i) => (
    // Not `dominant-baseline: central` (Safari on an iPhone ignores it, so the text sat in the top of its box):
    // the baseline is half a line down plus the 0.35 em that centers a line of text, as the editor's CSS does.
    <tspan key={i} x={x} y={top + step * (i + 0.5)} dy="0.35em" textAnchor={anchor}>
      {/* An empty line still takes its space, so the lines after it stay where they were typed. */}
      {line || " "}
    </tspan>
  ));
}

function drawText(obj: TextBlock): ReactNode {
  // Text with a formula in it is drawn in the HTML layer (MathLayer), as equations are; its box here still
  // takes the pointer and the focus.
  if (hasInlineMath(obj.text)) return null;
  const { lines: shown } = layoutText(obj, LINE_HEIGHT);
  return (
    <text
      className="mc-text"
      fontSize={obj.fontSize}
      fill={obj.style.stroke}
      fontWeight={obj.bold ? 700 : undefined}
      fontStyle={obj.italic ? "italic" : undefined}
      textDecoration={obj.underline ? "underline" : undefined}
    >
      {lines(shown.join("\n"), obj.fontSize, 0, 0, "start")}
    </text>
  );
}

/**
 * A sticky note: a card in its color with a solid edge (so it shows in the high-contrast theme, where the shadow
 * is dropped, and never by its color alone) and its writing wrapped inside. It grows downward with its text.
 */
function drawNote(obj: Note): ReactNode {
  const { width, height, lines: shown, padding } = noteLayout(obj);
  return (
    <>
      <rect className="mc-note-shadow" data-part="shadow" x={3} y={4} width={width} height={height} rx={4} />
      <rect
        data-part="card"
        width={width}
        height={height}
        rx={4}
        fill={noteColor(obj.color).value}
        stroke="#1e1e1e"
        strokeOpacity={0.55}
        strokeWidth={1.5}
        vectorEffect="non-scaling-stroke"
        pointerEvents="all"
      />
      <text className="mc-text" fontSize={obj.fontSize} fill={obj.style.stroke}>
        {lines(shown.join("\n"), obj.fontSize, padding, padding, "start")}
      </text>
    </>
  );
}

/**
 * A glossary card: a clean card (the surface color, a solid edge) with the word as a heading, its meaning, an example
 * and the picture, in one column. It reads the glossary at draw time, so it follows the glossary. The text color is
 * the object's, as a text box's is.
 */
function drawGlossaryCard(obj: GlossaryCard): ReactNode {
  const { width, height, padding, blocks, picture, entry } = glossaryCardLayout(obj);
  const rule = blocks.find((b) => b.kind === "heading");
  const ruleY = rule ? rule.y + rule.lines.length * rule.size * GLOSSARY_LINE_HEIGHT + 3 : 0;
  return (
    <g className="mc-glossary-card">
      <rect className="mc-note-shadow" data-part="shadow" x={3} y={4} width={width} height={height} rx={8} />
      <rect
        data-part="card"
        width={width}
        height={height}
        rx={8}
        fill="var(--mc-surface)"
        stroke="var(--mc-border)"
        strokeWidth={1.5}
        vectorEffect="non-scaling-stroke"
        pointerEvents="all"
      />
      {blocks.map((b, i) => (
        <text
          key={i}
          className="mc-text"
          fontSize={b.size}
          fill={b.kind === "label" ? "var(--mc-muted)" : obj.style.stroke}
          fontWeight={b.kind === "heading" || b.kind === "label" || obj.bold ? 700 : undefined}
          fontStyle={obj.italic && b.kind !== "heading" && b.kind !== "label" ? "italic" : undefined}
          textDecoration={obj.underline && (b.kind === "body" || b.kind === "missing") ? "underline" : undefined}
          data-part={b.kind}
        >
          {lines(b.lines.join("\n"), b.size, padding, b.y, "start", GLOSSARY_LINE_HEIGHT)}
        </text>
      ))}
      {entry ? (
        <line
          x1={padding}
          x2={width - padding}
          y1={ruleY}
          y2={ruleY}
          stroke="var(--mc-border)"
          strokeWidth={1.5}
          vectorEffect="non-scaling-stroke"
        />
      ) : null}
      {entry && picture ? (
        <svg
          data-part="picture"
          x={picture.x}
          y={picture.y}
          width={picture.width}
          height={picture.height}
          viewBox="0 0 280 170"
          aria-hidden="true"
        >
          <GlossaryPictureArt entry={entry} />
        </svg>
      ) : null}
    </g>
  );
}

/**
 * A mat of algebra tiles (Track O): its area, then each tile where it lies (drawn as in the tile mode,
 * tileDrawing.tsx). With no tiles it says so, in the mat's own words.
 */
function drawTiles(obj: Tiles, note?: string): ReactNode {
  const hatch = clipIdFor(`tiles-${obj.id}`);
  const font = Math.max(12, obj.unit * 0.55);
  const empty = Object.keys(obj.pieces).length === 0;
  return (
    <>
      <defs>
        <TileHatch id={hatch} stroke={obj.style.stroke} />
      </defs>
      <MatArea
        mat={obj}
        unit={obj.unit}
        width={obj.size.width}
        height={obj.size.height}
        stroke={obj.style.stroke}
        balanced={isBalanced(obj)}
      />
      <MatNotes mat={obj} note={note} unit={obj.unit} height={obj.size.height} stroke={obj.style.stroke} />
      {empty ? (
        <text
          className="mc-text"
          x={obj.size.width / 2}
          y={obj.size.height / 2 + (obj.matLayout === "equation" ? obj.unit * 1.5 : 0)}
          fontSize={font}
          fill={obj.style.stroke}
          textAnchor="middle"
          dominantBaseline="central"
        >
          No tiles yet
        </text>
      ) : null}
      <TilePieces
        pieces={obj.pieces}
        unit={obj.unit}
        variable={obj.variable}
        stroke={obj.style.stroke}
        hatchId={hatch}
      />
    </>
  );
}

/**
 * A scientific calculator: a box with its last few lines (each "expression = result", the result in bold) above the
 * line being typed, which has a caret, and the angle mode in the corner. Nothing is told by color alone.
 */
function drawCalculator(obj: Calculator): ReactNode {
  const u = obj.unit;
  const { width, height } = calculatorSize(u);
  const shown = obj.lines.slice(-CALCULATOR_SHOWN_LINES);
  const font = Math.max(12, u * 0.62);
  const small = Math.max(10, u * 0.4);
  return (
    <>
      <rect
        data-part="box"
        width={width}
        height={height}
        rx={8}
        fill="#ffffff"
        stroke={obj.style.stroke}
        strokeWidth={2}
        vectorEffect="non-scaling-stroke"
      />
      {shown.map((line, i) => (
        <g key={i} data-part="calculator-line">
          <text
            className="mc-text"
            x={u * 0.4}
            y={u * (i + 0.7)}
            fontSize={small}
            fill={obj.style.stroke}
            dominantBaseline="central"
          >
            {line.expr}
          </text>
          <text
            className="mc-text"
            x={width - u * 0.4}
            y={u * (i + 0.7)}
            fontSize={font}
            fontWeight={700}
            fill={obj.style.stroke}
            textAnchor="end"
            dominantBaseline="central"
          >
            {`= ${line.result.replace("-", "−")}`}
          </text>
        </g>
      ))}
      <line
        x1={0}
        x2={width}
        y1={u * (CALCULATOR_SHOWN_LINES + 0.1)}
        y2={u * (CALCULATOR_SHOWN_LINES + 0.1)}
        stroke={obj.style.stroke}
        strokeWidth={1}
        vectorEffect="non-scaling-stroke"
      />
      <text
        data-part="calculator-input"
        className="mc-text"
        x={u * 0.4}
        y={u * (CALCULATOR_SHOWN_LINES + 0.95)}
        fontSize={font}
        fill={obj.style.stroke}
        dominantBaseline="central"
      >
        {`${obj.input}▏`}
      </text>
      <text
        className="mc-text"
        x={width - u * 0.4}
        y={u * (CALCULATOR_SHOWN_LINES + 1.55)}
        fontSize={small}
        fill={obj.style.stroke}
        textAnchor="end"
        dominantBaseline="central"
      >
        {obj.angle === "degrees" ? "DEG" : "RAD"}
      </text>
      <CalculatorOffNote width={width} height={height} unit={u} />
    </>
  );
}

/**
 * A guided X-box: the two diagonals, and a box in each of the four triangles. A box says how it stands in its
 * writing and its edge as well as a mark: empty is "?" in a dotted edge, right is "✓" in a thick solid edge, and
 * not yet is "✗" in a dashed edge, so no state depends on color. The quadratic and a reminder are written below.
 */
function drawXBox(obj: XBox): ReactNode {
  const u = obj.unit;
  const { width } = xboxSize(u);
  const boxes = xboxBoxes(u);
  const checks = xboxChecks(obj);
  const font = Math.max(14, u * 0.5);
  const small = Math.max(12, u * 0.26);
  return (
    <>
      <path
        data-part="diagonals"
        d={`M0 0L${width} ${u * 5}M${width} 0L0 ${u * 5}`}
        stroke={obj.style.stroke}
        strokeWidth={2}
        fill="none"
        vectorEffect="non-scaling-stroke"
      />
      <rect
        width={width}
        height={u * 5}
        fill="none"
        stroke={obj.style.stroke}
        strokeWidth={1}
        vectorEffect="non-scaling-stroke"
      />
      {BOX_NAMES.map((name) => {
        const r = boxes[name];
        const state = checks[name].state;
        const value = obj.entries[name];
        const mark = state === "right" ? "✓" : state === "wrong" ? "✗" : "?";
        return (
          <g key={name} data-part={`xbox-${name}`} data-state={state}>
            <rect
              x={r.x}
              y={r.y}
              width={r.width}
              height={r.height}
              rx={4}
              fill="#ffffff"
              stroke={obj.style.stroke}
              strokeWidth={state === "right" ? 4 : 2}
              strokeDasharray={state === "wrong" ? "7 4" : state === "empty" ? "2 4" : undefined}
              vectorEffect="non-scaling-stroke"
            />
            <text
              className="mc-text"
              x={r.x + r.width / 2 - small * 0.4}
              y={r.y + r.height / 2}
              fontSize={font}
              fontWeight={700}
              fill={obj.style.stroke}
              textAnchor="middle"
              dominantBaseline="central"
            >
              {value === undefined ? "" : String(value).replace("-", "−")}
            </text>
            <text
              className="mc-text"
              x={r.x + r.width - small * 0.7}
              y={r.y + small * 0.9}
              fontSize={small}
              fontWeight={700}
              fill={obj.style.stroke}
              textAnchor="middle"
              dominantBaseline="central"
            >
              {mark}
            </text>
          </g>
        );
      })}
      <text
        className="mc-text"
        x={width / 2}
        y={u * 5.45}
        fontSize={small * 1.2}
        fontWeight={700}
        fill={obj.style.stroke}
        textAnchor="middle"
        dominantBaseline="central"
      >
        {quadraticLatex(obj).replace(/\^2/g, "²").replace(/-/g, "−").replace(/\+/g, " + ").replace(/−/g, " − ").trim()}
      </text>
      <text
        className="mc-text"
        x={width / 2}
        y={u * 6.05}
        fontSize={small}
        fill={obj.style.stroke}
        textAnchor="middle"
        dominantBaseline="central"
      >
        top: × · bottom: + · sides: multiply to top, add to bottom
      </text>
    </>
  );
}

/** A table's headings row is shaded lightly, as tables of values are in textbooks. */
import { readTableRows } from "../../doc/tablePoints";
import { isAcross, shownCells } from "../../doc/table";

const TABLE_HEADING_FILL = "#eef1f5";

/**
 * A table of values: its grid in its color, the headings row shaded and in bold, each cell's writing
 * centered in it and cut off at its edges.
 */
function drawTable(obj: Table): ReactNode {
  const { width, height } = obj.size;
  // Drawn as shown: for "across" the stored cells are turned round, so the headings are the first column.
  const across = isAcross(obj);
  const shown = shownCells(obj);
  const rows = shown.length;
  const columns = shown[0]?.length ?? 0;
  if (!rows || !columns) return null;
  const w = width / columns;
  const h = height / rows;
  const clip = clipIdFor(`table-${obj.id}`);
  return (
    <>
      <clipPath id={clip}>
        <rect width={width} height={height} />
      </clipPath>
      <rect data-part="headings" width={across ? w : width} height={across ? height : h} fill={TABLE_HEADING_FILL} />
      <g clipPath={`url(#${clip})`}>
        {shown.map((row, r) =>
          row.map((value, c) =>
            value ? (
              <text
                key={`${r},${c}`}
                className="mc-text"
                x={(c + 0.5) * w}
                y={(r + 0.5) * h}
                fontSize={obj.fontSize}
                fontWeight={(across ? c === 0 : r === 0) ? 700 : undefined}
                fill={obj.style.stroke}
                textAnchor="middle"
                dominantBaseline="central"
              >
                {value}
              </text>
            ) : null,
          ),
        )}
      </g>
      <path
        data-part="grid"
        d={[
          ...Array.from({ length: columns - 1 }, (_, i) => `M${tidyNumber((i + 1) * w)} 0V${tidyNumber(height)}`),
          ...Array.from({ length: rows - 1 }, (_, i) => `M0 ${tidyNumber((i + 1) * h)}H${tidyNumber(width)}`),
        ].join("")}
        fill="none"
        stroke={obj.style.stroke}
        strokeWidth={1}
        vectorEffect="non-scaling-stroke"
      />
      <rect
        width={width}
        height={height}
        fill="none"
        stroke={obj.style.stroke}
        strokeWidth={2}
        vectorEffect="non-scaling-stroke"
      />
      {/* A table linked to a graph marks each row it doesn't plot with a warning icon alone: its name and tooltip say
          why (the owner's request, 16 December 2026). While the table is edited, the editor draws them instead. */}
      {obj.graphLink !== undefined
        ? readTableRows(obj.cells).skipped.map((row) => (
            <g key={`skipped-${row}`} data-part="skipped" data-table={obj.id} role="img" aria-label={NOT_PLOTTED}>
              <title>{NOT_PLOTTED}</title>
              <text
                className="mc-text"
                x={across ? (row + 0.5) * w : width + 10}
                y={across ? height + 14 : (row + 0.5) * h}
                textAnchor={across ? "middle" : undefined}
                fontSize={Math.max(18, Math.min(obj.fontSize, 22))}
                style={{ fill: SKIPPED_ROW_COLOR }}
                dominantBaseline="central"
              >
                ⚠
              </text>
            </g>
          ))
        : null}
    </>
  );
}

/** The words of the mark beside a row a linked table doesn't plot: its tooltip and its accessible name. */
export const NOT_PLOTTED = "Not plotted: missing x or y value";

/** The mark beside a row a linked table doesn't plot: it is interface, so it follows the theme (and high contrast). */
export const SKIPPED_ROW_COLOR = "var(--mc-warn)";

const tidyNumber = (n: number) => Math.round(n * 100) / 100;

/** Text written in a shape (centered in its box) or on a line or arrow (centered at its middle). */
/** Space kept between a shape's text and its edge (Excalidraw's bound-text padding). */
const LABEL_PADDING = 5;

/**
 * How wide text written in a box shape can be (step 13): the room across its middle, as the Excalidraw
 * board wraps it (an oval's inscribed box, half a diamond).
 */
export function labelWidth(kind: Shape["kind"], width: number, fontSize: number = LABEL_FONT_SIZE): number {
  const room = kind === "ellipse" ? width / Math.SQRT2 : kind === "diamond" ? width / 2 : width;
  return Math.max(fontSize, room - LABEL_PADDING * 2);
}

/** The size of a shape's text: its own, or the standard label size. */
export const labelFontSize = (obj: Shape): number => obj.fontSize ?? LABEL_FONT_SIZE;

/** A shape's text in lines: wrapped to a box shape (textLayout.ts), as typed on a line or arrow. */
export function labelLines(obj: Shape): string[] {
  if (isLineKind(obj.kind)) return textLines(obj.text);
  return wrapText(obj.text, labelFontSize(obj), labelWidth(obj.kind, obj.size.width, labelFontSize(obj)));
}

function shapeLabel(obj: Shape): ReactNode {
  if (!obj.text) return null;
  const middle = isLineKind(obj.kind) ? midpointAlong(obj.points) : { x: obj.size.width / 2, y: obj.size.height / 2 };
  const wrapped = labelLines(obj);
  const size = labelFontSize(obj);
  const height = wrapped.length * size * LINE_HEIGHT;
  return (
    <text className="mc-text" data-part="label" fontSize={size} fill={obj.style.stroke}>
      {lines(wrapped.join("\n"), size, middle.x, middle.y - height / 2, "middle")}
    </text>
  );
}

function drawShape(obj: Shape): ReactNode {
  const strokeWidth = drawnStrokeWidth(obj.kind, obj.style.strokeWidth);
  const paint = {
    stroke: obj.style.stroke,
    strokeWidth,
    strokeLinejoin: "round" as const,
    strokeLinecap: "round" as const,
  };
  const fill = obj.style.fill ?? "none";
  const { width, height } = obj.size;
  // Picked anywhere inside, even unfilled (step 8).
  const inside = { pointerEvents: "visible" as const };
  let body: ReactNode;
  switch (obj.kind) {
    case "rectangle": {
      const r = cornerRadius(width, height);
      body = <rect width={width} height={height} rx={r} ry={r} fill={fill} {...paint} {...inside} />;
      break;
    }
    case "ellipse":
      body = (
        <ellipse cx={width / 2} cy={height / 2} rx={width / 2} ry={height / 2} fill={fill} {...paint} {...inside} />
      );
      break;
    case "diamond":
      body = <polygon points={diamondPoints(width, height)} fill={fill} {...paint} {...inside} />;
      break;
    case "line":
    case "arrow": {
      const head = obj.kind === "arrow" ? arrowheadPoints(obj.points) : null;
      body = (
        <>
          <polyline points={pointsAttribute(obj.points)} fill="none" {...paint} />
          {head && <polyline data-part="arrowhead" points={pointsAttribute(head)} fill="none" {...paint} />}
        </>
      );
      break;
    }
  }
  return (
    <>
      {body}
      {shapeLabel(obj)}
    </>
  );
}

function drawFreehand(obj: Extract<DocObject, { type: "freehand" }>): ReactNode {
  return (
    <>
      {obj.style.fill && obj.points.length > 2 && (
        <polygon data-part="fill" points={pointsAttribute(obj.points)} fill={obj.style.fill} stroke="none" />
      )}
      {obj.highlighter ? (
        <path
          data-part="highlight"
          d={freehandPath(obj.points, obj.style.strokeWidth, HIGHLIGHTER_SIZE_PER_WIDTH)}
          fill={obj.style.stroke}
          fillOpacity={HIGHLIGHTER_OPACITY}
          style={{ "--mc-dark-fill": darkHighlighterColor(obj.style.stroke) } as CSSProperties}
          stroke="none"
        />
      ) : (
        <path d={freehandPath(obj.points, obj.style.strokeWidth)} fill={obj.style.stroke} stroke="none" />
      )}
    </>
  );
}

function drawPicture(obj: Picture): ReactNode {
  const { width, height } = obj.size;
  // Only pictures kept in the file are drawn (validate.ts lets nothing else in); never a web address.
  if (!PICTURE_DATA.test(obj.src)) return <rect width={width} height={height} fill="none" />;
  return <image href={obj.src} width={width} height={height} preserveAspectRatio="none" />;
}

/**
 * A frame's edge and name, and the clip path that cuts what's in it off at its edges (ObjectView applies
 * it to each object in the frame, by id, so moving the frame never redraws them).
 */
function drawFrame(obj: Frame): ReactNode {
  const { width, height } = obj.size;
  return (
    <>
      {/* In board units, where the frame is: a clip path is in the space of what it clips (each object's
          outer group, which isn't moved), not of the frame's group it's written in. */}
      <clipPath id={clipIdFor(obj.id)}>
        <rect x={obj.position.x} y={obj.position.y} width={width} height={height} rx={FRAME_RADIUS} ry={FRAME_RADIUS} />
      </clipPath>
      <rect
        data-part="edge"
        width={width}
        height={height}
        rx={FRAME_RADIUS}
        ry={FRAME_RADIUS}
        fill="none"
        stroke={FRAME_EDGE}
        strokeWidth={2}
        vectorEffect="non-scaling-stroke"
      />
      <text className="mc-text" data-part="name" x={0} y={-FRAME_NAME_GAP} fontSize={FRAME_NAME_SIZE} fill={FRAME_NAME}>
        {obj.label.trim() || UNNAMED_FRAME}
      </text>
    </>
  );
}

/** How big a question box's own words are, and how they break. */
const QUESTION_WORDS = 18;
const QUESTION_LINES = UNFILLED_QUESTION.replace("from a ", "from a\n").split("\n");

/**
 * A question box with nothing to fill it: a dashed card saying what it is. With a source, the HTML layer's card covers
 * it (board.css hides the words), and a copy as a picture still says only this.
 */
/** A sticker: its icon in a round badge and its words beside it, laid out at STICKER_SIZE and scaled to fit. */
function drawSticker(obj: Sticker): ReactNode {
  const { width, height } = obj.size;
  const scale = Math.min(width / STICKER_SIZE.width, height / STICKER_SIZE.height);
  const { card, ink, edge, badge } = STICKER_COLORS;
  const Icon = STICKER_ICONS[obj.sticker];
  const middle = STICKER_SIZE.height / 2;
  return (
    <>
      <rect
        data-part="box"
        width={width}
        height={height}
        rx={height / 2}
        fill={card}
        stroke={edge}
        strokeWidth={2}
        vectorEffect="non-scaling-stroke"
        pointerEvents="all"
      />
      <g
        data-part="sticker"
        transform={`translate(${(width - STICKER_SIZE.width * scale) / 2} ${(height - STICKER_SIZE.height * scale) / 2}) scale(${scale})`}
      >
        <circle cx={middle} cy={middle} r={22} fill={badge} stroke={ink} strokeWidth={1.5} />
        <Icon x={middle - 14} y={middle - 14} width={28} height={28} color={ink} aria-hidden="true" />
        <text
          className="mc-text"
          x={middle + 32}
          y={middle}
          dy="0.35em"
          fontSize={STICKER_FONT_SIZE}
          fontWeight={700}
          fill={ink}
        >
          {STICKER_WORDS[obj.sticker]}
        </text>
      </g>
    </>
  );
}

function drawQuestion(obj: QuestionBox): ReactNode {
  const { width, height } = obj.size;
  return (
    <>
      <rect
        data-part="box"
        width={width}
        height={height}
        rx={8}
        ry={8}
        fill="#ffffff"
        stroke="#5f6675"
        strokeWidth={2}
        strokeDasharray="8 6"
      />
      <g data-part="question-words" fill="#16181d" fontSize={QUESTION_WORDS} textAnchor="middle">
        {QUESTION_LINES.map((line, i) => (
          <text key={line} x={width / 2} y={height / 2 + i * QUESTION_WORDS * 1.4} className="mc-text">
            {line}
          </text>
        ))}
      </g>
    </>
  );
}

/**
 * Geometry is drawn as on the Excalidraw board (`GeometryView` with `board`), nested in the object's own
 * group, so it stacks with everything else and turns with its box. An empty one keeps its outline.
 */
function drawGeometry(obj: Geometry): ReactNode {
  return (
    <GeometryView geometry={obj} emptyHint={obj.onBackground ? undefined : "Double-click to add shapes"} board nested />
  );
}

/**
 * The drawing of one object. An equation's glyphs and a graph (its plot and sliders) are HTML, drawn in the
 * board's HTML layer (MathLayer.tsx); here they're their box, which the focus, the ring and, later, the
 * pointer use.
 */
export function drawObject(obj: DocObject, note?: string): ReactNode {
  return (
    <>
      {drawing(obj, note)}
      {hitArea(obj)}
    </>
  );
}

/** How wide, in screen pixels, a line, pen stroke or frame edge can be picked (docs/canvas-plan.md, section 2). */
export const HIT_WIDTH = 16;

/**
 * What the pointer picks an object by (step 8), invisible: lines, arrows and pen strokes along their
 * points, at least HIT_WIDTH screen pixels wide at every zoom; a frame along its edge (its name is picked
 * as drawn), so what's inside it can be picked through it; text, equations, graphs, geometry and
 * pictures anywhere in their box. Shapes are picked anywhere inside, filled or not (`pointer-events`
 * on the shape itself).
 */
function hitArea(obj: DocObject): ReactNode {
  const line = {
    "data-part": "hit",
    fill: "none",
    stroke: "transparent",
    strokeWidth: HIT_WIDTH,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    vectorEffect: "non-scaling-stroke",
    pointerEvents: "stroke",
  };
  switch (obj.type) {
    case "shape":
      return isLineKind(obj.kind) ? <polyline points={pointsAttribute(obj.points)} {...line} /> : null;
    case "freehand":
      return <polyline points={pointsAttribute(obj.points)} {...line} />;
    case "frame":
      return <rect width={obj.size.width} height={obj.size.height} rx={FRAME_RADIUS} ry={FRAME_RADIUS} {...line} />;
    default: {
      const b = localBox(obj);
      return (
        <rect
          data-part="hit"
          x={b.minX}
          y={b.minY}
          width={b.maxX - b.minX}
          height={b.maxY - b.minY}
          fill="none"
          pointerEvents="all"
        />
      );
    }
  }
}

function drawing(obj: DocObject, note?: string): ReactNode {
  switch (obj.type) {
    case "text":
      return drawText(obj);
    case "note":
      return drawNote(obj);
    case "glossaryCard":
      return drawGlossaryCard(obj);
    case "shape":
      return drawShape(obj);
    case "freehand":
      return drawFreehand(obj);
    case "image":
      return drawPicture(obj);
    case "table":
      return drawTable(obj);
    case "tiles":
      return drawTiles(obj, note);
    case "xbox":
      return drawXBox(obj);
    case "calculator":
      return drawCalculator(obj);
    case "gridMath":
      return drawGridMath(obj);
    case "frame":
      return drawFrame(obj);
    case "question":
      return drawQuestion(obj);
    case "sticker":
      return drawSticker(obj);
    case "geometry":
      return drawGeometry(obj);
    case "equation":
    case "system":
    case "graph": {
      const b = localBox(obj);
      return <rect data-part="box" width={b.maxX - b.minX} height={b.maxY - b.minY} fill="none" />;
    }
  }
}
