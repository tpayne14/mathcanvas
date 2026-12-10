import { useEffect, useRef } from "react";
import { announce } from "../a11y/announcer";
import { useSettings } from "../settings/settings";
import { scanKeysHeld, useScan } from "./scanState";
import { createScanner, isTypingTarget, type Box, type ScanBoard, type ScanNode } from "./scanning";
import { showKeyboard } from "./typing";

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

/** The box being typed in, as a whole: its math field or text editor, not the little element inside it. */
function fieldBox(el: Element | null): Box | null {
  const box = el?.closest("math-field,.mc-text-editor,textarea,input") ?? el;
  const r = box?.getBoundingClientRect();
  return r && r.width > 0 ? { left: r.left, top: r.top, width: r.width, height: r.height } : null;
}

/**
 * Switch scanning, while the setting is on (Settings → Switch scanning). The two keys belong to scanning, except
 * in a text or math field, where they type. There the ring goes to a small panel beside the box (Done typing,
 * Keyboard, Exit scanning), and the switch reaches it with Alt held: Alt + the key that chooses chooses, Alt + the
 * key that moves on (two switches) moves on; one switch's ring moves by itself. Escape is Done typing and Alt + K
 * is Keyboard, typed. Keys are held back from the page (no click on a focused button, no shortcut) so a switch
 * never does two things.
 */
export function useScanning(board: ScanBoard): void {
  const mode = useSettings((s) => s.scanning);
  const boardRef = useRef(board);
  useEffect(() => {
    boardRef.current = board;
  }, [board]);
  useEffect(() => {
    if (mode === "off") return;
    const ring = createRing();
    const scanner = createScanner({
      mode: () => (useSettings.getState().scanning === "two" ? "two" : "one"),
      intervalMs: () => useSettings.getState().scanIntervalMs,
      board: {
        objects: () => boardRef.current.objects(),
        box: (id) => boardRef.current.box(id),
        select: (id) => boardRef.current.select(id),
      },
      highlight: ring.show,
      onState: (state) => useScan.setState({ state }),
      announce: (text) => announce(text, "polite"),
    });
    useScan.setState({ controls: { back: scanner.back, exit: scanner.exit } });

    const is = (e: KeyboardEvent, key: string) => e.key === key || (key === " " && e.code === "Space");
    /** A key that is not typed in a box: the select key, or (two switches) the key that moves on. */
    const which = (e: KeyboardEvent): "next" | "select" | null => {
      const { scanning, scanKeyNext, scanKeySelect } = useSettings.getState();
      if (e.ctrlKey || e.metaKey || e.altKey) return null;
      if (e.key === scanKeySelect) return "select";
      return scanning === "two" && e.key === scanKeyNext ? "next" : null;
    };
    /** In a box, with scanning running: Alt + a switch key, or Alt + K. */
    const inField = (e: KeyboardEvent): "next" | "select" | "keyboard" | null => {
      if (!scanner.state().active || !e.altKey || e.ctrlKey || e.metaKey) return null;
      if (e.code === "KeyK") return "keyboard";
      const { scanning, scanKeyNext, scanKeySelect } = useSettings.getState();
      if (is(e, scanKeySelect)) return "select";
      return scanning === "two" && is(e, scanKeyNext) ? "next" : null;
    };
    const claim = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (scanKeysHeld()) return;
      if (isTypingTarget(e.target)) {
        const chord = inField(e);
        if (!chord) return;
        claim(e);
        if (e.repeat) return;
        if (chord === "keyboard") showKeyboard();
        else if (chord === "next") scanner.next();
        else scanner.select();
        return;
      }
      const key = which(e);
      if (!key) return;
      claim(e);
      if (e.repeat) return;
      if (key === "next") scanner.next();
      else scanner.select();
    };
    // A key's release can click a focused button (Space does), so it is held back too.
    const onKeyUp = (e: KeyboardEvent) => {
      if (scanKeysHeld()) return;
      if (isTypingTarget(e.target) ? inField(e) : which(e)) claim(e);
    };
    const onFocus = () => {
      const field = isTypingTarget(document.activeElement) ? document.activeElement : null;
      scanner.typing(field !== null);
      useScan.setState({ field: field && scanner.state().typing ? fieldBox(field) : null });
      // The panel is drawn (or a popup the box had open is gone) after this: read the level again once it is.
      setTimeout(() => scanner.refresh(), 60);
    };
    const onBlur = () => setTimeout(onFocus);
    const onMove = () => {
      if (useScan.getState().field) useScan.setState({ field: fieldBox(document.activeElement) });
    };
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    window.addEventListener("resize", onMove);
    document.addEventListener("focusin", onFocus);
    document.addEventListener("focusout", onBlur);
    onFocus();
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
      window.removeEventListener("resize", onMove);
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("focusout", onBlur);
      scanner.destroy();
      ring.destroy();
      useScan.setState({ state: { active: false, label: "", depth: 0, typing: false }, field: null, controls: {} });
    };
  }, [mode]);
}
