/**
 * The Details drawer's sections (the Direction C design, the canvas's DetailsShape and DetailsGraph): full
 * width, split by a hairline, never boxed, each named by a small bold caption in `muted`.
 */

/** A section of the drawer: padding, a hairline under it. */
export const SECTION =
  "flex min-w-0 flex-col gap-3 border-0 border-b border-solid border-line px-5 py-4 [&>button]:self-start";

/** A section's caption. */
export const SECTION_TITLE = "m-0 text-(length:--mc-text-sm) font-bold text-muted";

/**
 * A group inside a section, as a fieldset (it has a name for screen readers): a hairline above, no box. The
 * legend floats, so it sits in the flow like a caption rather than on the border; the next element clears it.
 */
export const GROUP =
  "m-0 flex min-w-0 flex-col gap-3 border-0 border-t border-solid border-line p-0 pt-4 first:border-t-0 first:pt-0 [&>legend+*]:clear-both [&>button]:self-start";

export const GROUP_TITLE = "float-start mb-1 w-full p-0 text-(length:--mc-text-sm) font-bold text-muted";
