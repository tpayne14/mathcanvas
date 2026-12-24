/**
 * An assignment's content as the app edits it (step Q2b): its title, settings and questions with their keys. Edits are
 * kept as "this was, now it is this", so that the same edit can be made on top of what someone else saved, and two
 * different edits of one thing are both kept for the teacher to choose between. Nothing here is ever dropped silently.
 */
import { parseQuestions, parseSettings, type Key, type Question, type Settings } from "../../../../shared/questions";
import { deepEqual } from "../../../doc/equality";
import { newId } from "../../../doc/factories";

export interface Pair {
  question: Question;
  key?: Key;
}

export interface Content {
  title: string;
  settings: Settings;
  items: Record<string, Pair>;
  /** The order they are saved in: the board's reading order, then any with no box. */
  order: string[];
}

export type Change =
  | { kind: "question"; id: string; was: Pair | null; now: Pair | null }
  | { kind: "title"; was: string; now: string }
  | { kind: "setting"; field: keyof Settings; was: unknown; now: unknown };

/** Changed in two places: `content` holds one, this holds the other. */
export type Clash =
  | { kind: "question"; id: string; other: Pair }
  | { kind: "title"; other: string }
  | { kind: "setting"; field: keyof Settings; other: unknown };

export type Choice = "keep" | "other" | "both";

export const equal = (a: unknown, b: unknown): boolean => deepEqual(a, b);

export function contentFrom(body: {
  title: string;
  settings: Settings;
  questions: readonly Question[];
  keys: Readonly<Record<string, Key>>;
}): Content {
  return {
    title: body.title,
    settings: body.settings,
    items: Object.fromEntries(
      body.questions.map((question) => [
        question.id,
        { question, ...(body.keys[question.id] && { key: body.keys[question.id] }) },
      ]),
    ),
    order: body.questions.map((q) => q.id),
  };
}

const orderOf = (content: Content) => [
  ...content.order.filter((id) => Object.hasOwn(content.items, id)),
  ...Object.keys(content.items).filter((id) => !content.order.includes(id)),
];

/** As the server takes it. */
export function toServer(content: Content) {
  const all = orderOf(content).map((id) => content.items[id]!);
  return {
    title: content.title,
    settings: content.settings,
    questions: all.map((p) => p.question),
    keys: Object.fromEntries(all.flatMap((p) => (p.key ? [[p.question.id, p.key]] : []))),
  };
}

/** What was stored, checked as the server would check it; throws for anything else. */
export function checked(value: unknown): Content {
  const content = value as Content;
  if (typeof content.title !== "string") throw new Error("no title");
  const pairs = Object.values(content.items);
  const keys = Object.fromEntries(pairs.flatMap((p) => (p.key ? [[p.question.id, p.key]] : [])));
  const read = parseQuestions(
    content.order.filter((id) => Object.hasOwn(content.items, id)).map((id) => content.items[id]!.question),
    keys,
  );
  return {
    ...contentFrom({ title: content.title, settings: parseSettings(content.settings), ...read }),
  };
}

function withItem(content: Content, id: string, pair: Pair | null): Content {
  const { [id]: _was, ...rest } = content.items;
  if (!pair) return { ...content, items: rest, order: content.order.filter((other) => other !== id) };
  return {
    ...content,
    items: { ...rest, [id]: pair },
    order: content.order.includes(id) ? content.order : [...content.order, id],
  };
}

/** Makes one change on top of whatever is there now. */
export function apply(content: Content, change: Change): { content: Content; clash: Clash | null } {
  const same = { content, clash: null };
  if (change.kind === "question") {
    const current = content.items[change.id] ?? null;
    // As it was when the change was made, or already so.
    if (equal(current, change.was) || equal(current, change.now))
      return { content: withItem(content, change.id, change.now), clash: null };
    // Removed here, changed there: the change is kept, as it can be removed again.
    if (!change.now) return same;
    if (!current) return { content: withItem(content, change.id, change.now), clash: null };
    return { content, clash: { kind: "question", id: change.id, other: change.now } };
  }
  if (change.kind === "title") {
    if (content.title === change.was || content.title === change.now)
      return { content: { ...content, title: change.now }, clash: null };
    return { content, clash: { kind: "title", other: change.now } };
  }
  const current = content.settings[change.field];
  if (equal(current, change.was) || equal(current, change.now))
    return { content: { ...content, settings: { ...content.settings, [change.field]: change.now } }, clash: null };
  return { content, clash: { kind: "setting", field: change.field, other: change.now } };
}

/** What was changed going from `base` to `mine`. */
export function changes(base: Content, mine: Content): Change[] {
  const out: Change[] = [];
  if (base.title !== mine.title) out.push({ kind: "title", was: base.title, now: mine.title });
  for (const field of Object.keys(mine.settings) as (keyof Settings)[])
    if (!equal(base.settings[field], mine.settings[field]))
      out.push({ kind: "setting", field, was: base.settings[field], now: mine.settings[field] });
  for (const id of new Set([...orderOf(base), ...orderOf(mine)])) {
    const was = base.items[id] ?? null;
    const now = mine.items[id] ?? null;
    if (!equal(was, now)) out.push({ kind: "question", id, was, now });
  }
  return out;
}

/** My changes since `base`, made on top of what is saved now. */
export function rebase(base: Content, mine: Content, theirs: Content): { content: Content; clashes: Clash[] } {
  let content = theirs;
  const clashes: Clash[] = [];
  for (const change of changes(base, mine)) {
    const done = apply(content, change);
    content = done.content;
    if (done.clash) clashes.push(done.clash);
  }
  return { content, clashes };
}

/** Settles one clash. "both" (questions only) keeps the other as a question of its own. */
export function resolve(content: Content, clash: Clash, choice: Choice, makeId: () => string = newId): Content {
  if (choice === "keep") return content;
  if (clash.kind === "title") return { ...content, title: clash.other };
  if (clash.kind === "setting") return { ...content, settings: { ...content.settings, [clash.field]: clash.other } };
  if (choice === "other") return withItem(content, clash.id, clash.other);
  const id = makeId();
  return withItem(content, id, { ...clash.other, question: { ...clash.other.question, id } });
}
