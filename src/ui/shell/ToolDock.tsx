import { Plus } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useSettings } from "../../settings/settings";
import { AddMenu } from "../AddMenu";
import type { AddItem } from "../addObject";
import { ToolButton } from "../base";
import { ISLAND } from "../base/styles";
import { TOOL_INFO, type AppTool } from "../tools";
import { isShapeTool, type ShapeTool } from "./shapeTools";
import { workspaceOf, workspaceTools } from "./workspaces";

/** Select and Move, then the drawing tools, then Text and Formula: the tools every workspace has. */
const POINTERS: readonly AppTool[] = ["select", "hand"];
const DRAWING: readonly AppTool[] = ["freehand", "highlighter", "eraser"];
// Note is reached from Text: its bar offers Text box or Sticky note (the dock has no room for another button).
const WRITING: readonly AppTool[] = ["text", "formula"];

export interface ToolDockProps {
  tool: AppTool;
  onTool(tool: AppTool): void;
  /** Something chosen from the Add menu (the + button). */
  onAdd(item: AddItem): void;
  /** Rows of whoever opened the board, in the Add menu. */
  addItems?: readonly AddItem[] | undefined;
  /** Ids of Add menu rows not offered. */
  hideAdd?: readonly string[] | undefined;
  canvasReady: boolean;
  inert?: boolean;
}

/**
 * The tool dock (docs/design-system.md, section 9; Compact UI, Step 3): one island at the bottom center
 * on every device, as in the design's Dock. Icons with a tooltip, or with Accessible sizes the name under
 * each. The tool in use is filled, lifted and `aria-pressed`. Similar tools share a flyout, and Shapes stands with the drawing tools (Pen, Highlighter, Eraser): Shapes stands
 * for Rectangle, Diamond, Oval, Line and Arrow (its kinds open in the tool style bar above, and R, D, O,
 * L and A still choose each). The dock is centered when it fits; when it doesn't it wraps into rows, and on a phone it scrolls sideways instead.
 */
export function ToolDock({ tool, onTool, onAdd, addItems, hideAdd, canvasReady, inert }: ToolDockProps) {
  const letters = useSettings((s) => s.letterShortcuts);
  const workspace = workspaceOf(useSettings((s) => s.workspace));
  const nav = useRef<HTMLElement>(null);
  // The + button's Add menu: a searchable menu above it.
  const addButton = useRef<HTMLButtonElement>(null);
  const [addOpen, setAddOpen] = useState(false);
  const addMenuId = useId();
  const others = workspaceTools(workspace.id);
  const inline = others.filter((t) => !isShapeTool(t));
  const hasShapes = others.some(isShapeTool);

  // The shape the Shapes button stands for: the last one used (Rectangle to start).
  const [lastShape, setLastShape] = useState<ShapeTool>("rectangle");
  if (isShapeTool(tool) && tool !== lastShape) setLastShape(tool);

  // The chosen tool is kept in view when the dock scrolls (a phone, or a short list of room).
  useEffect(() => {
    const chosen = nav.current?.querySelector<HTMLElement>("[aria-pressed=true]");
    chosen?.scrollIntoView?.({ inline: "nearest", block: "nearest" });
  }, [tool]);

  const button = (t: AppTool) => {
    const info = TOOL_INFO[t];
    return (
      <ToolButton
        key={t}
        look="dock"
        nameBySize
        label={info.label}
        icon={info.icon}
        pressed={tool === t}
        onSelect={() => onTool(t)}
        disabled={!canvasReady}
        shortcut={letters ? info.key : undefined}
        aria-keyshortcuts={letters ? info.key : undefined}
        className="shrink-0"
      />
    );
  };
  const divider = (
    <span aria-hidden="true" data-scan-break="" className="mx-1 my-1.5 w-px shrink-0 self-stretch bg-line" />
  );
  const shape = TOOL_INFO[lastShape];
  return (
    <nav
      ref={nav}
      aria-label="Tools"
      data-floating-bar=""
      inert={inert}
      className={`${ISLAND} relative z-(--mc-z-dock) max-w-full max-[47.99rem]:overflow-x-auto`}
    >
      {/* On a phone the tools are one row that scrolls sideways; on anything wider they wrap into rows, so the dock never
          scrolls sideways at large text or button sizes (the owner, 17 December 2026, T48). */}
      <div
        role="group"
        aria-label="Tools"
        className="flex w-max items-center gap-(--mc-size-gap) min-[48rem]:w-auto min-[48rem]:flex-wrap min-[48rem]:justify-center"
      >
        {POINTERS.map(button)}
        {divider}
        {DRAWING.map(button)}
        {hasShapes ? (
          <ToolButton
            look="dock"
            nameBySize
            label="Shapes"
            icon={shape.icon}
            pressed={isShapeTool(tool)}
            onSelect={() => onTool(isShapeTool(tool) ? tool : lastShape)}
            disabled={!canvasReady}
            className="shrink-0"
          />
        ) : null}
        {divider}
        {WRITING.map(button)}
        {inline.length ? divider : null}
        {workspace.id === "all" ? null : (
          // The course's name, then only its tools. The other tools stay reachable from the command box and by key.
          <span className="shrink-0 px-2 text-(length:--mc-text-sm) leading-tight font-semibold text-muted">
            {workspace.label}
          </span>
        )}
        {inline.map(button)}
        {divider}
        <ToolButton
          look="dock"
          nameBySize
          label="Add object"
          icon={<Plus size={20} />}
          pressed={null}
          onSelect={() => setAddOpen((was) => !was)}
          ref={addButton}
          disabled={!canvasReady}
          aria-haspopup="listbox"
          aria-expanded={addOpen}
          aria-controls={addOpen ? addMenuId : undefined}
          className="shrink-0"
        />
        <AddMenu
          open={addOpen}
          anchor={addButton}
          id={addMenuId}
          onClose={(returnFocus) => {
            setAddOpen(false);
            if (returnFocus) addButton.current?.focus();
          }}
          onChoose={onAdd}
          extra={addItems}
          hide={hideAdd}
        />
      </div>
    </nav>
  );
}
