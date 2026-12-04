import { Plus } from "lucide-react";
import { useSettings } from "../../settings/settings";
import { Button, ToolButton } from "../base";
import { TOOL_INFO, type AppTool } from "../tools";
import { workspaceOf, workspaceTools } from "./workspaces";

/**
 * The prototype's order: the five tools used most first (Select, Pen, Highlighter, Text, Formula), then the rest.
 * Every tool of `TOOL_INFO` is here once, with its own name and shortcut.
 */
const FIXED: readonly AppTool[] = ["select", "freehand", "highlighter", "text", "formula"];
/** Move and Eraser, the other everyday tools, come right after the line. */
const EVERYDAY_REST: readonly AppTool[] = ["hand", "eraser"];

export interface ToolDockProps {
  tool: AppTool;
  onTool(tool: AppTool): void;
  onAdd(): void;
  canvasReady: boolean;
  /** A column down the left (default), or a row along the bottom of a portrait phone. */
  layout: "column" | "row";
  /** Words hidden (a phone held sideways): each stays the tool's name and shows on hover and focus. */
  iconOnly: boolean;
  inert?: boolean;
}

/**
 * The tool dock (docs/design-system.md, section 9): every tool with its icon above its name, always, which
 * replaces the old "show tool names" setting. It scrolls along its own length when the screen is short or
 * narrow. Select and the other everyday tools come first, then a line, then the rest and Add object.
 */
export function ToolDock({ tool, onTool, onAdd, canvasReady, layout, iconOnly, inert }: ToolDockProps) {
  const letters = useSettings((s) => s.letterShortcuts);
  const workspace = workspaceOf(useSettings((s) => s.workspace));
  const row = layout === "row";
  const button = (t: AppTool) => {
    const info = TOOL_INFO[t];
    return (
      <ToolButton
        key={t}
        label={info.label}
        icon={info.icon}
        pressed={tool === t}
        onSelect={() => onTool(t)}
        iconOnly={iconOnly}
        disabled={!canvasReady}
        aria-keyshortcuts={letters ? info.key : undefined}
        title={letters ? `${info.hint} (${info.key})` : info.hint}
        className={row ? "w-20 shrink-0" : "w-full"}
      />
    );
  };
  const divider = (
    <span
      aria-hidden="true"
      className={row ? "mx-1 h-8 w-px shrink-0 self-center bg-border" : "my-1 h-px w-full shrink-0 bg-border"}
    />
  );
  return (
    <nav
      aria-label="Tools"
      data-floating-bar=""
      inert={inert}
      className={`relative z-5 flex shrink-0 bg-bg ${
        row
          ? "overflow-x-auto border-t-2 border-border p-1"
          : `overflow-y-auto border-e-2 border-border p-1 ${iconOnly ? "w-16" : "w-24"}`
      }`}
    >
      <div
        role="group"
        aria-label="Tools"
        className={`flex gap-(--mc-size-gap) ${row ? "flex-row items-stretch" : "w-full flex-col items-stretch"}`}
      >
        {FIXED.map(button)}
        {divider}
        {EVERYDAY_REST.map(button)}
        {divider}
        {workspace.id === "all" ? null : (
          // The course's name, then only its tools. The other tools stay reachable from the command box and by key.
          <span className="px-1 text-center text-sm leading-tight font-semibold text-muted">{workspace.label}</span>
        )}
        {workspaceTools(workspace.id).map(button)}
        {divider}
        {iconOnly ? (
          <Button
            variant="primary"
            iconOnly
            icon={<Plus size={20} />}
            aria-label="Add object"
            onClick={onAdd}
            aria-haspopup="dialog"
            className="w-full"
          />
        ) : (
          <Button
            variant="primary"
            icon={<Plus size={20} />}
            onClick={onAdd}
            aria-haspopup="dialog"
            className={row ? "shrink-0 px-2" : "w-full flex-col gap-1 px-1"}
          >
            Add object
          </Button>
        )}
      </div>
    </nav>
  );
}
