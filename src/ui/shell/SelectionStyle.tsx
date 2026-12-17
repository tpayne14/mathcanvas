import { Bold, Italic, Underline } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { colorName, HIGHLIGHTER_COLORS, STROKE_COLORS, type NamedColor } from "../../doc/palette";
import type { ShownStyle, StyleParts } from "../../doc/style";
import type { ObjectStyle } from "../../doc/types";
import { ToggleButton, Tooltip } from "../base";
import { ColorButton } from "./ColorButton";
import { useCloseColorFlyout } from "./colorFlyout";
import { ColorSwatches, ControlGroup, Divider, FillChoice, WidthChoices } from "./StyleControls";
import { colorPatch } from "./styleHelpers";

export type TextStyleKey = "bold" | "italic" | "underline";

const TEXT_STYLES: { key: TextStyleKey; name: string; shortcut: string; icon: ReactNode }[] = [
  { key: "bold", name: "Bold", shortcut: "Ctrl + B", icon: <Bold size={20} aria-hidden="true" /> },
  { key: "italic", name: "Italic", shortcut: "Ctrl + I", icon: <Italic size={20} aria-hidden="true" /> },
  { key: "underline", name: "Underline", shortcut: "Ctrl + U", icon: <Underline size={20} aria-hidden="true" /> },
];

const STROKE_PICKS = STROKE_COLORS.slice(0, 5);

/** The color slots inside the flyout: choosing one (or one from More colors) applies it and closes the flyout. */
function FlyoutSwatches(props: Omit<ComponentProps<typeof ColorSwatches>, "className">) {
  const close = useCloseColorFlyout();
  return (
    <ColorSwatches
      {...props}
      className="flex-wrap"
      onPick={(color) => {
        props.onPick(color);
        close();
      }}
    />
  );
}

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
  /** The colors behind one Color button that opens a flyout (the context bar, T42), not a row of swatches. */
  colorButton?: boolean;
  /** What the color is: "text" (a note's writing) gives a "Text color" button, with a letter A for its icon, in the text options. */
  strokeKind?: "color" | "text";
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
  colorButton = false,
  strokeKind = "color",
}: SelectionStyleProps) {
  const dim = dark && strokePicks === STROKE_PICKS;
  const row = strokePicks === STROKE_PICKS ? "stroke" : strokePicks === HIGHLIGHTER_COLORS ? "highlighter" : undefined;
  const pick = (stroke: string) => onChange(colorPatch({ stroke: value.stroke, fill: value.fill }, stroke));
  // The one color button: its swatch is the current color; the flyout holds the slots (and the editor).
  const colorFlyout = (kind: "palette" | "text") => (
    <ColorButton kind={kind} swatch={value.stroke} valueName={value.stroke ? colorName(value.stroke) : "mixed"}>
      <FlyoutSwatches picks={strokePicks} row={row} value={value.stroke} dark={dim} onPick={pick} />
    </ColorButton>
  );
  const inTextOptions = colorButton && parts.stroke && strokeKind === "text";
  return (
    <div
      role="group"
      aria-label={label}
      data-testid={testId}
      className={`flex max-w-full flex-wrap items-center gap-(--mc-size-gap) ${align === "start" ? "justify-start" : "justify-center"}`}
    >
      {parts.stroke && !inTextOptions ? (
        colorButton ? (
          colorFlyout("palette")
        ) : (
          <ColorSwatches
            picks={strokePicks}
            row={row}
            value={value.stroke}
            // A highlight's swatches always show their own colors; the board dims them on a dark canvas.
            dark={dim}
            onPick={pick}
          />
        )
      ) : null}
      {parts.fill || parts.width || (textStyle && onTextStyle) || inTextOptions ? (
        <>
          {parts.stroke && !inTextOptions ? <Divider /> : null}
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
            {(textStyle && onTextStyle) || inTextOptions ? (
              <>
                {parts.fill || parts.width ? <Divider /> : null}
                <ControlGroup title="Text">
                  {inTextOptions ? colorFlyout("text") : null}
                  {textStyle && onTextStyle
                    ? TEXT_STYLES.map((t) => (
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
                      ))
                    : null}
                </ControlGroup>
              </>
            ) : null}
          </div>
        </>
      ) : null}
    </div>
  );
}
