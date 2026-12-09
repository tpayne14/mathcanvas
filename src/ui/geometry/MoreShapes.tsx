import { X } from "lucide-react";
import { useEffect } from "react";
import { PRESETS, PRESET_GROUPS } from "../../math/geoPresets";
import { Button } from "../base";
import { useBesideSpot, useCloseOnOutsidePress, type Spot } from "../floatingMenu";

/**
 * The More shapes flyout (docs/geometry-spec.md, section 6), beside its
 * sidebar button: ready-made shapes with whole-number sides, in groups. One
 * press puts the shape in the middle of the view; one ending "…" also opens
 * its numbers to type. Escape, × or pressing elsewhere closes it.
 */
export function MoreShapes({
  anchor,
  onPick,
  onClose,
}: {
  anchor: Spot;
  onPick(presetId: string, byKeyboard: boolean): void;
  onClose(): void;
}) {
  const { menu, at } = useBesideSpot(anchor);
  useCloseOnOutsidePress(menu, onClose);
  // Opens with its first shape focused.
  useEffect(() => {
    menu.current?.querySelector<HTMLElement>("[data-preset]")?.focus();
  }, [menu]);

  return (
    <div
      ref={menu}
      role="dialog"
      aria-label="More shapes"
      data-testid="more-shapes"
      className="fixed z-[40] flex max-h-[calc(100vh-1rem)] w-[min(24rem,calc(100vw-1rem))] flex-col gap-2 overflow-y-auto rounded-lg border-2 border-accent bg-bg p-2 text-fg shadow-lg"
      style={{ left: at.left, top: at.top }}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="font-bold">More shapes</p>
        <Button
          variant="quiet"
          iconOnly
          icon={<X size={18} />}
          aria-label="Close more shapes"
          tooltip="Close"
          onClick={onClose}
        />
      </div>
      <p className="text-sm text-muted">Each has whole-number sides. One with … lets you type its sizes.</p>
      {PRESET_GROUPS.map((group) => (
        <div key={group} role="group" aria-label={group} className="flex flex-col gap-1">
          <h3 aria-hidden="true" className="text-sm font-semibold text-muted">
            {group}
          </h3>
          <div className="flex flex-wrap gap-1">
            {PRESETS.filter((p) => p.group === group).map((p) => (
              <Button
                key={p.id}
                data-preset={p.id}
                title={p.hint}
                aria-label={group === "Right triangles" && !p.fields.length ? `Right triangle ${p.label}` : undefined}
                onClick={(e) => onPick(p.id, e.detail === 0)}
              >
                {p.label}
              </Button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
