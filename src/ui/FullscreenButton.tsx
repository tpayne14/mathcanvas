import { Fullscreen, Minimize } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Button } from "./Button";
import { Island } from "./Island";

/** The Fullscreen API with the older WebKit names (Safari before 16.4, iPadOS). */
type FullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitFullscreenEnabled?: boolean;
  webkitExitFullscreen?(): Promise<void> | void;
};
type FullscreenElement = HTMLElement & { webkitRequestFullscreen?(): Promise<void> | void };

const doc = (): FullscreenDocument | null => (typeof document === "undefined" ? null : document);

function supported(): boolean {
  const d = doc();
  return Boolean(d && (d.fullscreenEnabled || d.webkitFullscreenEnabled));
}

function active(): boolean {
  const d = doc();
  return Boolean(d && (d.fullscreenElement ?? d.webkitFullscreenElement));
}

/** Whether the page is full screen, and a way to enter or leave it (nothing where the browser has no such API). */
export function useFullscreen(): { supported: boolean; on: boolean; toggle(): void } {
  const [on, setOn] = useState(active);
  useEffect(() => {
    const d = doc();
    if (!d) return;
    const sync = () => setOn(active());
    d.addEventListener("fullscreenchange", sync);
    d.addEventListener("webkitfullscreenchange", sync);
    sync();
    return () => {
      d.removeEventListener("fullscreenchange", sync);
      d.removeEventListener("webkitfullscreenchange", sync);
    };
  }, []);
  const toggle = useCallback(() => {
    const d = doc();
    if (!d) return;
    // A refused request (the browser, a frame without permission) leaves things as they are.
    const settle = (result: Promise<void> | void) => void Promise.resolve(result).catch(() => {});
    if (active()) {
      settle(d.exitFullscreen ? d.exitFullscreen() : d.webkitExitFullscreen?.());
      return;
    }
    const root = d.documentElement as FullscreenElement;
    settle(root.requestFullscreen ? root.requestFullscreen() : root.webkitRequestFullscreen?.());
  }, []);
  return { supported: supported(), on, toggle };
}

/** Full screen / Leave full screen, in an island of its own for a top bar. */
export function FullscreenIsland() {
  const { supported: can, on, toggle } = useFullscreen();
  if (!can) return null;
  return (
    <Island role="group" aria-label="Full screen" className="shadow-none">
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
    </Island>
  );
}
