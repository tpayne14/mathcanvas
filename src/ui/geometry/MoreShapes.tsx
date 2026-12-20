import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { PRESETS, type Preset, type PresetGroup } from "../../math/geoPresets";
import { CloseButton, SegmentedControl, Tooltip } from "../base";
import { FOCUS_RING } from "../base/styles";
import { useCloseOnOutsidePress, useUnderSpot, type Spot } from "../floatingMenu";

type Tab = "triangles" | "quadrilaterals" | "polygons";

const TABS: readonly { value: Tab; label: string; groups: readonly PresetGroup[] }[] = [
  { value: "triangles", label: "Triangles", groups: ["Right triangles", "Triangles"] },
  { value: "quadrilaterals", label: "Quadrilaterals", groups: ["Quadrilaterals"] },
  { value: "polygons", label: "Polygons", groups: ["Regular polygons"] },
];

/** The tab last used, kept for the session: More shapes opens where it was left. */
let lastTab: Tab = "triangles";

type Pt = readonly [number, number];

/** A preset's outline in its own units (y up); fitted to the tile when drawn. */
function outline(p: Preset): readonly Pt[] {
  const regular = /^regular-(\d+)$/.exec(p.id);
  if (regular) {
    const n = Number(regular[1]);
    return Array.from({ length: n }, (_, i) => {
      const a = Math.PI / 2 + (2 * Math.PI * i) / n;
      return [Math.cos(a), Math.sin(a)] as const;
    });
  }
  const triple = /^right-(\d+)-(\d+)-(\d+)$/.exec(p.id);
  if (triple)
    return [
      [0, 0],
      [Number(triple[1]), 0],
      [0, Number(triple[2])],
    ];
  switch (p.id) {
    case "right":
      return [
        [0, 0],
        [4, 0],
        [0, 3],
      ];
    case "equilateral":
      return [
        [0, 0],
        [4, 0],
        [2, 3.46],
      ];
    case "isosceles":
      return [
        [0, 0],
        [4, 0],
        [2, 4.5],
      ];
    case "scalene":
      return [
        [0, 0],
        [5, 0],
        [1.5, 3],
      ];
    case "square":
      return [
        [0, 0],
        [3, 0],
        [3, 3],
        [0, 3],
      ];
    case "rectangle":
      return [
        [0, 0],
        [5, 0],
        [5, 3],
        [0, 3],
      ];
    case "rhombus":
      return [
        [1.5, 0],
        [3, 2],
        [1.5, 4],
        [0, 2],
      ];
    case "parallelogram":
      return [
        [0, 0],
        [4, 0],
        [5, 2.5],
        [1, 2.5],
      ];
    case "trapezoid":
      return [
        [0, 0],
        [6, 0],
        [4.5, 2.5],
        [1, 2.5],
      ];
    case "isosceles-trapezoid":
      return [
        [0, 0],
        [6, 0],
        [4.5, 2.5],
        [1.5, 2.5],
      ];
    case "kite":
      return [
        [2, 0],
        [3.2, 2],
        [2, 5],
        [0.8, 2],
      ];
    default:
      return [
        [0, 0],
        [4, 0],
        [2, 3],
      ];
  }
}

/** A small outline of the shape, drawn with the text color. */
function ShapePicture({ preset }: { preset: Preset }) {
  const pts = outline(preset);
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const w = Math.max(...xs) - Math.min(...xs) || 1;
  const h = Math.max(...ys) - Math.min(...ys) || 1;
  const k = Math.min(36 / w, 26 / h);
  const ox = 24 - (k * (Math.max(...xs) + Math.min(...xs))) / 2;
  const oy = 16 + (k * (Math.max(...ys) + Math.min(...ys))) / 2;
  const d = pts.map(([x, y]) => `${(ox + k * x).toFixed(1)},${(oy - k * y).toFixed(1)}`).join(" ");
  return (
    <svg
      width={48}
      height={32}
      viewBox="0 0 48 32"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.5}
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polygon points={d} />
    </svg>
  );
}

const tileName = (p: Preset) => (p.id.startsWith("right-") ? `Right triangle ${p.label}` : p.label.replace("…", ""));

/** Arrow keys move between the tiles of the grid (left and right along it, up and down to the nearest above or below). */
function moveBetweenTiles(e: KeyboardEvent<HTMLElement>) {
  const keys = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"];
  if (!keys.includes(e.key)) return;
  const tiles = [...e.currentTarget.querySelectorAll<HTMLElement>("[data-preset]")];
  const from = tiles.indexOf(e.target as HTMLElement);
  if (from < 0) return;
  e.preventDefault();
  let to = from;
  if (e.key === "ArrowLeft") to = Math.max(0, from - 1);
  else if (e.key === "ArrowRight") to = Math.min(tiles.length - 1, from + 1);
  else if (e.key === "Home") to = 0;
  else if (e.key === "End") to = tiles.length - 1;
  else {
    const here = tiles[from]!.getBoundingClientRect();
    const x = (here.left + here.right) / 2;
    const down = e.key === "ArrowDown";
    let best = Infinity;
    tiles.forEach((t, i) => {
      const r = t.getBoundingClientRect();
      const rowStep = down ? r.top - here.top : here.top - r.top;
      if (rowStep < 4) return;
      const score = rowStep * 1000 + Math.abs((r.left + r.right) / 2 - x);
      if (score < best) {
        best = score;
        to = i;
      }
    });
  }
  tiles[to]?.focus();
}

/**
 * The More shapes panel (docs/geometry-spec.md, section 6), just above the dock beside its Shapes button:
 * ready-made shapes as picture tiles in three tabs. One press puts the shape in the middle of the view; a shape
 * with sizes to type opens its size boxes right after. Escape, the close button or pressing elsewhere closes it.
 */
export function MoreShapes({
  anchor,
  onPick,
  onClose,
}: {
  anchor: Spot;
  onPick(presetId: string, byKeyboard: boolean): void;
  onClose(): void;
}) {
  const { menu, at } = useUnderSpot(anchor);
  useCloseOnOutsidePress(menu, onClose);
  const [tab, setTab] = useState<Tab>(lastTab);
  const grid = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  // Opens with its first shape focused.
  useEffect(() => {
    if (!first.current) return;
    first.current = false;
    grid.current?.querySelector<HTMLElement>("[data-preset]")?.focus();
  }, []);

  const groups = TABS.find((t) => t.value === tab)!.groups;
  return (
    <div
      ref={menu}
      role="dialog"
      aria-label="More shapes"
      data-testid="more-shapes"
      className="fixed z-[40] flex max-h-[60vh] w-[min(30rem,calc(100vw-1rem))] flex-col gap-3 overflow-y-auto rounded-lg border-2 border-accent bg-bg p-3 text-fg shadow-lg"
      style={{ left: at.left, top: at.top }}
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-(length:--mc-text-lg) font-bold">More shapes</h2>
        <CloseButton aria-label="Close more shapes" onClick={onClose} />
      </div>
      <SegmentedControl
        label="Kind of shape"
        options={TABS.map((t) => ({ value: t.value, label: t.label }))}
        value={tab}
        onValueChange={(v) => {
          lastTab = v;
          setTab(v);
        }}
        className="self-start max-w-full"
        data-testid="more-shapes-tabs"
      />
      {/* Arrow keys on a tile are caught here as they bubble. */}
      {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions */}
      <div
        ref={grid}
        key={tab}
        onKeyDown={moveBetweenTiles}
        className="grid grid-cols-[repeat(auto-fill,minmax(6rem,1fr))] gap-2"
      >
        {PRESETS.filter((p) => groups.includes(p.group)).map((p) => (
          <Tooltip key={p.id} label={p.hint}>
            <button
              type="button"
              data-preset={p.id}
              aria-label={tileName(p)}
              onClick={(e) => onPick(p.id, e.detail === 0)}
              className={`flex min-h-(--mc-size-target) flex-col items-center justify-center gap-1 rounded-(--mc-radius) border border-line bg-surface px-1 py-2 text-center text-(length:--mc-text-sm) leading-tight text-fg hover:bg-surface-2 ${FOCUS_RING}`}
            >
              <ShapePicture preset={p} />
              <span>{p.id.startsWith("right-") ? p.label : p.label.replace("…", "")}</span>
            </button>
          </Tooltip>
        ))}
      </div>
    </div>
  );
}
