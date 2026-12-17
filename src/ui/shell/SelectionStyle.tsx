import { Bold, Italic, Underline } from "lucide-react";
import type { ReactNode } from "react";
import { HIGHLIGHTER_COLORS, STROKE_COLORS, type NamedColor } from "../../doc/palette";
import type { ShownStyle, StyleParts } from "../../doc/style";
import type { ObjectStyle } from "../../doc/types";
import { ToggleButton, Tooltip } from "../base";
import { ColorSwatches, ControlGroup, Divider, FillChoice, WidthChoices } from "./StyleControls";
import { colorPatch } from "./styleHelpers";

export type TextStyleKey = "bold" | "italic" | "underline";

const TEXT_STYLES: { key: TextStyleKey; name: string; shortcut: string; icon: ReactNode }[] = [
  { key: "bold", name: "Bold", shortcut: "Ctrl + B", icon: <Bold size={20} aria-hidden="true" /> },
  { key: "italic", name: "Italic", shortcut: "Ctrl + I", icon: <Italic size={20} aria-hidden="true" /> },
  { key: "underline", name: "Underline", shortcut: "Ctrl + U", icon: <Underline size={20} aria-hidden="true" /> },
];

const STROKE_PICKS = STROKE_COLORS.slice(0, 5);

export interface SelectionStyleProps {
  /** e.g. "Style of Rectangle 1". */
  label: string;
  parts: StyleParts;
  value: ShownStyle;
  /** Show swatches as they look on a dark canvas. */
  dark: boolean;
  onChange(style: Partial<ObjectStyle>): void;
  /** The colors offered first, in place of the pen's. */
  strokePicks?: readonly NamedColor[];
  /** Bold, italics and underline for the text selected: each on, off, or mixed (null). Missing: not shown. */
  textStyle?: Record<TextStyleKey, boolean | null>;
  onTextStyle?(key: TextStyleKey, on: boolean): void;
  /** The test id: "style-bar" in the contextual bar, another where the same controls show elsewhere (Details). */
  testId?: string;
  /** Where the controls sit: centered in the bar, or from the start of a drawer's section. */
  align?: "center" | "start";
}

/**
 * The colors, widths, fill and text styles of what is selected, in the contextual bar. The same pieces as the
 * tool style bar above the dock (Compact UI, Steps 4 and 5): the chosen swatch has a ring and a check mark.
 */
export function SelectionStyle({
  label,
  parts,
  value,
  dark,
  onChange,
  strokePicks = STROKE_PICKS,
  textStyle,
  onTextStyle,
  testId = "style-bar",
  align = "center",
}: SelectionStyleProps) {
  return (
    <div
      role="group"
      aria-label={label}
      data-testid={testId}
      className={`flex max-w-full flex-wrap items-center gap-(--mc-size-gap) ${align === "start" ? "justify-start" : "justify-center"}`}
    >
      {parts.stroke ? (
        <ColorSwatches
          picks={strokePicks}
          row={strokePicks === STROKE_PICKS ? "stroke" : strokePicks === HIGHLIGHTER_COLORS ? "highlighter" : undefined}
          value={value.stroke}
          // A highlight's swatches always show their own colors; the board dims them on a dark canvas.
          dark={dark && strokePicks === STROKE_PICKS}
          onPick={(stroke) => onChange(colorPatch({ stroke: value.stroke, fill: value.fill }, stroke))}
        />
      ) : null}
      {parts.fill || parts.width || (textStyle && onTextStyle) ? (
        <>
          {parts.stroke ? <Divider /> : null}
          {/* The toggles (fill, line width, bold, italic, underline) stay together on one line: when the bar is
              narrow this whole group wraps, never one toggle away from the others (the owner, 17 December 2026). */}
          <div
            role="group"
            aria-label="Toggles"
            data-testid="style-toggles"
            className="flex flex-nowrap items-center gap-(--mc-size-gap)"
          >
            {parts.fill ? (
              <FillChoice fill={value.fill} stroke={value.stroke} onPick={(fill) => onChange({ fill })} />
            ) : null}
            {parts.width ? (
              <>
                {parts.fill ? <Divider /> : null}
                <WidthChoices value={value.strokeWidth} onPick={(strokeWidth) => onChange({ strokeWidth })} />
              </>
            ) : null}
            {textStyle && onTextStyle ? (
              <>
                {parts.fill || parts.width ? <Divider /> : null}
                <ControlGroup title="Text">
                  {TEXT_STYLES.map((t) => (
                    <Tooltip key={t.key} label={t.name} shortcut={t.shortcut}>
                      <ToggleButton
                        variant="quiet"
                        iconOnly
                        icon={t.icon}
                        aria-label={t.name}
                        aria-keyshortcuts={`Control+${t.shortcut.slice(-1)}`}
                        pressed={textStyle[t.key] === true}
                        mixed={textStyle[t.key] === null}
                        onPressedChange={() => onTextStyle(t.key, textStyle[t.key] !== true)}
                      />
                    </Tooltip>
                  ))}
                </ControlGroup>
              </>
            ) : null}
          </div>
        </>
      ) : null}
    </div>
  );
}
