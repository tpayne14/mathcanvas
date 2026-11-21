import { X } from "lucide-react";
import { useEffect } from "react";
import { CONSTRUCTIONS, type Construction } from "../../math/geoConstruct";
import { Button } from "../Button";
import { useBesideSpot, useCloseOnOutsidePress, type Spot } from "../floatingMenu";

/**
 * The Construct flyout, beside its sidebar button: Midpoint, Perpendicular
 * bisector, Angle bisector, Parallel line and Perpendicular line. Choosing one
 * makes it the tool: then a side, a corner or points are tapped (or reached
 * with Tab and Enter) to make it. Escape, × or pressing elsewhere closes it.
 */
export function ConstructMenu({
  anchor,
  current,
  onPick,
  onClose,
}: {
  anchor: Spot;
  /** The construction chosen now, if one is. */
  current: Construction | null;
  onPick(construction: Construction, byKeyboard: boolean): void;
  onClose(): void;
}) {
  const { menu, at } = useBesideSpot(anchor);
  useCloseOnOutsidePress(menu, onClose);
  useEffect(() => {
    menu.current?.querySelector<HTMLElement>("[data-construction]")?.focus();
  }, [menu]);

  return (
    <div
      ref={menu}
      role="dialog"
      aria-label="Construct"
      data-testid="construct-menu"
      className="fixed z-[40] flex w-[min(22rem,calc(100vw-1rem))] flex-col gap-2 rounded-lg border-2 border-accent bg-bg p-2 text-fg shadow-lg"
      style={{ left: at.left, top: at.top }}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="font-bold">Construct</p>
        <Button variant="ghost" iconOnly icon={<X size={18} />} title="Close" onClick={onClose}>
          Close construct
        </Button>
      </div>
      <div className="flex flex-col gap-1">
        {CONSTRUCTIONS.map((c) => (
          <Button
            key={c.id}
            variant="tool"
            data-construction={c.id}
            aria-pressed={current === c.id}
            className="flex-col items-start gap-0 text-left"
            onClick={(e) => onPick(c.id, e.detail === 0)}
          >
            <span className="font-semibold">{c.label}</span>
            <span className="text-sm text-muted">{c.hint}</span>
          </Button>
        ))}
      </div>
    </div>
  );
}
