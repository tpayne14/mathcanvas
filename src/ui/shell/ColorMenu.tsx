import { colorName } from "../../doc/palette";
import type { MouseEventHandler } from "react";
import { Menu, type MenuItem, type MenuProps } from "../base";

/** A round color chip: the color itself, or hatching for "none or mixed". Decorative: the words are on its button. */
export const Swatch = ({ color }: { color: string | null }) => (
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

export type ColorMenuProps = Pick<MenuProps, "align" | "preferAbove" | "beside" | "avoid" | "id" | "disabled"> & {
  onMouseDown?: MouseEventHandler<HTMLButtonElement>;
  "data-testid"?: string;
  /** The colors to choose from. */
  colors: readonly string[];
  /** The current color; null for "mixed" (several things with different colors). */
  color: string | null;
  /** What the button is called before the color: "Color" gives "Color: blue". */
  label?: string;
  onPick(color: string): void;
};

/**
 * One button showing the current color as a swatch, named "Color: blue", that opens a menu of the colors, each named,
 * with a check on the current one (docs/design-system.md, section 9). The geometry shape bar's Color and a graph
 * function's swatch are this. A color that isn't on the list (from a file) is added to it, so it can show as chosen.
 */
export function ColorMenu({ colors, color, label = "Color", onPick, ...rest }: ColorMenuProps) {
  const all = color && !colors.includes(color) ? [...colors, color] : colors;
  const items: MenuItem[] = all.map((c) => ({
    label: colorName(c),
    icon: <Swatch color={c} />,
    check: { on: color === c },
    onSelect: () => onPick(c),
  }));
  return (
    <Menu
      variant="quiet"
      {...rest}
      iconOnly
      icon={<Swatch color={color} />}
      aria-label={`${label}: ${color ? colorName(color) : "mixed"}`}
      items={items}
    />
  );
}
