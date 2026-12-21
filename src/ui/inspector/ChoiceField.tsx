import { ChevronDown } from "lucide-react";
import { useId } from "react";
import { Menu, SegmentedControl } from "../base";

/**
 * One choice of several, in Details (Track Q, Q6: no native select is left). Two or three short choices are a
 * SegmentedControl; more are a worded menu button (Name ▾) with one radio item for each, the chosen one checked.
 * Same props as the native-select field it replaces, so a field keeps its label, value and options.
 */
export function ChoiceField<T extends string>(props: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange(value: T): void;
  hint?: string;
  /** Always a menu, however few the choices (when the words are long). */
  menu?: boolean;
}) {
  const labelId = useId();
  const hintId = useId();
  const chosen = props.options.find((o) => o.value === props.value);
  const segmented = !props.menu && props.options.length <= 3 && props.options.every((o) => o.label.length <= 12);
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span id={labelId} className="text-(length:--mc-text-sm) text-muted">
        {props.label}
      </span>
      {segmented ? (
        <SegmentedControl
          aria-labelledby={labelId}
          aria-describedby={props.hint ? hintId : undefined}
          options={props.options.map((o) => ({ value: o.value, label: o.label }))}
          value={props.value}
          onValueChange={props.onChange}
        />
      ) : (
        <Menu
          aria-label={`${props.label}: ${chosen?.label ?? props.value}`}
          aria-describedby={props.hint ? hintId : undefined}
          className="w-full justify-between"
          items={props.options.map((o) => ({
            label: o.label,
            check: { on: o.value === props.value, kind: "radio" as const },
            onSelect: () => props.onChange(o.value),
          }))}
        >
          <span className="min-w-0 truncate">{chosen?.label ?? props.value}</span>
          <ChevronDown size={18} aria-hidden="true" className="ms-2 shrink-0" />
        </Menu>
      )}
      {props.hint ? (
        <p id={hintId} className="m-0 text-(length:--mc-text-sm) text-muted">
          {props.hint}
        </p>
      ) : null}
    </div>
  );
}
