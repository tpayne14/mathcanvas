import { X } from "lucide-react";
import { useEffect, useId, useState, type FormEvent } from "react";
import { pythagorean, readField, type Preset } from "../../math/geoPresets";
import { Button } from "../base";
import { FIELD_LOOK, FIELD_SIZE } from "../fields";
import { useBesideSpot, useCloseOnOutsidePress, type Spot } from "../floatingMenu";

const INPUT =
  `${FIELD_SIZE} w-20 ${FIELD_LOOK}`;

/**
 * A ready-made shape's numbers, beside it just after it's placed
 * (docs/geometry-spec.md, section 6): a field for each (a rectangle's width
 * and height), Enter to make the shape that size. A right triangle's three
 * sides work as a Pythagorean helper: type two and the third is worked out,
 * exactly ("√41") and as a decimal. Escape, × or pressing elsewhere closes it.
 */
export function DimensionChips({
  preset,
  name,
  anchor,
  onApply,
  onClose,
}: {
  preset: Preset;
  /** The shape's name: "Quadrilateral ABCD". */
  name: string;
  anchor: Spot;
  /** Makes the shape these sizes (a field left empty is undefined); returns why it can't, or null when done. */
  onApply(values: Record<string, number | undefined>): string | null;
  onClose(): void;
}) {
  const { menu, at } = useBesideSpot(anchor);
  useCloseOnOutsidePress(menu, onClose);
  const baseId = useId();
  const errorId = useId();
  const statusId = useId();
  const [typed, setTyped] = useState<Record<string, string>>(() =>
    Object.fromEntries(preset.fields.map((f) => [f.key, f.value ? String(f.value) : ""])),
  );
  const [error, setError] = useState("");
  const right = preset.id === "right";

  useEffect(() => {
    const input = menu.current?.querySelector<HTMLInputElement>("input");
    input?.focus();
    input?.select();
  }, [menu]);

  /** The typed numbers, or the first problem with them. */
  const read = (): { values: Record<string, number | undefined> } | { error: string } => {
    const values: Record<string, number | undefined> = {};
    for (const f of preset.fields) {
      const text = typed[f.key]?.trim() ?? "";
      if (!text && right) {
        values[f.key] = undefined;
        continue;
      }
      const value = readField(f, text);
      if ("error" in value) return value;
      values[f.key] = value.value;
    }
    return { values };
  };
  const now = read();
  const helper = right && "values" in now ? pythagorean(now.values) : null;

  const apply = (e: FormEvent) => {
    e.preventDefault();
    if ("error" in now) {
      setError(now.error);
      return;
    }
    setError(onApply(now.values) ?? "");
  };

  return (
    <div
      ref={menu}
      role="dialog"
      aria-label={`Sizes of ${name}`}
      data-testid="dimension-chips"
      className="fixed z-[40] flex w-max max-w-[min(26rem,calc(100vw-1rem))] flex-col gap-2 rounded-lg border-2 border-accent bg-bg p-2 text-fg shadow-lg"
      style={{ left: at.left, top: at.top }}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="font-bold">
          {preset.label.replace("…", "")}: {name}
        </p>
        <Button
          variant="quiet"
          iconOnly
          icon={<X size={18} />}
          aria-label="Close sizes"
          tooltip="Close"
          onClick={onClose}
        />
      </div>
      <form onSubmit={apply} className="flex flex-wrap items-end gap-2">
        {preset.fields.map((f, i) => (
          <div key={f.key} className="flex flex-col gap-1">
            <label htmlFor={`${baseId}-${i}`} className="text-sm font-semibold">
              {f.label}
              {f.kind === "angle" ? " (degrees)" : ""}
            </label>
            <input
              id={`${baseId}-${i}`}
              className={INPUT}
              inputMode="decimal"
              autoComplete="off"
              value={typed[f.key] ?? ""}
              placeholder={helper?.missing === f.key ? "?" : undefined}
              aria-describedby={[error ? errorId : "", right ? statusId : ""].filter(Boolean).join(" ") || undefined}
              aria-invalid={error ? true : undefined}
              onChange={(e) => {
                setTyped({ ...typed, [f.key]: e.target.value });
                setError("");
              }}
            />
          </div>
        ))}
        <Button type="submit" variant="primary">
          Make it
        </Button>
      </form>
      {right ? (
        <p id={statusId} aria-live="polite" className="text-sm font-semibold" data-testid="pythagorean">
          {helper ? helper.text : "Type two of the sides."}
        </p>
      ) : null}
      <p className="text-sm text-muted">Type the sizes and press Enter. Like 5, 2.5 or 3/2.</p>
      {error ? (
        <p id={errorId} role="alert" className="text-sm font-semibold text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
