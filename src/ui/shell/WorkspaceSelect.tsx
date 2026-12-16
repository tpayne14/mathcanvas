import { Tooltip } from "../base";
import { useId } from "react";
import { announce } from "../../a11y/announcer";
import { useSettings } from "../../settings/settings";
import { WORKSPACES, workspaceOf } from "./workspaces";

/** Chooses the course workspace: the dock shows that course's tools after the everyday ones. */
export function WorkspaceSelect({ className = "" }: { className?: string }) {
  const id = useId();
  const workspace = useSettings((s) => s.workspace);
  const update = useSettings((s) => s.update);
  return (
    <span className={`flex items-center gap-2 ${className}`}>
      <label htmlFor={id} className="sr-only">
        Workspace
      </label>
      <Tooltip label={"Workspace: the tools for a course"}>
        <select
          id={id}
          value={workspaceOf(workspace).id}
          onChange={(e) => {
            update({ workspace: e.target.value });
            announce(`${workspaceOf(e.target.value).label} workspace`);
          }}
          className="max-w-full min-w-0 min-h-(--mc-size-target) rounded-(--mc-radius) border-(length:--mc-border-width) border-border bg-bg px-2 text-(length:--mc-text-base) text-fg focus-visible:outline-(length:--mc-focus-width) focus-visible:outline-offset-(--mc-focus-offset) focus-visible:outline-focus"
        >
          {WORKSPACES.map((w) => (
            <option key={w.id} value={w.id}>
              {w.label}
            </option>
          ))}
        </select>
      </Tooltip>
    </span>
  );
}
