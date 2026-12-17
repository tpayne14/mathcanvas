import { Minus, Plus } from "lucide-react";
import type { WorkspaceActions } from "../../doc/actions";
import { canRemoveFunction } from "../../doc/system";
import { SYSTEM_FUNCTIONS_MAX, type System } from "../../doc/types";
import { Button } from "../base";
import { MathField } from "../math/MathField";

/** A system's functions in the details panel: one math field each, with Add function and Delete function beside them. */
export function SystemDetails({
  system,
  actions,
  registerFirstField,
}: {
  system: System;
  actions: WorkspaceActions;
  registerFirstField(el: HTMLElement | null): void;
}) {
  return (
    <div className="flex flex-col gap-3" data-testid="system-details">
      {system.rows.map((row, i) => (
        <div key={row.id} className="flex flex-col gap-1">
          <MathField
            label={`Function ${i + 1}`}
            value={row.latex}
            onCommit={(latex) => actions.setSystemFunction(system.id, row.id, latex)}
            hint={i === 0 ? "Type math, like y = 2x + 1. Enter or leaving the box applies it." : undefined}
            fieldRef={i === 0 ? registerFirstField : undefined}
          />
          {canRemoveFunction(system) ? (
            <div>
              <Button
                variant="quiet"
                icon={<Minus size={18} />}
                data-testid="system-details-delete"
                onClick={() => actions.removeSystemFunction(system.id, row.id)}
              >
                Delete function {i + 1}
              </Button>
            </div>
          ) : null}
        </div>
      ))}
      <div>
        <Button
          icon={<Plus size={18} />}
          disabled={system.rows.length >= SYSTEM_FUNCTIONS_MAX}
          data-testid="system-details-add"
          onClick={() => actions.addSystemFunction(system.id)}
        >
          Add function
        </Button>
      </div>
    </div>
  );
}
