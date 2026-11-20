import { useEffect, useRef } from "react";
import { QUIET_LEVEL } from "../voice/microphone";

/** How much of the last frame's level is kept, so the bar falls smoothly instead of flickering. */
const FALL = 0.85;

/**
 * How loud the microphone hears the student, as a bar: muted while it's too
 * quiet to make out (left of the notch), in the accent color once it's loud
 * enough. Screen reader users get the same news in words, so it's hidden.
 * `compact`: a slimmer bar, for the voice pill over the board.
 */
export function MicMeter({
  level,
  compact = false,
  className = "",
}: {
  level(): number;
  compact?: boolean;
  className?: string;
}) {
  const bar = useRef<HTMLSpanElement>(null);
  const read = useRef(level);
  useEffect(() => {
    read.current = level;
  });
  useEffect(() => {
    let shown = 0;
    let frame = 0;
    const draw = () => {
      shown = Math.max(read.current(), shown * FALL);
      const el = bar.current;
      if (el) {
        el.style.transform = `scaleX(${shown})`;
        el.dataset.loud = String(shown >= QUIET_LEVEL);
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <span
      aria-hidden="true"
      data-testid="mic-meter"
      className={`relative inline-block shrink-0 overflow-hidden rounded-full border-border bg-bg ${
        compact ? "h-2 w-14 border" : "h-3 w-24 border-2"
      } ${className}`}
    >
      <span
        ref={bar}
        data-loud="false"
        className="absolute inset-0 origin-left bg-muted data-[loud=true]:bg-accent"
        style={{ transform: "scaleX(0)" }}
      />
      {/* The notch: speech needs to reach past it. */}
      <span className="absolute inset-y-0 w-0.5 bg-fg" style={{ left: `${QUIET_LEVEL * 100}%` }} />
    </span>
  );
}
