import { useEffect, useState } from "react";

/**
 * How far (px) the open List and Details drawers cover the board's right edge. A mode keeps its own parts clear
 * of them by leaving this much room at its right. Followed every frame, because the drawers slide.
 */
export function useDrawerInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    let frame = 0;
    const measure = () => {
      const region = document.getElementById("canvas-region")?.getBoundingClientRect();
      const lefts = Array.from(document.querySelectorAll("#list-drawer, #details-drawer"), (d) => {
        const r = d.getBoundingClientRect();
        return r.width > 0 ? r.left : Number.POSITIVE_INFINITY;
      });
      const left = Math.min(...lefts);
      const next = region && Number.isFinite(left) ? Math.max(0, Math.round(region.right - left)) : 0;
      setInset((prev) => (prev === next ? prev : next));
      frame = requestAnimationFrame(measure);
    };
    measure();
    return () => cancelAnimationFrame(frame);
  }, []);
  return inset;
}
