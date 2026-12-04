import { Fullscreen, Minimize } from "lucide-react";
import { Button } from "./Button";
import { Island } from "./Island";
import { useFullscreen } from "./useFullscreen";

/** Full screen / Leave full screen: the button alone, to sit in an island with others. */
export function FullscreenButton() {
  const { supported: can, on, toggle } = useFullscreen();
  if (!can) return null;
  return (
    <Button
      variant="ghost"
      iconOnly
      icon={on ? <Minimize size={20} /> : <Fullscreen size={20} />}
      title={on ? "Leave full screen" : "Full screen"}
      aria-pressed={on}
      data-testid="fullscreen"
      onClick={toggle}
    >
      {on ? "Leave full screen" : "Full screen"}
    </Button>
  );
}

/** The button in an island of its own, for a top bar with room. */
export function FullscreenIsland() {
  const { supported: can } = useFullscreen();
  if (!can) return null;
  return (
    <Island role="group" aria-label="Full screen" className="shadow-none">
      <FullscreenButton />
    </Island>
  );
}
