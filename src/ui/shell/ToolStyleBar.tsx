import { HIGHLIGHTER_COLORS, STROKE_COLORS } from "../../doc/palette";
import type { ObjectStyle } from "../../doc/types";
import { ToggleButton, Tooltip } from "../base";
import { ISLAND } from "../base/styles";
import { TOOL_INFO, TOOL_STYLE, type AppTool } from "../tools";
import { ColorSwatches, ControlGroup, Divider, FillChoice, TextSizeChoice, WidthChoices } from "./StyleControls";
import { isShapeTool, SHAPE_TOOLS } from "./shapeTools";
import { colorPatch } from "./styleHelpers";
import type { CanvasTool } from "../../canvas";

const STROKE_PICKS = STROKE_COLORS.slice(0, 5);

/**
 * What the Text tool places: a text box or a sticky note. Shown in the Text tool's bar, and alone while the Note tool
 * is in hand, so the dock needs only the one Text button.
 */
export function WritingChoice({ tool, onTool }: { tool: AppTool; onTool(tool: AppTool): void }) {
  return (
    <ControlGroup title="Place">
      {(["text", "note"] as const).map((t) => {
        const label = t === "text" ? "Text box" : "Sticky note";
        return (
          <Tooltip key={t} label={label} shortcut={TOOL_INFO[t].key}>
            <ToggleButton
              variant="quiet"
              pressed={tool === t}
              aria-label={label}
              data-testid={`writing-${t}`}
              onPressedChange={() => onTool(t)}
              className="flex-col gap-1 px-1"
            >
              <span aria-hidden="true">{TOOL_INFO[t].icon}</span>
              <span className="hidden text-(length:--mc-text-sm) names:block">{label}</span>
            </ToggleButton>
          </Tooltip>
        );
      })}
    </ControlGroup>
  );
}

/** The Note tool's flyout: just above the dock, with the choice between a text box and a sticky note. */
export function NoteFlyout({ onTool }: { onTool(tool: AppTool): void }) {
  return (
    <div
      role="group"
      aria-label="Note tool"
      data-testid="note-flyout"
      data-floating-bar=""
      className={`${ISLAND} max-w-full overflow-x-auto`}
    >
      <WritingChoice tool="note" onTool={onTool} />
    </div>
  );
}

export interface ToolStyleBarProps {
  /** The drawing tool in hand: Pen, Highlighter, Text or a shape. */
  tool: AppTool;
  /** The style new drawings get (the Highlighter has its own). */
  style: Pick<ObjectStyle, "stroke" | "fill" | "strokeWidth">;
  onStyle(patch: Partial<ObjectStyle>): void;
  onTool(tool: AppTool): void;
  /** Show swatches as they look on a dark canvas. */
  dark: boolean;
  /** The size the next text box starts at. */
  textSize: number;
  onTextSize(size: number): void;
}

/**
 * Colors, widths, fill, and for shapes their kinds, for the drawing tool in hand (Compact UI, Step 4): a
 * floating island centered just above the dock, as in the design's Dock-Pen and Dock-Shapes. It reads and
 * writes the style new drawings get; once something is selected the contextual bar has the same controls.
 */
export function ToolStyleBar({ tool, style, onStyle, onTool, dark, textSize, onTextSize }: ToolStyleBarProps) {
  const parts = TOOL_STYLE[tool as CanvasTool];
  if (!parts) return null;
  const highlighter = tool === "highlighter";
  const shape = isShapeTool(tool);
  return (
    <div
      role="group"
      aria-label={`${shape ? "Shapes" : TOOL_INFO[tool].label} style`}
      data-testid="style-bar"
      data-floating-bar=""
      className={`${ISLAND} max-w-full overflow-x-auto`}
    >
      {shape ? (
        <>
          <ControlGroup title="Shape">
            {SHAPE_TOOLS.map((t) => (
              <Tooltip key={t} label={TOOL_INFO[t].label} shortcut={TOOL_INFO[t].key}>
                <ToggleButton
                  variant="quiet"
                  pressed={tool === t}
                  aria-label={TOOL_INFO[t].label}
                  onPressedChange={() => onTool(t)}
                  className="flex-col gap-1 px-1"
                >
                  <span aria-hidden="true">{TOOL_INFO[t].icon}</span>
                  <span className="hidden text-(length:--mc-text-sm) names:block">{TOOL_INFO[t].label}</span>
                </ToggleButton>
              </Tooltip>
            ))}
          </ControlGroup>
          <Divider />
        </>
      ) : null}
      {tool === "text" ? (
        <>
          <WritingChoice tool={tool} onTool={onTool} />
          <Divider />
        </>
      ) : null}
      {parts.stroke ? (
        <ColorSwatches
          picks={highlighter ? HIGHLIGHTER_COLORS : STROKE_PICKS}
          row={highlighter ? "highlighter" : "stroke"}
          value={style.stroke}
          // The highlighter's swatches always show their own colors; the board dims them on a dark canvas.
          dark={dark && !highlighter}
          onPick={(stroke) => onStyle(colorPatch({ stroke: style.stroke, fill: style.fill }, stroke))}
        />
      ) : null}
      {parts.width ? (
        <>
          <Divider />
          <WidthChoices value={style.strokeWidth} onPick={(strokeWidth) => onStyle({ strokeWidth })} />
        </>
      ) : null}
      {parts.fill ? (
        <>
          <Divider />
          <FillChoice fill={style.fill} stroke={style.stroke} onPick={(fill) => onStyle({ fill })} />
        </>
      ) : null}
      {tool === "text" ? (
        <>
          <Divider />
          <TextSizeChoice size={textSize} onPick={onTextSize} />
        </>
      ) : null}
    </div>
  );
}
