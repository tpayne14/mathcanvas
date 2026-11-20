import { PanelRightClose, PanelRightOpen } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "./Button";

export interface SidebarProps {
  open: boolean;
  onToggle(): void;
  /** On a phone the open sidebar covers the whole screen instead of sitting beside the canvas. */
  cover: boolean;
  /** Covered by something modal (Interactive graphing): out of reach until it closes. */
  inert?: boolean;
  children: ReactNode;
}

/**
 * The outline and details, on the right. It folds away sideways to a narrow
 * strip so the canvas gets the whole width; the strip opens it again.
 * Closed, its contents are hidden (not removed), so nothing is lost.
 */
export function Sidebar({ open, onToggle, cover, inert, children }: SidebarProps) {
  return (
    <aside
      id="sidebar"
      inert={inert}
      aria-label="Outline and details"
      className={`flex flex-col border-l-2 border-border bg-surface ${
        !open
          ? "w-[calc(var(--mc-target)+0.5rem)] shrink-0"
          : cover
            ? "fixed inset-0 z-30 w-full"
            : "w-[min(20rem,34vw)] shrink-0"
      }`}
    >
      {open ? (
        <div className="flex shrink-0 justify-start border-b-2 border-border p-1">
          <Button
            id="sidebar-toggle"
            variant="ghost"
            icon={<PanelRightClose size={22} />}
            iconOnly
            aria-expanded="true"
            aria-controls="sidebar-content"
            title="Hide the outline and details"
            onClick={onToggle}
          >
            Hide outline and details
          </Button>
        </div>
      ) : (
        <button
          id="sidebar-toggle"
          type="button"
          aria-expanded="false"
          aria-controls="sidebar-content"
          onClick={onToggle}
          className="flex min-h-(--mc-target) flex-1 flex-col items-center gap-3 py-3 font-semibold hover:bg-surface-2"
        >
          <PanelRightOpen size={22} aria-hidden="true" className="shrink-0" />
          <span className="[writing-mode:vertical-rl]">
            <span className="sr-only">Show </span>Outline and details
          </span>
        </button>
      )}
      {/* It scrolls on its own. `relative` keeps the screen-reader-only text in it inside
          it too; otherwise that text sat far down the page and gave it scroll bars. */}
      <div
        id="sidebar-content"
        hidden={!open}
        className="relative flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto p-4"
      >
        {children}
      </div>
    </aside>
  );
}
