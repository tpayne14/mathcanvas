import { PRESSABLE } from "./dwell";

/**
 * Switch scanning, the engine (roadmap 2.2, docs/phase2-plan.md Step M4): for a student who works the device with
 * one or two switches. The page is read into a tree of regions (the top corners, the dock, the bottom corners, or
 * whatever menu or dialog is open), then groups, then items, and a ring moves over one level at a time. One
 * switch: the ring moves by itself every `intervalMs` and the switch chooses. Two switches: one moves on, the
 * other chooses. Every level ends with Back (not at the top) and Exit scanning. Choosing an item presses it and
 * goes back to the top level.
 *
 * The tree is read from the page when a level is entered, so a menu that has just opened is what is scanned.
 */

export type ScanMode = "one" | "two";
export type Box = { left: number; top: number; width: number; height: number };

export interface ScanNode {
  label: string;
  kind: "region" | "group" | "item" | "back" | "exit";
  /** Where to draw the ring, in client pixels; null if it can't be seen. */
  box(): Box | null;
  /** A region or group: what is inside. */
  children?(): ScanNode[];
  /** An item: what choosing it does. */
  press?(): void;
}

/** Elements that split what is inside them into groups (a toolbar, a labelled group, a navigation). */
const GROUPING = "nav,header,footer,fieldset,[role=group],[role=radiogroup],[role=toolbar],[role=menu],[role=list]";

/** The shell's regions, in the order they are scanned. */
const SHELL_REGIONS: readonly { label: string; find(root: ParentNode): Element[] }[] = [
  { label: "Top corners", find: (root) => [...root.querySelectorAll("[data-canvas-bar=top]")] },
  { label: "Dock", find: (root) => [...root.querySelectorAll("[data-canvas-bar=bottom] nav[aria-label=Tools]")] },
  {
    label: "Bottom corners",
    find: (root) =>
      [...root.querySelectorAll("[data-canvas-bar=bottom] [role=group][aria-label]")].filter(
        (el) => !el.closest("nav"),
      ),
  },
];

export const unavailable = (el: Element) =>
  (el as HTMLButtonElement).disabled === true || el.getAttribute("aria-disabled") === "true";

/** Whether something is on the page to be pressed: connected, and not hidden, inert or display none. */
export function visible(el: Element): boolean {
  if (!el.isConnected || el.closest("[hidden],[inert],[aria-hidden=true],[data-scan-skip]")) return false;
  for (let node: Element | null = el; node; node = node.parentElement) {
    const style = getComputedStyle(node);
    if (style.display === "none" || style.visibility === "hidden") return false;
  }
  return true;
}

const nameOf = (el: Element) =>
  (el.getAttribute("aria-label") || el.textContent || el.getAttribute("title") || "").replace(/\s+/g, " ").trim();

function boxOf(el: Element): Box | null {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 ? { left: r.left, top: r.top, width: r.width, height: r.height } : null;
}

function unionBox(boxes: (Box | null)[]): Box | null {
  const real = boxes.filter((b): b is Box => b !== null);
  if (!real.length) return null;
  const left = Math.min(...real.map((b) => b.left));
  const top = Math.min(...real.map((b) => b.top));
  const right = Math.max(...real.map((b) => b.left + b.width));
  const bottom = Math.max(...real.map((b) => b.top + b.height));
  return { left, top, width: right - left, height: bottom - top };
}

/** What can be pressed inside these containers, in page order, not counting what sits inside another pressable. */
function pressablesIn(containers: readonly Element[]): HTMLElement[] {
  const found = new Set<HTMLElement>();
  for (const container of containers) {
    const own = container.matches(PRESSABLE) ? [container] : [];
    for (const el of [...own, ...container.querySelectorAll(PRESSABLE)]) {
      if (!(el instanceof HTMLElement) || unavailable(el) || !visible(el)) continue;
      if (el.parentElement?.closest(PRESSABLE) && container.contains(el.parentElement.closest(PRESSABLE))) continue;
      found.add(el);
    }
  }
  return [...found];
}

/** Whether a break marker (`data-scan-break`, a divider) lies between two elements in page order. */
function breakBetween(root: ParentNode, a: Element, b: Element): boolean {
  for (const marker of root.querySelectorAll("[data-scan-break]")) {
    if (
      a.compareDocumentPosition(marker) & Node.DOCUMENT_POSITION_FOLLOWING &&
      b.compareDocumentPosition(marker) & Node.DOCUMENT_POSITION_PRECEDING
    )
      return true;
  }
  return false;
}

interface Group {
  label: string;
  items: HTMLElement[];
}

/** The items cut into groups: by the group, toolbar or navigation each is in, and by dividers between them. */
function groupsOf(containers: readonly Element[], items: HTMLElement[], root: ParentNode): Group[] {
  const groups: Group[] = [];
  let lastHolder: Element | null | undefined;
  let last: HTMLElement | undefined;
  for (const item of items) {
    const holder = item.parentElement?.closest(GROUPING) ?? null;
    const same =
      last !== undefined &&
      holder === lastHolder &&
      !breakBetween(root, last, item) &&
      containers.some((c) => c.contains(item) && c.contains(last!));
    if (same) groups.at(-1)!.items.push(item);
    else
      groups.push({
        label: (holder && containers.some((c) => c.contains(holder)) ? holder.getAttribute("aria-label") : null) ?? "",
        items: [item],
      });
    lastHolder = holder;
    last = item;
  }
  return groups;
}

const itemNode = (el: HTMLElement): ScanNode => ({
  label: nameOf(el) || "Button",
  kind: "item",
  box: () => (el.isConnected ? boxOf(el) : null),
  press: () => {
    if (el.isConnected && !unavailable(el)) el.click();
  },
});

function regionNode(label: string, containers: Element[], extra: HTMLElement[], root: ParentNode): ScanNode {
  return {
    label,
    kind: "region",
    box: () => unionBox(containers.map(boxOf)),
    children() {
      const groups = groupsOf(containers, pressablesIn(containers), root);
      // What opened a menu is last in its last group, to close it by.
      const closers = extra.filter((e) => visible(e) && !unavailable(e));
      if (closers.length) {
        if (groups.length) groups.at(-1)!.items.push(...closers);
        else groups.push({ label: "", items: closers });
      }
      const items = groups.flatMap((g) => g.items);
      // One group needs no level of its own.
      if (groups.length <= 1) return items.map(itemNode);
      return groups.map((g, i): ScanNode => ({
        label: `${g.label || label}, part ${i + 1}`,
        kind: "group",
        box: () => unionBox(g.items.map(boxOf)),
        children: () => g.items.filter((el) => el.isConnected).map(itemNode),
      }));
    },
  };
}

/** The menu, dialog or panel that is open, if any: it is all that is scanned until it closes. */
function openPopup(root: ParentNode): { label: string; container: Element; trigger?: HTMLElement } | null {
  const dialogs = [...root.querySelectorAll("[role=dialog],dialog[open]")].filter(visible);
  const dialog = dialogs.at(-1);
  if (dialog)
    return {
      label: dialog.getAttribute("aria-label") || nameOf(dialog.querySelector("h1,h2") ?? dialog) || "Dialog",
      container: dialog,
    };
  const menu = [...root.querySelectorAll("[role=menu]")].filter(visible).at(-1);
  if (menu) {
    const trigger = menu.id ? root.querySelector<HTMLElement>(`[aria-controls="${CSS.escape(menu.id)}"]`) : null;
    return { label: "Menu", container: menu, trigger: trigger ?? undefined };
  }
  for (const trigger of root.querySelectorAll<HTMLElement>("[aria-expanded=true][aria-controls]")) {
    const panel = root.querySelector(`[id="${CSS.escape(trigger.getAttribute("aria-controls")!)}"]`);
    if (
      panel &&
      panel.matches("[role=group],[role=menu],[role=listbox],[role=dialog]") &&
      visible(panel) &&
      !panel.contains(trigger)
    )
      return { label: panel.getAttribute("aria-label") || nameOf(trigger) || "Panel", container: panel, trigger };
  }
  return null;
}

/** The top level: the open popup alone, else the shell's regions that have something to press. */
export function buildScanTree(root: ParentNode = document): ScanNode[] {
  const popup = openPopup(root);
  if (popup) return [regionNode(popup.label, [popup.container], popup.trigger ? [popup.trigger] : [], root)];
  return SHELL_REGIONS.map((r) => ({ r, containers: r.find(root) }))
    .filter(({ containers }) => containers.length > 0)
    .map(({ r, containers }) => regionNode(r.label, containers, [], root))
    .filter((node) => node.children!().length > 0);
}

export interface ScanState {
  /** The ring is on and scanning, not waiting for a first press. */
  active: boolean;
  /** Where it is: "Dock", then "Dock, Tools"; the current node's name. */
  label: string;
  /** How many levels down from the top. */
  depth: number;
}

export interface ScannerOptions {
  mode(): ScanMode;
  intervalMs(): number;
  root?: ParentNode;
  /** Draws the ring over a box (null: hides it). */
  highlight?(box: Box | null, node: ScanNode | null): void;
  onState?(state: ScanState): void;
  announce?(text: string): void;
}

export interface Scanner {
  /** The switch that moves on (two switches). */
  next(): void;
  /** The switch that chooses. Starts scanning when it isn't. */
  select(): void;
  back(): void;
  /** Stops scanning; the next press starts it again. */
  exit(): void;
  /** Holds scanning still (a text field is being typed in): no ring, no moving. */
  pause(on: boolean): void;
  state(): ScanState;
  /** Ends it all. */
  destroy(): void;
}

const BACK: ScanNode = { label: "Back", kind: "back", box: () => backBox() };
const EXIT: ScanNode = { label: "Exit scanning", kind: "exit", box: () => exitBox() };

/** The Back and Exit scanning buttons of the scanning panel (src/ui/shell/ScanPanel.tsx), found by their markers. */
const panelButton = (which: "back" | "exit") => document.querySelector<HTMLElement>(`[data-scan-${which}]`);
const backBox = () => {
  const el = panelButton("back");
  return el ? boxOf(el) : null;
};
const exitBox = () => {
  const el = panelButton("exit");
  return el ? boxOf(el) : null;
};

export function createScanner(options: ScannerOptions): Scanner {
  const root = options.root ?? document;
  let active = false;
  let paused = false;
  /** The levels from the top: what each holds and where the ring is in it. */
  let stack: { nodes: ScanNode[]; index: number }[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;

  const top = () => stack.at(-1);
  const current = (): ScanNode | null => {
    const level = top();
    return level ? (level.nodes[level.index] ?? null) : null;
  };
  const state = (): ScanState => ({ active, label: current()?.label ?? "", depth: Math.max(0, stack.length - 1) });
  const withEnds = (nodes: ScanNode[], depth: number) => [...nodes, ...(depth > 0 ? [BACK] : []), EXIT];
  const rootLevel = () => ({ nodes: withEnds(buildScanTree(root), 0), index: 0 });

  const show = (spoken: boolean) => {
    const node = active && !paused ? current() : null;
    options.highlight?.(node ? node.box() : null, node);
    options.onState?.(state());
    if (spoken && node) options.announce?.(node.label);
  };

  const stopTimer = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };
  const startTimer = () => {
    stopTimer();
    if (!active || paused || options.mode() !== "one") return;
    timer = setTimeout(() => {
      timer = undefined;
      next();
    }, options.intervalMs());
  };

  /** Reads the level again: a menu may have opened or closed since. The ring keeps its place if it can. */
  const refresh = () => {
    if (stack.length === 1) {
      const fresh = rootLevel();
      const keep = stack[0]!.index;
      stack[0] = { nodes: fresh.nodes, index: Math.min(keep, fresh.nodes.length - 1) };
    }
  };

  function next() {
    if (!active) return select();
    if (paused) return;
    refresh();
    const level = top()!;
    level.index = (level.index + 1) % level.nodes.length;
    show(true);
    startTimer();
  }

  function select() {
    if (paused) return;
    if (!active) {
      active = true;
      stack = [rootLevel()];
      show(true);
      startTimer();
      return;
    }
    refresh();
    const node = current();
    if (!node) return;
    if (node.kind === "back") return back();
    if (node.kind === "exit") return exit();
    if (node.children) {
      const nodes = node.children();
      if (!nodes.length) return;
      stack.push({ nodes: withEnds(nodes, stack.length), index: 0 });
      show(true);
      startTimer();
      return;
    }
    // An item: press it, and start again from the top, where a menu it opened is now the only region.
    stopTimer();
    node.press?.();
    stack = [rootLevel()];
    show(true);
    startTimer();
  }

  function back() {
    if (!active || stack.length <= 1) return;
    stack.pop();
    show(true);
    startTimer();
  }

  function exit() {
    stopTimer();
    active = false;
    stack = [];
    show(false);
    options.announce?.("Scanning stopped. Press the switch to start again.");
  }

  return {
    next,
    select,
    back,
    exit,
    pause(on) {
      if (paused === on) return;
      paused = on;
      if (on) stopTimer();
      else startTimer();
      show(false);
    },
    state,
    destroy() {
      stopTimer();
      active = false;
      options.highlight?.(null, null);
    },
  };
}

/** The name of a key as a person says it: " " is Space. */
export function keyName(key: string): string {
  if (key === " ") return "Space";
  if (key.length === 1) return key.toUpperCase();
  return key.replace(/^Arrow/, "Arrow ");
}

/** Whether a key press is going into a text or math field, where scanning leaves the keys alone. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest("math-field,textarea,[contenteditable=true],[contenteditable=plaintext-only],[role=textbox]"))
    return true;
  if (target instanceof HTMLInputElement)
    return !["button", "checkbox", "radio", "range", "submit", "reset", "file", "color", "image"].includes(target.type);
  return false;
}
