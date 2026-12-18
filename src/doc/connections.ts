import { parseFunction } from "../math/functions";
import { displayName } from "./naming";
import { tableShape } from "./table";
import { LINKS_MAX, objectOf, type Graph, type Link, type Port, type WorkspaceDocument } from "./types";

/**
 * The links of a board (Track N, roadmap 2.22): which of the three kinds a pair of ports makes, the rules that
 * refuse any other pair (with the reason, said and shown), and what a link replaces. Pure; the commands
 * `connect` and `disconnect` (commands.ts) use it, and so does everything that draws, reads or describes links.
 *
 * The four links, and nothing else:
 * - `equation`: an equation to a graph (the graph draws it and follows it as it is typed);
 * - `fill`: a graph's function to a table column after the first (the function fills the column from the x values);
 * - `plot`: a table column after the first to a graph (the rows plot as points, the first column as x);
 * - `tiles`: an equation to a mat of algebra tiles (Track O: each follows the other, live);
 * - `row`: one row of a block of grid math to a graph (Track P: the row is the output, so the graph draws what the
 *   row says and follows it as the boxes change). The row is the port's `function`, as a graph's function is.
 */
export type LinkKind = "equation" | "fill" | "plot" | "tiles" | "row";

/** A port as text: the object, then `/function id` or `#column`. */
export function portKey(port: Port): string {
  return port.function !== undefined
    ? `${port.object}/${port.function}`
    : port.column !== undefined
      ? `${port.object}#${port.column}`
      : port.object;
}

/** A link's key in the document's `links`: both ends, so the same link made twice is one. */
export function linkKey(link: Link): string {
  return `${portKey(link.from)}>${portKey(link.to)}`;
}

export const linksOf = (doc: Pick<WorkspaceDocument, "links">): Link[] => Object.values(doc.links ?? {});

const samePort = (a: Port, b: Port) => portKey(a) === portKey(b);

/** Whether a graph function is a plain y = f(x): a table can be filled from one. */
function isPlainFunction(latex: string): boolean {
  const parsed = parseFunction(latex);
  return parsed.ok && parsed.kind === "y" && parsed.inequality === null;
}

export type LinkCheck =
  | { readonly ok: true; readonly kind: LinkKind; readonly replaces: readonly Link[] }
  | { readonly ok: false; readonly reason: string };

const no = (reason: string): LinkCheck => ({ ok: false, reason });

/**
 * Whether this link may be made, and which existing links it takes the place of: an equation is linked to one
 * graph, a column is filled from one function, and a column plots on one graph.
 */
export function checkLink(doc: WorkspaceDocument, link: Link): LinkCheck {
  const { from, to } = link;
  const source = objectOf(doc, from.object);
  const target = objectOf(doc, to.object);
  if (!source) return no(`There's no object “${from.object}” on the board.`);
  if (!target) return no(`There's no object “${to.object}” on the board.`);
  const existing = linksOf(doc);

  if ((source.type === "equation" || source.type === "system") && target.type === "graph") {
    const whole = source.type === "system" ? "A system" : "An equation";
    if (
      from.function !== undefined ||
      from.column !== undefined ||
      to.function !== undefined ||
      to.column !== undefined
    )
      return no(`${whole} joins a graph as a whole.`);
    if (target.display === "numberLine")
      return no(
        source.type === "system"
          ? "A number line can't show a system: a system follows a graph."
          : "A number line can't show an equation: an equation follows a graph.",
      );
    return {
      ok: true,
      kind: "equation",
      // Only another graph: the same equation may also be on a mat of tiles.
      replaces: existing.filter(
        (l) => samePort(l.from, from) && !samePort(l.to, to) && objectOf(doc, l.to.object)?.type === "graph",
      ),
    };
  }

  if (source.type === "gridMath" && target.type === "graph") {
    if (from.function === undefined || !source.gridRows.some((r) => r.id === from.function))
      return no("Choose one row of the grid math to show on a graph.");
    if (from.column !== undefined || to.function !== undefined || to.column !== undefined)
      return no("A row of boxes joins a graph as a whole.");
    if (target.display === "numberLine") return no("A number line can't show a row of boxes: a row follows a graph.");
    // One graph for a row; the row's own equation, though, may also be an equation object on another graph.
    return {
      ok: true,
      kind: "row",
      replaces: existing.filter(
        (l) => samePort(l.from, from) && !samePort(l.to, to) && objectOf(doc, l.to.object)?.type === "graph",
      ),
    };
  }

  if (source.type === "equation" && target.type === "tiles") {
    if (
      from.function !== undefined ||
      from.column !== undefined ||
      to.function !== undefined ||
      to.column !== undefined
    )
      return no("An equation joins a mat of tiles as a whole.");
    // One mat for an equation, one equation for a mat.
    return {
      ok: true,
      kind: "tiles",
      replaces: existing.filter(
        (l) =>
          !(samePort(l.from, from) && samePort(l.to, to)) &&
          ((samePort(l.from, from) && objectOf(doc, l.to.object)?.type === "tiles") || samePort(l.to, to)),
      ),
    };
  }

  if (source.type === "graph" && target.type === "table") {
    if (from.function === undefined || !source.functions.some((f) => f.id === from.function))
      return no("Choose one of the graph's functions to fill a table column.");
    if (source.display === "numberLine") return no("A number line has no function to fill a column from.");
    const fn = source.functions.find((f) => f.id === from.function)!;
    if (!isPlainFunction(fn.latex))
      return no("Only a plain y = f(x) function can fill a table column, not an inequality or a curve solved for x.");
    const columns = tableShape(target.cells).columns;
    if (to.column === undefined || !Number.isInteger(to.column) || to.column < 1 || to.column >= columns)
      return no(
        columns < 2
          ? "The table has no column after the first to fill."
          : "Choose a table column after the first: the first column holds the x values.",
      );
    return {
      ok: true,
      kind: "fill",
      replaces: existing.filter((l) => samePort(l.to, to) && !samePort(l.from, from)),
    };
  }

  if (source.type === "table" && target.type === "graph") {
    const columns = tableShape(source.cells).columns;
    if (from.column === undefined || !Number.isInteger(from.column) || from.column < 1 || from.column >= columns)
      return no("Choose a table column after the first to plot: the first column holds the x values.");
    if (target.display === "numberLine") return no("A number line can't plot a table's points.");
    if (to.function !== undefined || to.column !== undefined) return no("A table column plots on a graph as a whole.");
    return {
      ok: true,
      kind: "plot",
      replaces: existing.filter((l) => samePort(l.from, from) && !samePort(l.to, to)),
    };
  }

  const name = (type: string) => (type === "graph" ? "a graph" : `${/^[aeiou]/.test(type) ? "an" : "a"} ${type}`);
  if (source.type === "table" && target.type === "table") return no("A table can't link to another table.");
  if (source.type === "gridMath")
    return no(
      target.type === "gridMath"
        ? "A row of boxes can't link to another block."
        : `A row of boxes shows on a graph, not on ${name(target.type)}.`,
    );
  if (source.type === "system" && target.type === "tiles")
    return no("Tiles show one equation or expression, not a system.");
  if (source.type === "tiles" && target.type === "tiles") return no("A mat can't link to another mat.");
  if (target.type === "table" && (source.type === "equation" || source.type === "system"))
    return no(
      `A table column can be filled from a graph's function, not from ${source.type === "system" ? "a system" : "an equation"}.`,
    );
  return no(
    `Nothing links ${name(source.type)} to ${name(target.type)}: only an equation, a system or a row of grid math to a graph, an equation to a mat of tiles, a graph's function to a table column, and a table column to a graph.`,
  );
}

/** Whether `link` joins ports that are still there: both objects, the function, the column. */
export function linkHolds(doc: WorkspaceDocument, link: Link): boolean {
  const check = (port: Port): boolean => {
    const obj = objectOf(doc, port.object);
    if (!obj) return false;
    if (port.function !== undefined) {
      if (obj.type === "gridMath") return obj.gridRows.some((r) => r.id === port.function);
      return obj.type === "graph" && obj.functions.some((f) => f.id === port.function);
    }
    if (port.column !== undefined) return obj.type === "table" && port.column < tableShape(obj.cells).columns;
    return true;
  };
  return check(link.from) && check(link.to);
}

/**
 * The document without the links one of whose ends is gone (an object deleted, a function removed, a column
 * dropped), and the links that went. The same document when none did.
 */
export function dropBrokenLinks(doc: WorkspaceDocument): { doc: WorkspaceDocument; dropped: Link[] } {
  if (!doc.links) return { doc, dropped: [] };
  const kept: Record<string, Link> = {};
  const dropped: Link[] = [];
  for (const [key, link] of Object.entries(doc.links)) {
    if (linkHolds(doc, link)) kept[key] = link;
    else dropped.push(link);
  }
  if (dropped.length === 0) return { doc, dropped };
  const { links: _was, ...rest } = doc;
  return { doc: Object.keys(kept).length ? { ...rest, links: kept } : rest, dropped };
}

/** The document with this link added or taken away, and no `links` at all when none is left. */
export function withLink(doc: WorkspaceDocument, link: Link, present: boolean): WorkspaceDocument {
  const key = linkKey(link);
  const { links, ...rest } = doc;
  const next = { ...links };
  if (present) next[key] = link;
  else delete next[key];
  if (present && Object.keys(next).length > LINKS_MAX) throw new Error(`A board has at most ${LINKS_MAX} links.`);
  return Object.keys(next).length ? { ...rest, links: next } : (rest as WorkspaceDocument);
}

const isId = (value: unknown): value is string => typeof value === "string" && value !== "" && value.length <= 200;

function parsePort(value: unknown): Port | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const { object, function: fn, column } = value as Record<string, unknown>;
  if (!isId(object)) return null;
  if (fn !== undefined && !isId(fn)) return null;
  if (column !== undefined && !(typeof column === "number" && Number.isInteger(column) && column >= 0 && column < 1000))
    return null;
  if (fn !== undefined && column !== undefined) return null;
  return { object, ...(fn !== undefined ? { function: fn } : {}), ...(column !== undefined ? { column } : {}) };
}

/** A link as read from a file or a synced board: null if it isn't one (a bad link never stops a board opening). */
export function parseLink(value: unknown): Link | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const { from, to } = value as Record<string, unknown>;
  const [a, b] = [parsePort(from), parsePort(to)];
  return a && b ? { from: a, to: b } : null;
}

/**
 * The document with `links` set to these, keeping only the ones that are well formed, hold (both ends are
 * there), and are one of the three kinds. A board read from a file or from Yjs goes through this.
 */
export function withValidLinks(doc: WorkspaceDocument, candidates: Iterable<unknown>): WorkspaceDocument {
  const { links: _was, ...bare } = doc;
  let next: WorkspaceDocument = bare;
  let count = 0;
  for (const value of candidates) {
    const link = parseLink(value);
    if (!link || !linkHolds(doc, link) || !checkLink(doc, link).ok) continue;
    if (++count > LINKS_MAX) break;
    next = withLink(next, link, true);
  }
  return next;
}

/** A port in words: "Equation 1", "Graph 1, function 2", "Table 1, column y". */
export function portLabel(doc: WorkspaceDocument, port: Port): string {
  const obj = objectOf(doc, port.object);
  if (!obj) return port.object;
  const name = displayName(obj);
  if (port.function !== undefined && obj.type === "graph") {
    const n = obj.functions.findIndex((f) => f.id === port.function);
    return n < 0 ? name : `${name}, function ${n + 1}`;
  }
  if (port.function !== undefined && obj.type === "gridMath") {
    const n = obj.gridRows.findIndex((r) => r.id === port.function);
    return n < 0 ? name : `${name}, row ${n + 1}`;
  }
  if (port.column !== undefined && obj.type === "table") {
    const heading = obj.cells[0]?.[port.column]?.trim();
    return `${name}, column ${heading || port.column + 1}`;
  }
  return name;
}

/** A link in words, as said when it is made: "Table 1, column y: filled from Graph 1, function 2". */
export function describeLink(doc: WorkspaceDocument, link: Link): string {
  const [from, to] = [portLabel(doc, link.from), portLabel(doc, link.to)];
  const check = checkLink(doc, link);
  const kind = check.ok ? check.kind : null;
  return kind === "tiles"
    ? `${from}: shown as tiles on ${to}, and following them`
    : kind === "fill"
      ? `${to}: filled from ${from}`
      : kind === "plot"
        ? `${from}: plotted on ${to}`
        : `${from}: shown on ${to}`;
}

/** The id of the first of a graph's functions a table can be filled from (a plain y = f(x)), if it has one. */
export function firstPlainFunctionId(graph: Graph): string | undefined {
  if (graph.display === "numberLine") return undefined;
  return graph.functions.find((fn) => fn.latex.trim() && isPlainFunction(fn.latex))?.id;
}

const effective = new WeakMap<object, { links: WorkspaceDocument["links"]; result: Link[] }>();

/**
 * Every link that is in force: the board's stored `links`, and the links the older `graphLink` and `fillY` fields
 * stand for (a table linked to a graph plots its second column there; with `fillY` that column is filled from the
 * graph's first plain function; an equation linked to a graph is shown on it). A stored link wins over an older
 * field for the same column or equation, so a column filled from the graph's second function stays so. Boards
 * saved before attachment points keep working as they were; new links are stored ones.
 */
export function effectiveLinks(doc: WorkspaceDocument): Link[] {
  const cached = effective.get(doc.objects);
  if (cached && cached.links === doc.links) return cached.result;
  const stored = linksOf(doc);
  const result = [...stored];
  const hasFrom = (port: Port) => stored.some((l) => samePort(l.from, port));
  const hasTo = (port: Port) => stored.some((l) => samePort(l.to, port));
  for (const id of doc.order) {
    const obj = objectOf(doc, id);
    // A mat saved before Track O names its equation in a field of its own: that is this link.
    if (obj?.type === "tiles" && obj.equation !== undefined && objectOf(doc, obj.equation)?.type === "equation") {
      const to: Port = { object: obj.id };
      if (!hasTo(to)) result.push({ from: { object: obj.equation }, to });
      continue;
    }
    if (
      !obj ||
      (obj.type !== "table" && obj.type !== "equation" && obj.type !== "system") ||
      obj.graphLink === undefined
    )
      continue;
    const graph = objectOf(doc, obj.graphLink);
    if (graph?.type !== "graph") continue;
    if (obj.type === "equation" || obj.type === "system") {
      const from: Port = { object: obj.id };
      if (!hasFrom(from) && graph.display !== "numberLine") result.push({ from, to: { object: graph.id } });
      continue;
    }
    const column: Port = { object: obj.id, column: 1 };
    if (!hasFrom(column) && graph.display !== "numberLine") result.push({ from: column, to: { object: graph.id } });
    if (obj.fillY && !hasTo(column)) {
      const fn = firstPlainFunctionId(graph);
      if (fn !== undefined) result.push({ from: { object: graph.id, function: fn }, to: column });
    }
  }
  effective.set(doc.objects, { links: doc.links, result });
  return result;
}
