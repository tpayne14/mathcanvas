import { Braces } from "lucide-react";
import { ToggleButton, Tooltip } from "../base";
import { ISLAND } from "../base/styles";
import { announce } from "../../a11y/announcer";
import { TOOL_INFO } from "../tools";
import { chooseFunctionKind, useFunctionKind, type FunctionKind } from "../system/functionKind";
import { ControlGroup } from "./StyleControls";

const CHOICES: readonly { kind: FunctionKind; label: string; hint: string; icon: React.ReactNode }[] = [
  { kind: "function", label: "Function", hint: "One function, like y = 2x + 1", icon: TOOL_INFO.formula.icon },
  {
    kind: "system",
    label: "System of equations",
    hint: "Several equations under a brace",
    icon: <Braces size={20} />,
  },
];

/**
 * The Function tool's flyout: a floating island just above the dock, as the Shapes flyout is, with the two things the
 * tool can place. A system holds several functions, with buttons to add and delete one. The last choice is kept.
 */
export function FunctionFlyout() {
  const kind = useFunctionKind((s) => s.kind);
  return (
    <div
      role="group"
      aria-label="Function tool"
      data-testid="function-flyout"
      data-floating-bar=""
      className={`${ISLAND} max-w-full overflow-x-auto`}
    >
      <ControlGroup title="Place">
        {CHOICES.map((c) => (
          <Tooltip key={c.kind} label={c.hint}>
            <ToggleButton
              variant="quiet"
              pressed={kind === c.kind}
              aria-label={c.label}
              data-testid={`function-kind-${c.kind}`}
              onPressedChange={() => {
                chooseFunctionKind(c.kind);
                announce(`${c.label}. Click the board to place one.`);
              }}
              className="flex-col gap-1 px-1"
            >
              <span aria-hidden="true">{c.icon}</span>
              <span className="hidden text-(length:--mc-text-sm) names:block">{c.label}</span>
            </ToggleButton>
          </Tooltip>
        ))}
      </ControlGroup>
    </div>
  );
}
