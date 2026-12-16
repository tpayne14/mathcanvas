/**
 * F6 regions (owner list 16 December 2026, item 21): F6 moves the focus from the board to the tool dock, the
 * command box, the top bar and the open panels, and round again; Shift + F6 goes the other way, as in desktop
 * apps. Saying "go to the toolbar" does the same for one region. `targets` are tried in turn and the first
 * visible one gets the focus; a closed panel is skipped (its button is in the top bar).
 */
export type RegionId = "board" | "toolbar" | "commands" | "topBar" | "list" | "details";

interface Region {
  id: RegionId;
  /** What it is called to a screen reader and in the voice command's reply. */
  name: string;
  /** The focus is "in" this region when it is inside the container. The first region that matches wins. */
  container: string;
  targets: string[];
}

/** In the order F6 visits them. The command box comes before the top bar it sits in, so it matches first. */
export const REGIONS: readonly Region[] = [
  { id: "board", name: "the board", container: "#canvas-region", targets: ["#canvas-region .mc-board"] },
  {
    id: "toolbar",
    name: "the toolbar",
    container: 'nav[aria-label="Tools"]',
    targets: ['nav[aria-label="Tools"] button[aria-pressed="true"]', 'nav[aria-label="Tools"] button'],
  },
  {
    id: "commands",
    name: "the command box",
    container: '[data-testid="command-field"]',
    targets: ['[data-testid="command-field"] input', '[data-testid="command-field"] button'],
  },
  {
    id: "topBar",
    name: "the top bar",
    container: 'header, [data-canvas-bar="top"]',
    targets: ["header button:not([aria-disabled])", '[data-canvas-bar="top"] button:not([aria-disabled])'],
  },
  {
    id: "list",
    name: "the list",
    container: "#outline-region",
    targets: ['#outline [tabindex="0"]', "#outline-heading"],
  },
  {
    id: "details",
    name: "the details",
    container: "#details-region",
    targets: ["#details-region textarea, #details-region input", "#details-heading"],
  },
];

const visible = (el: HTMLElement | null): el is HTMLElement => Boolean(el && el.getClientRects().length);

function focusRegionAt(region: Region): boolean {
  const el = region.targets.map((t) => document.querySelector<HTMLElement>(t)).find(visible);
  if (!el) return false;
  if (!el.hasAttribute("tabindex") && !el.matches("button, input, textarea, select, a")) el.tabIndex = -1;
  el.focus();
  return true;
}

/** The index of the region the focus is in, or -1. */
export function currentRegion(active: Element | null = document.activeElement): number {
  return REGIONS.findIndex((r) => active?.closest(r.container));
}

/** F6 (or Shift + F6): the next visible region after the one the focus is in. Returns its name, or null. */
export function cycleRegion(backwards: boolean): string | null {
  const current = currentRegion();
  for (let step = 1; step <= REGIONS.length; step++) {
    const index = (current + (backwards ? -step : step) + REGIONS.length * 2) % REGIONS.length;
    const region = REGIONS[index]!;
    if (focusRegionAt(region)) return region.name;
  }
  return null;
}

/** "Go to the toolbar": the focus goes to one region. Returns its name, or null when it isn't on the screen. */
export function focusRegion(id: RegionId): string | null {
  const region = REGIONS.find((r) => r.id === id)!;
  return focusRegionAt(region) ? region.name : null;
}

/** A region's name with a capital, for a reply that starts with it ("The toolbar"). */
export function regionName(id: RegionId): string {
  const name = REGIONS.find((r) => r.id === id)!.name;
  return name.charAt(0).toUpperCase() + name.slice(1);
}
