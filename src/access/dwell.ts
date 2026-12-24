/**
 * Dwell to click (roadmap 2.3, docs/phase2-plan.md Step M3): for eye gaze, a head pointer, or a mouse that can't
 * click. Resting the pointer on something pressable for `dwellMs` presses it. A ring fills over the wait (a
 * dashed outline alone with Reduce motion), and moving away cancels it. After a press there is a short cooldown
 * and nothing repeats until the pointer has left what it pressed. On the board, resting on an object selects it,
 * with the Select tool only: dwell never draws.
 */

/** How long a press holds off the next one, so what appears under the pointer (a menu) isn't pressed at once. */
export const DWELL_COOLDOWN_MS = 600;

/** The times to rest, for Settings. */
export const DWELL_TIMES = [
  { value: 500, label: "0.5 seconds" },
  { value: 1000, label: "1 second" },
  { value: 1500, label: "1.5 seconds" },
  { value: 2000, label: "2 seconds" },
  { value: 3000, label: "3 seconds" },
] as const;

/** What dwell presses: buttons and their kin. Text fields, which a click would only focus, are left out. */
export const PRESSABLE = [
  "button",
  "[role=button]",
  "[role=menuitem]",
  "[role=menuitemradio]",
  "[role=menuitemcheckbox]",
  "[role=radio]",
  "[role=switch]",
  "[role=tab]",
  "[role=option]",
  "summary",
  "a[href]",
  "[data-dwell]",
  // A box marked for it (the joining page's): pressing it puts the cursor there.
  "[data-text-entry]",
].join(",");

/** What dwell needs from the board, so this file stays clear of it. */
export interface DwellBoard {
  /** The topmost object under a point on screen (client pixels), if any. */
  objectAt(x: number, y: number): string | null;
  /** Where an object is on screen. */
  screenBounds(id: string): { left: number; top: number; width: number; height: number } | null;
  select(id: string): void;
}

export interface DwellOptions {
  /** How long to rest, read when a wait starts. */
  ms(): number;
  board?: DwellBoard;
}

type Box = { left: number; top: number; width: number; height: number };

const inside = (box: Box | null, x: number, y: number) =>
  Boolean(box) && x >= box!.left && x <= box!.left + box!.width && y >= box!.top && y <= box!.top + box!.height;

interface Target {
  /** What identifies it: the element, or "object:" and the id. */
  key: Element | string;
  rect(): Box | null;
  press(): void;
  connected(): boolean;
}

const unavailable = (el: Element) =>
  (el as HTMLButtonElement).disabled === true ||
  el.getAttribute("aria-disabled") === "true" ||
  Boolean(el.closest("[inert],[data-no-dwell]"));

export interface Dwell {
  stop(): void;
}

/** Starts dwell on the page; call `stop()` to end it (the ring and anything waiting go). */
export function startDwell(options: DwellOptions): Dwell {
  let current: Target | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let ring: HTMLElement | null = null;
  /** What was just pressed (or clicked): not pressed again until the pointer has been somewhere else. */
  let spent: { key: Element | string | null; box: Box | null } | null = null;
  let cooldownUntil = 0;

  const cancel = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    ring?.remove();
    ring = null;
    current = null;
  };

  const resolve = (event: PointerEvent): Target | null => {
    const el = event.target instanceof Element ? event.target : null;
    if (!el) return null;
    const pressable = el.closest(PRESSABLE);
    if (pressable instanceof HTMLElement && !unavailable(pressable)) {
      return {
        key: pressable,
        rect: () => pressable.getBoundingClientRect(),
        press: () => {
          if (pressable.matches("[data-text-entry]")) pressable.focus();
          pressable.click();
        },
        connected: () => pressable.isConnected && !unavailable(pressable),
      };
    }
    // The board: only with the Select tool, and only to select.
    const board = options.board;
    const surface = el.closest<HTMLElement>(".mc-board");
    if (board && surface && surface.dataset.tool === "select") {
      const id = board.objectAt(event.clientX, event.clientY);
      if (id) {
        const x = event.clientX;
        const y = event.clientY;
        return {
          key: `object:${id}`,
          rect: () => board.screenBounds(id),
          press: () => board.select(id),
          connected: () => board.objectAt(x, y) === id,
        };
      }
    }
    return null;
  };

  const begin = (target: Target) => {
    const now = Date.now();
    const delay = options.ms() + Math.max(0, cooldownUntil - now);
    current = target;
    const box = target.rect();
    if (box && box.width > 0 && box.height > 0) {
      ring = document.createElement("div");
      ring.className = "mc-dwell-ring";
      ring.setAttribute("aria-hidden", "true");
      ring.dataset.testid = "dwell-ring";
      ring.style.setProperty("--mc-dwell-ms", `${delay}ms`);
      Object.assign(ring.style, {
        left: `${box.left}px`,
        top: `${box.top}px`,
        width: `${box.width}px`,
        height: `${box.height}px`,
      });
      const fill = document.createElement("div");
      fill.className = "mc-dwell-fill";
      ring.append(fill);
      document.body.append(ring);
    }
    timer = setTimeout(() => {
      timer = undefined;
      const pressing = current;
      cancel();
      if (!pressing || !pressing.connected()) return;
      spent = { key: pressing.key, box: pressing.rect() };
      cooldownUntil = Date.now() + DWELL_COOLDOWN_MS;
      pressing.press();
    }, delay);
  };

  const onMove = (event: PointerEvent) => {
    // Touch already presses by touching; a pen or a mouse (an eye tracker's pointer is one) dwells.
    if (event.pointerType === "touch") return;
    const target = resolve(event);
    if (target && current && target.key === current.key) return;
    cancel();
    // Nothing repeats until the pointer has left what it pressed: that thing itself, or the place it was (what
    // takes its place, as a menu item does, isn't pressed either).
    if (spent && (target?.key === spent.key || inside(spent.box, event.clientX, event.clientY))) return;
    spent = null;
    if (target) begin(target);
  };

  // A real click on something counts as its press: dwell doesn't press it again straight after.
  const onPress = (event: Event) => {
    const el = event.target instanceof Element ? event.target.closest(PRESSABLE) : null;
    cancel();
    spent = el ? { key: el, box: el.getBoundingClientRect() } : null;
  };
  const onLeave = () => {
    cancel();
    spent = null;
  };

  document.addEventListener("pointermove", onMove, true);
  document.addEventListener("pointerdown", onPress, true);
  document.addEventListener("keydown", cancel, true);
  document.documentElement.addEventListener("pointerleave", onLeave);
  window.addEventListener("blur", onLeave);
  return {
    stop() {
      cancel();
      document.removeEventListener("pointermove", onMove, true);
      document.removeEventListener("pointerdown", onPress, true);
      document.removeEventListener("keydown", cancel, true);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("blur", onLeave);
    },
  };
}
