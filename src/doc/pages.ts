import { lockedView } from "./teacherLock";
import type { Command } from "./commands";
import { newId } from "./factories";
import { displayName, markWords } from "./naming";
import {
  type DocObject,
  type ObjectId,
  objectOf,
  type Page,
  pageName,
  pageOf,
  pagesOf,
  DEFAULT_PAGE_ID,
  type WorkspaceDocument,
} from "./types";

/**
 * Pages (roadmap 2.12, Track D step D1). The document holds every page's objects (each says which page it is
 * on, see `ObjectBase.page`); the page being looked at is the store's own view state. These helpers are the
 * document's side of that: which page is shown, what is on it, where a new object goes and what a page is
 * called aloud.
 */

/** The page shown: `wanted` if the board has it, else the first (another device may have deleted it). */
export function currentPageId(doc: Pick<WorkspaceDocument, "pages">, wanted?: ObjectId): ObjectId {
  const pages = pagesOf(doc);
  return pages.find((p) => p.id === wanted)?.id ?? pages[0]!.id;
}

/** The ids of what is on a page, in stacking order. */
export function pageObjectIds(doc: WorkspaceDocument, id: ObjectId): ObjectId[] {
  return doc.order.filter((o) => pageOf(doc, objectOf(doc, o)!) === id);
}

const views = new WeakMap<WorkspaceDocument, Map<ObjectId, WorkspaceDocument>>();

/**
 * The document as one page shows it: only that page's objects, in their stacking order, each the very same
 * object (so the canvas skips what didn't change). Everything the board draws, lists, scans, reads and finds
 * is read from this. A board with one page is its own view, so nothing changes there. Made once per document
 * and page.
 */
export function pageView(doc: WorkspaceDocument, wanted?: ObjectId): WorkspaceDocument {
  const pages = pagesOf(doc);
  if (pages.length === 1) return doc;
  const id = currentPageId(doc, wanted);
  let byPage = views.get(doc);
  if (!byPage) views.set(doc, (byPage = new Map()));
  const known = byPage.get(id);
  if (known) return known;
  const order = pageObjectIds(doc, id);
  const objects: Record<ObjectId, DocObject> = {};
  // defineProperty, so an id like "__proto__" is only ever an id.
  for (const o of order)
    Object.defineProperty(objects, o, { value: doc.objects[o], enumerable: true, writable: true, configurable: true });
  const view: WorkspaceDocument = { ...doc, objects, order };
  byPage.set(id, view);
  return view;
}

/** Whether any object of the document is on the background. */
export function hasBackground(doc: WorkspaceDocument): boolean {
  return doc.order.some((id) => doc.objects[id]?.onBackground);
}

const withoutBackground = new WeakMap<WorkspaceDocument, WorkspaceDocument>();
const onlyBackground = new WeakMap<WorkspaceDocument, WorkspaceDocument | null>();
const backgroundFirst = new WeakMap<WorkspaceDocument, WorkspaceDocument>();

function pick(doc: WorkspaceDocument, order: readonly ObjectId[]): WorkspaceDocument {
  const objects: Record<ObjectId, DocObject> = {};
  for (const id of order)
    Object.defineProperty(objects, id, {
      value: doc.objects[id],
      enumerable: true,
      writable: true,
      configurable: true,
    });
  return { ...doc, objects, order: [...order] };
}

/**
 * What a student can reach on a page: the page's objects without the background (Track D, step D2). With
 * `editing` on (a teacher has unlocked the background) it is all of them, the background first so it stays under
 * everything. A page with no background is its own view, so nothing changes there. Made once per document.
 * Everything the board selects, tabs through, scans, reads, lists and finds is read from this.
 */
export function liveView(page: WorkspaceDocument, editing = false): WorkspaceDocument {
  if (!hasBackground(page)) return page;
  const isBackground = (id: ObjectId) => Boolean(page.objects[id]?.onBackground);
  if (editing) {
    let known = backgroundFirst.get(page);
    if (!known) {
      known = pick(page, [...page.order.filter(isBackground), ...page.order.filter((id) => !isBackground(id))]);
      backgroundFirst.set(page, known);
    }
    return known;
  }
  let known = withoutBackground.get(page);
  if (!known) {
    known = pick(
      page,
      page.order.filter((id) => !isBackground(id)),
    );
    withoutBackground.set(page, known);
  }
  return known;
}

/** The page's background objects alone, bottom first; null when it has none. */
export function backdropOf(page: WorkspaceDocument): WorkspaceDocument | null {
  if (!hasBackground(page)) return null;
  let known = onlyBackground.get(page);
  if (known === undefined) {
    known = pick(
      page,
      page.order.filter((id) => page.objects[id]?.onBackground),
    );
    onlyBackground.set(page, known);
  }
  return known;
}

/**
 * What of another document drawn with the board (a student's work under a teacher's marks, the marks over the work)
 * is on `page`, its background first; null when there is nothing. `pages` says which pages there are.
 */
export function referenceOn(
  other: WorkspaceDocument,
  pages: Pick<WorkspaceDocument, "pages">,
  page: ObjectId,
): WorkspaceDocument | null {
  const here = other.order.filter((id) => pageOf(pages, other.objects[id]!) === page);
  return here.length ? liveView(pick(other, here), true) : null;
}

/**
 * Two documents drawn and not written, as one: `top` over `bottom` (a student's work and the help on it, or the help and
 * the marks over that). The pages of both are kept. Null when there is neither.
 */
export function mergeDocs(bottom: WorkspaceDocument | null, top: WorkspaceDocument | null): WorkspaceDocument | null {
  if (!bottom || !top) return bottom ?? top;
  const known = new Set((bottom.pages ?? []).map((p) => p.id));
  const pages = [...(bottom.pages ?? []), ...(top.pages ?? []).filter((p) => !known.has(p.id))];
  return {
    ...bottom,
    objects: { ...top.objects, ...bottom.objects },
    order: [...bottom.order, ...top.order.filter((id) => !Object.hasOwn(bottom.objects, id))],
    links: { ...top.links, ...bottom.links },
    ...(pages.length > 0 && { pages }),
  };
}

/** What is said for a teacher's help: "Your teacher's help: a note: 'Start with the 3'". */
export function helpSpeech(help: WorkspaceDocument, title = HELP_TITLE): string {
  return `${title}: ${help.order.map((id) => markWords(help.objects[id]!)).join(", ")}`;
}
export const HELP_TITLE = "Your teacher's help";

/** What is said for a teacher's marks: "Your teacher's marks: a pen mark, a note: 'Check line 2'". */
export function marksSpeech(marks: WorkspaceDocument): string {
  return `Your teacher's marks: ${marks.order.map((id) => markWords(marks.objects[id]!)).join(", ")}`;
}

/**
 * The background's things as it is told: what is inside a frame of it (a template's boxes and headings) is told by
 * the frame's own name, which says its structure, so only the frames and what is loose are listed.
 */
export function backgroundTopLevel(backdrop: WorkspaceDocument): ObjectId[] {
  return backdrop.order.filter((id) => {
    const frame = backdrop.objects[id]?.frameId;
    return !(frame && backdrop.objects[frame]);
  });
}

/**
 * What is said for the background: "Background: Graph paper, Worksheet". A picture that has been described (or a
 * worksheet's own words, which are kept as its description) is told with what it shows: "Worksheet p. 1: Solve…".
 */
export function backgroundSpeech(backdrop: WorkspaceDocument): string {
  return `Background: ${backgroundTopLevel(backdrop)
    .map((id) => {
      const o = backdrop.objects[id]!;
      const alt = o.type === "image" ? o.alt.trim() : "";
      return alt ? `${displayName(o)}: ${alt}` : displayName(o);
    })
    .join(", ")}`;
}

/** What a view reads from the store for the background. */
interface ShownBackground extends Shown {
  readonly editBackground: boolean;
  readonly teacherLock?: unknown;
}

/** The page being looked at as a student reaches it (see `liveView`). */
export function liveDoc(state: ShownBackground): WorkspaceDocument {
  const view = liveView(shownDoc(state), state.editBackground);
  return state.teacherLock ? lockedView(view) : view;
}

/** The background drawn under the page when it is locked; null when it has none or it is unlocked for editing. */
export function backdropDoc(state: ShownBackground): WorkspaceDocument | null {
  return state.editBackground ? null : backdropOf(shownDoc(state));
}

/**
 * The command with the page an object is added to written on each added object that has none: a new object
 * goes on the page being looked at. The default page is written as nothing (the form boards had before pages).
 */
export function stampPage(command: Command, page: ObjectId): Command {
  if (command.type === "batch") {
    const commands = command.commands.map((c) => stampPage(c, page));
    return commands.every((c, i) => c === command.commands[i]) ? command : { ...command, commands };
  }
  if (command.type !== "add" || page === DEFAULT_PAGE_ID) return command;
  if (command.entries.every((e) => e.object.page !== undefined)) return command;
  return {
    ...command,
    entries: command.entries.map((e) =>
      e.object.page === undefined ? { ...e, object: { ...e.object, page } as DocObject } : e,
    ),
  };
}

/**
 * The command with `byStudent` written on each added object that has none, when the person adding is a student
 * (Track E, step E3). A teacher's objects carry nothing, as every object did before.
 */
export function stampAuthor(command: Command, student: boolean): Command {
  if (!student) return command;
  if (command.type === "batch") {
    const commands = command.commands.map((c) => stampAuthor(c, student));
    return commands.every((c, i) => c === command.commands[i]) ? command : { ...command, commands };
  }
  if (command.type !== "add") return command;
  if (command.entries.every((e) => e.object.byStudent === true || e.object.onBackground === true)) return command;
  return {
    ...command,
    entries: command.entries.map((e) =>
      e.object.byStudent === true || e.object.onBackground === true
        ? e
        : { ...e, object: { ...e.object, byStudent: true } as DocObject },
    ),
  };
}

/** What a view reads from the store: the document and the page being looked at. */
interface Shown {
  readonly doc: WorkspaceDocument;
  readonly page: ObjectId;
}

/** The document as the page being looked at shows it (`pageView` of the store's `doc` and `page`). */
export function shownDoc(state: Shown): WorkspaceDocument {
  return pageView(state.doc, state.page);
}

/** The page being looked at, resolved to one the board has. */
export function shownPage(state: Shown): ObjectId {
  return currentPageId(state.doc, state.page);
}

/** A new, unnamed page with a fresh id. */
export function newPage(name = "", makeId: () => ObjectId = newId): Page {
  return { id: `page-${makeId()}`, name };
}

/** How many things are on a page, said: "3 things", "1 thing", "nothing". */
function thingsOn(n: number): string {
  return n === 0 ? "nothing on it" : n === 1 ? "1 thing" : `${n} things`;
}

/** "Page 2 of 4": where a page is among the board's. */
export function pagePlace(doc: Pick<WorkspaceDocument, "pages">, id: ObjectId): string {
  const pages = pagesOf(doc);
  return `Page ${
    Math.max(
      0,
      pages.findIndex((p) => p.id === id),
    ) + 1
  } of ${pages.length}`;
}

/**
 * What is said on arriving at a page, aloud and in the live region: "Page 2 of 4, 3 things", and with a name
 * "Warm-up, page 2 of 4, 3 things".
 */
export function pageAnnouncement(doc: WorkspaceDocument, id: ObjectId): string {
  const place = pagePlace(doc, id);
  const name = pagesOf(doc)
    .find((p) => p.id === id)
    ?.name.trim();
  const things = thingsOn(pageObjectIds(doc, id).filter((o) => !doc.objects[o]?.onBackground).length);
  return name ? `${name}, ${place.toLowerCase()}, ${things}` : `${place}, ${things}`;
}

/** The page's own name or its place, for a button or a list ("Warm-up", "Page 2"). */
export { pageName };

export type PageTarget = "next" | "previous" | "first" | "last" | number;

/** The page a spoken or typed move leads to from `from`: null if there is none (past the end, or no such number). */
export function pageTarget(doc: Pick<WorkspaceDocument, "pages">, from: ObjectId, target: PageTarget): Page | null {
  const pages = pagesOf(doc);
  const at = Math.max(
    0,
    pages.findIndex((p) => p.id === from),
  );
  if (target === "next") return pages[at + 1] ?? null;
  if (target === "previous") return pages[at - 1] ?? null;
  if (target === "first") return pages[0]!;
  if (target === "last") return pages[pages.length - 1]!;
  return Number.isInteger(target) ? (pages[target - 1] ?? null) : null;
}
