import type { Page } from "@playwright/test";

/**
 * Where each key of the big math keyboard is: the tab it is on and the scan group (row) it is in, by the name a scan
 * reads. A switch or dwell test chooses a key by name and this works out whether the ring must first go to another tab.
 */
export type KeyboardTab = "abc" | "num" | "math";
export interface KeyPlace {
  tab: KeyboardTab;
  group: RegExp;
}

const NUM = {
  ops: /^Operations, 7 8 9/,
  cmp: /^Comparing, 4 5 6/,
  tpl: /^Templates, 1 2 3/,
  let: /^Letters, 0 point equals/,
};
const MATH = {
  structures: /^Structures/,
  cmp: /^Comparing and joining/,
  letters: /^Letters and cases/,
  editing: /^Editing/,
};

const place = (tab: KeyboardTab, group: RegExp, ...names: string[]): [string, KeyPlace][] =>
  names.map((n) => [n, { tab, group }]);

const PLACES: [string, KeyPlace][] = [
  ...place("num", NUM.ops, "7", "8", "9", "Plus", "Minus", "Times", "Divided by", "Delete"),
  ...place(
    "num",
    NUM.cmp,
    "4",
    "5",
    "6",
    "Less than",
    "Greater than",
    "Less than or equal to",
    "Greater than or equal to",
    "Left",
    "Right",
    "Clear all",
  ),
  ...place("num", NUM.tpl, "1", "2", "3", "a/b fraction", "xⁿ exponent", "Square root", "Parentheses", "Enter"),
  ...place("num", NUM.let, "x", "y", "π pi", "Comma", "0", "Decimal point", "Equals", "Space"),
  ...place("math", MATH.structures, "a/b fraction", "xⁿ exponent", "Square root", "Parentheses", "|x| absolute value"),
  ...place(
    "math",
    MATH.cmp,
    "Less than",
    "Less than or equal to",
    "Equals",
    "Greater than or equal to",
    "Greater than",
    "Not equal to",
    "And",
    "Or",
  ),
  ...place("math", MATH.letters, "x", "y", "a", "b", "n", "π pi", "{ cases piecewise"),
  ...place("math", MATH.editing, "Left", "Right", "Delete", "Clear all", "Enter", "Space"),
];

/** Every place a key is, in the order of preference (the 123 tab first, which is the one the keyboard opens on). */
export function placesOf(name: string): KeyPlace[] {
  return PLACES.filter(([n]) => n === name).map(([, p]) => p);
}

export const TAB_GROUP = /^Keyboard tabs/;
export const TAB_KEY: Record<KeyboardTab, string> = {
  abc: "ABC letters tab",
  num: "123 numbers tab",
  math: "Math tab",
};
const TAB_OF_NAME: Record<string, KeyboardTab> = { "Letters tab": "abc", "Numbers tab": "num", "Math tab": "math" };

/** The tab that is open now. */
export async function openTab(page: Page): Promise<KeyboardTab> {
  const name = await page
    .locator('[data-big-keyboard] [data-big-key$=" tab"][aria-pressed="true"]')
    .first()
    .getAttribute("data-big-key");
  return TAB_OF_NAME[name ?? ""] ?? "num";
}

/**
 * Chooses a key by name with whatever `choose(group, name)` does (one scan to the keyboard, its group, then the key):
 * first the tab it is on, when that is not the one open.
 */
export async function chooseKeyByName(
  page: Page,
  choose: (group: RegExp, name: string) => Promise<void>,
  name: string,
): Promise<void> {
  const places = placesOf(name);
  if (!places.length) throw new Error(`No key named ${name} in a tab`);
  const now = await openTab(page);
  const here = places.find((p) => p.tab === now);
  if (here) return choose(here.group, name);
  const there = places[0]!;
  await choose(TAB_GROUP, TAB_KEY[there.tab]);
  return choose(there.group, name);
}
