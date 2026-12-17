import type { ReactNode } from "react";
import type { GlossaryEntry, PictureSpec } from "../../math/glossary";

/**
 * The picture of a glossary word (roadmap 2.20), drawn by code from the entry's data. Only design tokens are used
 * for color, text is at least 14 px at the size it is shown (the box is 280 wide and shown at that width), and
 * every mark has a word beside it, so color is never the only cue. The picture is named by its description.
 */

const W = 280;
const H = 170;
const TEXT = 16;
const FG = "var(--mc-fg)";
const MUTED = "var(--mc-muted)";
const ACCENT = "var(--mc-accent)";
const OK = "var(--mc-ok)";
const WARN = "var(--mc-warn)";
const LINE = "var(--mc-border)";
const BG = "var(--mc-bg)";

/** The plane: x from -4 to 4 and y from -3 to 3, 26 units of picture to a unit of number. */
const U = 26;
const OX = 140;
const OY = 85;
const px = (x: number) => OX + x * U;
const py = (y: number) => OY - y * U;

function Label({
  x,
  y,
  children,
  anchor = "middle",
  color = FG,
}: {
  x: number;
  y: number;
  children: ReactNode;
  anchor?: "start" | "middle" | "end";
  color?: string;
}) {
  return (
    <text x={x} y={y} textAnchor={anchor} fontSize={TEXT} fill={color} fontFamily="var(--mc-font)">
      {children}
    </text>
  );
}

function Plane() {
  return (
    <g stroke={LINE} strokeWidth={1.5} fill="none">
      <line x1={px(-4)} y1={py(0)} x2={px(4)} y2={py(0)} />
      <line x1={px(0)} y1={py(-3)} x2={px(0)} y2={py(3)} />
    </g>
  );
}

/** A dot with a ring in the background color, so it shows on a line. */
function Dot({ x, y, color }: { x: number; y: number; color: string }) {
  return <circle cx={x} cy={y} r={5.5} fill={color} stroke={BG} strokeWidth={2} />;
}

function Expression({ spec }: { spec: Extract<PictureSpec, { kind: "expression" }> }) {
  const step = Math.min(56, (W - 20) / spec.parts.length);
  const left = (W - step * spec.parts.length) / 2;
  return (
    <>
      {spec.parts.map((part, i) => {
        const cx = left + step * i + step / 2;
        return (
          <g key={i}>
            <text x={cx} y={78} textAnchor="middle" fontSize={32} fill={FG} fontFamily="var(--mc-font)">
              {part.text}
            </text>
            {part.label ? (
              <>
                <path d={`M${cx - step / 2 + 6} 92 v6 h${step - 12} v-6`} fill="none" stroke={ACCENT} strokeWidth={2} />
                <Label x={cx} y={122} color={ACCENT}>
                  {part.label}
                </Label>
              </>
            ) : null}
          </g>
        );
      })}
    </>
  );
}

function Line({ spec }: { spec: Extract<PictureSpec, { kind: "line" }> }) {
  const { slope: m, intercept: b } = spec;
  const x1 = -3;
  const x2 = 2;
  return (
    <>
      <Plane />
      <line x1={px(x1)} y1={py(m * x1 + b)} x2={px(x2)} y2={py(m * x2 + b)} stroke={ACCENT} strokeWidth={3} />
      {spec.marks.includes("rise-run") ? (
        <g>
          <path
            d={`M${px(0)} ${py(b)} H${px(2)} V${py(b + 2 * m)}`}
            fill="none"
            stroke={WARN}
            strokeWidth={2.5}
            strokeDasharray="6 4"
          />
          <Label x={px(1)} y={py(b) + 20} color={WARN}>
            run
          </Label>
          <Label x={px(2) + 8} y={py(b + m) + 5} anchor="start" color={WARN}>
            rise
          </Label>
        </g>
      ) : null}
      {spec.marks.includes("y-intercept") ? (
        <g>
          <Dot x={px(0)} y={py(b)} color={OK} />
          <Label x={px(0) - 10} y={py(b) - 12} anchor="end" color={OK}>
            y-intercept
          </Label>
        </g>
      ) : null}
      {spec.marks.includes("x-intercept") ? (
        <g>
          <Dot x={px(-b / m)} y={py(0)} color={OK} />
          <Label x={px(-b / m) + 6} y={py(0) + 22} anchor="start" color={OK}>
            x-intercept
          </Label>
        </g>
      ) : null}
    </>
  );
}

function Parabola({ spec }: { spec: Extract<PictureSpec, { kind: "parabola" }> }) {
  const points: string[] = [];
  for (let i = 0; i <= 40; i++) {
    const x = -2 + i * 0.1;
    points.push(`${px(x).toFixed(1)},${py(x * x - 1).toFixed(1)}`);
  }
  return (
    <>
      <Plane />
      <polyline points={points.join(" ")} fill="none" stroke={ACCENT} strokeWidth={3} />
      {spec.marks.includes("vertex") ? (
        <g>
          <Dot x={px(0)} y={py(-1)} color={OK} />
          <Label x={px(0) + 12} y={py(-1) + 20} anchor="start" color={OK}>
            vertex
          </Label>
        </g>
      ) : null}
      {spec.marks.includes("roots") ? (
        <g>
          <Dot x={px(-1)} y={py(0)} color={OK} />
          <Dot x={px(1)} y={py(0)} color={OK} />
          <Label x={px(0)} y={py(0.9)} color={OK}>
            roots
          </Label>
        </g>
      ) : null}
    </>
  );
}

function NumberLine({ spec }: { spec: Extract<PictureSpec, { kind: "numberline" }> }) {
  const y = 85;
  const at = (n: number) => OX + n * 30;
  const ray = spec.ray;
  return (
    <>
      <line x1={at(-4.4)} y1={y} x2={at(4.4)} y2={y} stroke={LINE} strokeWidth={2} />
      {[-4, -3, -2, -1, 0, 1, 2, 3, 4].map((n) => (
        <g key={n}>
          <line x1={at(n)} y1={y - 6} x2={at(n)} y2={y + 6} stroke={LINE} strokeWidth={2} />
          <Label x={at(n)} y={y + 28} color={MUTED}>
            {n}
          </Label>
        </g>
      ))}
      {ray ? (
        <g>
          <line
            x1={at(ray.from)}
            y1={y}
            x2={at(ray.direction === "right" ? 4.4 : -4.4)}
            y2={y}
            stroke={ACCENT}
            strokeWidth={5}
          />
          <path
            d={
              ray.direction === "right"
                ? `M${at(4.4) - 2} ${y - 9} L${at(4.4) + 8} ${y} L${at(4.4) - 2} ${y + 9}`
                : `M${at(-4.4) + 2} ${y - 9} L${at(-4.4) - 8} ${y} L${at(-4.4) + 2} ${y + 9}`
            }
            fill="none"
            stroke={ACCENT}
            strokeWidth={3}
          />
          <circle cx={at(ray.from)} cy={y} r={7} fill={ray.open ? BG : ACCENT} stroke={ACCENT} strokeWidth={3} />
          <Label x={at(ray.from)} y={y - 20} color={ACCENT}>
            {ray.open ? "not including " : "including "}
            {ray.from}
          </Label>
        </g>
      ) : null}
      {spec.dot !== undefined ? (
        <g>
          <Dot x={at(spec.dot)} y={y} color={OK} />
          <Label x={at(spec.dot)} y={y - 18} color={OK}>
            solution
          </Label>
        </g>
      ) : null}
    </>
  );
}

function Crossing() {
  return (
    <>
      <Plane />
      <line x1={px(-3)} y1={py(-2)} x2={px(2)} y2={py(3)} stroke={ACCENT} strokeWidth={3} />
      <line x1={px(0)} y1={py(3)} x2={px(4)} y2={py(-1)} stroke={WARN} strokeWidth={3} strokeDasharray="8 5" />
      <Dot x={px(1)} y={py(2)} color={OK} />
      <Label x={px(1) + 12} y={py(2) + 5} anchor="start" color={OK}>
        solution
      </Label>
    </>
  );
}

function Mapping({ spec }: { spec: Extract<PictureSpec, { kind: "mapping" }> }) {
  const rows = spec.pairs.length;
  const rowY = (i: number) => 60 + i * 36;
  const bracket = (x: number, side: 1 | -1, label: string) => (
    <g>
      <path
        d={`M${x} ${rowY(0) - 16} h${6 * side} V${rowY(rows - 1) + 16} h${-6 * side}`}
        fill="none"
        stroke={ACCENT}
        strokeWidth={2}
      />
      <Label x={x + 12 * side} y={rowY(Math.floor(rows / 2)) + 5} anchor={side === 1 ? "start" : "end"} color={ACCENT}>
        {label}
      </Label>
    </g>
  );
  return (
    <>
      <Label x={100} y={26} color={MUTED}>
        input
      </Label>
      <Label x={180} y={26} color={MUTED}>
        output
      </Label>
      {spec.pairs.map(([input, output], i) => (
        <g key={i}>
          <Label x={100} y={rowY(i) + 5}>
            {input}
          </Label>
          <Label x={180} y={rowY(i) + 5}>
            {output}
          </Label>
          <path d={`M114 ${rowY(i)} H158 m-8 -5 l8 5 l-8 5`} fill="none" stroke={LINE} strokeWidth={2} />
        </g>
      ))}
      {spec.show !== "range" ? bracket(80, -1, "domain") : null}
      {spec.show !== "domain" ? bracket(200, 1, "range") : null}
    </>
  );
}

/** What is drawn in a picture's box (280 by 170), without the box: the board draws it inside a glossary card. */
export function GlossaryPictureArt({ entry }: { entry: GlossaryEntry }) {
  const spec = entry.picture;
  return (
    <>
      {spec.kind === "expression" ? <Expression spec={spec} /> : null}
      {spec.kind === "line" ? <Line spec={spec} /> : null}
      {spec.kind === "parabola" ? <Parabola spec={spec} /> : null}
      {spec.kind === "numberline" ? <NumberLine spec={spec} /> : null}
      {spec.kind === "crossing" ? <Crossing /> : null}
      {spec.kind === "mapping" ? <Mapping spec={spec} /> : null}
    </>
  );
}

export function GlossaryPicture({ entry }: { entry: GlossaryEntry }) {
  return (
    <svg
      role="img"
      aria-label={entry.pictureText}
      viewBox={`0 0 ${W} ${H}`}
      width={W}
      height={H}
      className="max-w-full"
      data-testid="glossary-picture"
    >
      <GlossaryPictureArt entry={entry} />
    </svg>
  );
}
