/**
 * Saving an assignment with its version, and taking in what was saved elsewhere. A save that finds a newer version makes
 * this device's changes again on top of it (content.ts, `rebase`) and saves that; where both changed the same thing,
 * nothing more is saved until the teacher has chosen.
 */
import { ApiFailure, failureOf, type Failure } from "../api";
import { contentFrom, equal, rebase, toServer, type Content } from "./content";
import { unsaved, type Meta, type Records, type Saved } from "./record";

export interface Fetched extends Meta {
  version: number;
  content: Content;
}

export interface Server {
  fetch(): Promise<Fetched>;
  /** Rejects with ApiFailure("conflict") when `version` isn't the newest. Resolves to the new version. */
  save(body: ReturnType<typeof toServer>, version: number): Promise<number>;
}

/** Sends not yet answered that are remembered. */
const SENT_KEPT = 5;

export type Outcome = "saved" | "clash" | Failure;

/** Takes in what the server has now. */
export function takeIn(records: Records, theirs: Fetched): Saved {
  const saved = records.read();
  if (!saved) {
    const { content, ...meta } = theirs;
    const fresh: Saved = { ...meta, base: content, mine: content, clashes: [] };
    records.write(fresh);
    return fresh;
  }
  if (theirs.version <= saved.version) return saved;
  // Our own save, whose answer never came: what was changed since is on top of it.
  const arrived = saved.sent?.find((content) => equal(toServer(content), toServer(theirs.content)));
  const base = arrived ?? saved.base;
  const merged = rebase(base, saved.mine, theirs.content);
  const next: Saved = {
    ...saved,
    version: theirs.version,
    base: theirs.content,
    mine: merged.content,
    clashes: [...saved.clashes, ...merged.clashes],
  };
  delete next.sent;
  records.write(next);
  return next;
}

/** Saves what has changed, until nothing has or something stops it. */
export async function save(records: Records, server: Server): Promise<Outcome> {
  // A few times round, for changes made while saving and others saving at once; the next change tries again.
  for (let tries = 0; tries < 5; tries++) {
    const saved = records.read();
    if (!saved) return "not_found";
    if (saved.clashes.length) return "clash";
    if (!unsaved(saved)) return "saved";
    const sending = saved.mine;
    records.write({ ...saved, sent: [...(saved.sent ?? []), sending].slice(-SENT_KEPT) });
    try {
      const version = await server.save(toServer(sending), saved.version);
      const now = records.read();
      // Another tab may have saved something newer meanwhile.
      if (now && version > now.version) {
        const next: Saved = { ...now, version, base: sending };
        delete next.sent;
        records.write(next);
      }
    } catch (caught) {
      if (failureOf(caught) !== "conflict") return failureOf(caught);
      try {
        takeIn(records, await server.fetch());
      } catch (failed) {
        return failureOf(failed);
      }
    }
  }
  const after = records.read();
  return after && !unsaved(after) ? "saved" : after?.clashes.length ? "clash" : "conflict";
}

/** The server's two answers about one assignment, from the same version of it. */
export async function consistent(
  fetchBody: () => Promise<
    Meta & {
      version: number;
      title: string;
      settings: Content["settings"];
      questions: Parameters<typeof contentFrom>[0]["questions"];
    }
  >,
  fetchKeys: (
    questions: Parameters<typeof contentFrom>[0]["questions"],
  ) => Promise<Parameters<typeof contentFrom>[0]["keys"]>,
): Promise<Fetched> {
  for (let tries = 0; tries < 3; tries++) {
    const body = await fetchBody();
    let keys: Awaited<ReturnType<typeof fetchKeys>>;
    try {
      keys = await fetchKeys(body.questions);
    } catch (caught) {
      // Changed between the two: the keys don't fit these questions.
      if (failureOf(caught) === "bad_response" && tries < 2) continue;
      throw caught;
    }
    if ((await fetchBody()).version !== body.version) continue;
    const { id, boardId, organizationId, version } = body;
    return { id, boardId, organizationId, version, content: contentFrom({ ...body, keys }) };
  }
  throw new ApiFailure("conflict");
}
