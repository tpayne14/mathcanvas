import { announce } from "../../a11y/announcer";
import { useSettings } from "../../settings/settings";
import { SegmentedControl } from "../base";

type Mode = "student" | "teacher";

/**
 * Student or Teacher (Phase 1, 1.7). Student is the cleaner board: the Simple view. Teacher is the Advanced
 * view, and adds the Class button. Choosing one sets the view to match; the View choice in the Aa panel can
 * still change it afterwards. Nothing is hidden or locked in either: every tool stays one command away.
 */
export function ModeControl({ className = "" }: { className?: string }) {
  const mode = useSettings((s) => s.mode);
  const update = useSettings((s) => s.update);
  return (
    <SegmentedControl<Mode>
      label="Mode"
      className={className}
      options={[
        { value: "student", label: "Student" },
        { value: "teacher", label: "Teacher" },
      ]}
      value={mode}
      onValueChange={(value) => {
        update({ mode: value, view: value === "teacher" ? "advanced" : "simple" });
        announce(value === "teacher" ? "Teacher mode, Advanced view" : "Student mode, Simple view");
      }}
    />
  );
}
