/**
 * The Details panel's sections (Track Q, Q6): the same sections in the same order for every object. A section that
 * doesn't apply to an object is left out, never moved. The name is also the key its open or closed state is
 * remembered under (settings.detailsSections), so the content section's key is "Content", not its title.
 */
import { canLink } from "../../doc/links";
import { typeName } from "../../doc/naming";
import { isLineKind, type DocObject } from "../../doc/types";

export type DetailsSectionId = "content" | "look" | "words" | "listen" | "links" | "position";

/** The order, always. */
export const DETAILS_SECTION_ORDER: readonly DetailsSectionId[] = [
  "content",
  "look",
  "words",
  "listen",
  "links",
  "position",
];

/** The titles, and whether each is open when the student hasn't chosen. The content's title is the type's word. */
export const DETAILS_SECTION_INFO: Record<Exclude<DetailsSectionId, "content">, { title: string; open: boolean }> = {
  look: { title: "Look", open: true },
  words: { title: "Words", open: false },
  listen: { title: "Listen and read", open: false },
  links: { title: "Links", open: false },
  position: { title: "Position", open: false },
};

/** The content section's title: the type's word ("Equation", "Graph", "Note", "Picture"). */
export function contentTitle(obj: DocObject): string {
  switch (obj.type) {
    case "note":
      return "Note";
    case "image":
      return "Picture";
    case "system":
      return "System";
    case "freehand":
      return obj.highlighter ? "Highlight" : "Drawing";
    default:
      return typeName(obj);
  }
}

/** What an object has, for working out which sections it gets. */
export interface DetailsFacts {
  /** Glossary words in its math. */
  hasWords: boolean;
  /** A graph that has something to hear. */
  hasSound: boolean;
  /** What is linked to this graph, in words (empty when nothing). */
  linked: string;
  /** The frames and the board are known (so the Frame choice can show). */
  hasDoc: boolean;
}

const NO_FACTS: DetailsFacts = { hasWords: false, hasSound: false, linked: "", hasDoc: false };

/** Which sections an object gets, in order. */
export function detailsSectionsFor(obj: DocObject, facts: Partial<DetailsFacts> = {}): DetailsSectionId[] {
  const f = { ...NO_FACTS, ...facts };
  const math = obj.type === "equation" || obj.type === "system";
  const has: Record<DetailsSectionId, boolean> = {
    content: !(
      obj.type === "freehand" ||
      obj.type === "gridMath" ||
      obj.type === "tiles" ||
      obj.type === "glossaryCard" ||
      obj.type === "sticker"
    ),
    look: !(obj.type === "image" || obj.type === "frame" || obj.type === "sticker"),
    words: math && f.hasWords,
    listen: math || (obj.type === "graph" && f.hasSound),
    links: canLink(obj) || f.linked !== "",
    position: true,
  };
  return DETAILS_SECTION_ORDER.filter((id) => has[id]);
}

/** Whether a shape is a line (its Position is a start point). */
export function startsAtPoint(obj: DocObject): boolean {
  return (obj.type === "shape" && isLineKind(obj.kind)) || obj.type === "freehand";
}

/**
 * A group inside a section, as a fieldset (it has a name for screen readers): a hairline above, no box. The
 * legend floats, so it sits in the flow like a caption rather than on the border; the next element clears it.
 */
export const GROUP =
  "m-0 flex min-w-0 flex-col gap-3 border-0 border-t border-solid border-line p-0 pt-4 first:border-t-0 first:pt-0 [&>legend+*]:clear-both [&>button]:self-start";

export const GROUP_TITLE = "float-start mb-1 w-full p-0 text-(length:--mc-text-sm) font-bold text-muted";
