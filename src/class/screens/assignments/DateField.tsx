import { FOCUS_RING } from "../../../ui/base/styles";

export function DateField({ label, value, onChange }: { label: string; value: string; onChange(value: string): void }) {
  return (
    <label className="flex w-full max-w-md flex-col gap-1">
      <span className="text-(length:--mc-text-sm) text-muted">{label}</span>
      <input
        type="date"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`w-full min-h-(--mc-size-target) rounded-(--mc-radius) border-(length:--mc-border-width) border-solid border-border bg-bg px-1 font-sans text-(length:--mc-text-base) text-fg ${FOCUS_RING}`}
      />
    </label>
  );
}
