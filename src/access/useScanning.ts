import { useEffect } from "react";
import { announce } from "../a11y/announcer";
import { useSettings } from "../settings/settings";
import { scanKeysHeld, useScan } from "./scanState";
import { createScanner, isTypingTarget, type Box, type ScanNode } from "./scanning";

/** The ring over what is being scanned: a thick outline with a hatched fill (`.mc-scan-ring` in index.css). */
function createRing() {
  let el: HTMLElement | null = null;
  let node: ScanNode | null = null;
  const place = (box: Box | null) => {
    if (!box) {
      el?.remove();
      el = null;
      return;
    }
    if (!el) {
      el = document.createElement("div");
      el.className = "mc-scan-ring";
      el.setAttribute("aria-hidden", "true");
      document.body.append(el);
    }
    Object.assign(el.style, {
      left: `${box.left}px`,
      top: `${box.top}px`,
      width: `${box.width}px`,
      height: `${box.height}px`,
    });
  };
  const onResize = () => node && place(node.box());
  window.addEventListener("resize", onResize);
  return {
    show(box: Box | null, next: ScanNode | null) {
      node = next;
      place(box);
    },
    destroy() {
      window.removeEventListener("resize", onResize);
      place(null);
    },
  };
}

/**
 * Switch scanning, while the setting is on (Settings → Switch scanning). The two keys belong to scanning, except
 * in a text or math field, where they type: scanning waits there (no ring, no moving) until the focus is out of
 * it. They are held back from the page (no click on a focused button, no shortcut) so a switch never does two things.
 */
export function useScanning(): void {
  const mode = useSettings((s) => s.scanning);
  useEffect(() => {
    if (mode === "off") return;
    const ring = createRing();
    const scanner = createScanner({
      mode: () => (useSettings.getState().scanning === "two" ? "two" : "one"),
      intervalMs: () => useSettings.getState().scanIntervalMs,
      highlight: ring.show,
      onState: (state) => useScan.setState({ state }),
      announce: (text) => announce(text, "polite"),
    });
    useScan.setState({ controls: { back: scanner.back, exit: scanner.exit } });

    const which = (e: KeyboardEvent): "next" | "select" | null => {
      const { scanning, scanKeyNext, scanKeySelect } = useSettings.getState();
      if (e.ctrlKey || e.metaKey || e.altKey) return null;
      if (e.key === scanKeySelect) return "select";
      return scanning === "two" && e.key === scanKeyNext ? "next" : null;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (scanKeysHeld() || !which(e) || isTypingTarget(e.target)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat) return;
      if (which(e) === "next") scanner.next();
      else scanner.select();
    };
    // A key's release can click a focused button (Space does), so it is held back too.
    const onKeyUp = (e: KeyboardEvent) => {
      if (scanKeysHeld() || !which(e) || isTypingTarget(e.target)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    const onFocus = () => scanner.pause(isTypingTarget(document.activeElement));
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    document.addEventListener("focusin", onFocus);
    const onBlur = () => setTimeout(onFocus);
    document.addEventListener("focusout", onBlur);
    onFocus();
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("focusout", onBlur);
      scanner.destroy();
      ring.destroy();
      useScan.setState({ state: { active: false, label: "", depth: 0 }, controls: {} });
    };
  }, [mode]);
}
