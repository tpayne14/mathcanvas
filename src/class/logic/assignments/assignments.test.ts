// An assignment's content on two devices with two tabs each (step Q2b): nothing a teacher saved is lost, however the
// edits, saves, lost answers and lost connections fall; where two changed the same thing, both are there to choose.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, type Question } from "../../../../shared/questions";
import { ApiFailure } from "../api";
import { apply, contentFrom, rebase, resolve, toServer, type Content, type Pair } from "./content";
import { clearSaved, kept, records, unsaved, type Records } from "./record";
import { save, takeIn, type Server } from "./save";

const question = (id: string, prompt: string): Question => ({ id, type: "open", prompt, points: null });
const pair = (id: string, prompt: string): Pair => ({ question: question(id, prompt) });
const content = (...pairs: Pair[]): Content =>
  contentFrom({ title: "Lines", settings: DEFAULT_SETTINGS, questions: pairs.map((p) => p.question), keys: {} });
const META = { id: "a1", boardId: "b1", organizationId: "o1" };

function memory(): Storage {
  const all: Record<string, string> = {};
  return new Proxy(all, {
    get: (target, name: string) =>
      name === "getItem"
        ? (key: string) => target[key] ?? null
        : name === "setItem"
          ? (key: string, value: string) => void (target[key] = value)
          : name === "removeItem"
            ? (key: string) => void delete target[key]
            : target[name],
  }) as unknown as Storage;
}

function fakeServer(start: Content) {
  const state = { content: start, version: 1, offline: false, lose: 0 };
  const server: Server = {
    async fetch() {
      if (state.offline) throw new ApiFailure("offline");
      return { ...META, version: state.version, content: structuredClone(state.content) };
    },
    async save(body, version) {
      if (state.offline) throw new ApiFailure("offline");
      if (version !== state.version) throw new ApiFailure("conflict");
      state.content = contentFrom(structuredClone(body));
      state.version++;
      if (state.lose > 0) {
        state.lose--;
        throw new ApiFailure("offline");
      }
      return state.version;
    },
  };
  return { state, server };
}

const prompts = (c: Content) => toServer(c).questions.map((q) => q.prompt);
const change = (rec: Records, id: string, was: Pair | null, now: Pair | null) =>
  rec.change({ kind: "question", id, was, now });

describe("one change on top of another", () => {
  const start = content(pair("question-q1", "one"), pair("question-q2", "two"));

  it("keeps both when the same question was changed twice, to choose between", () => {
    const mine = content(pair("question-q1", "mine"), pair("question-q2", "two"));
    const theirs = content(pair("question-q1", "theirs"), pair("question-q2", "two"));
    const { content: merged, clashes } = rebase(start, mine, theirs);
    expect(prompts(merged)).toEqual(["theirs", "two"]);
    expect(clashes).toHaveLength(1);
    expect(prompts(resolve(merged, clashes[0]!, "keep"))).toContain("theirs");
    expect(prompts(resolve(merged, clashes[0]!, "other"))).toContain("mine");
    expect(prompts(resolve(merged, clashes[0]!, "both")).sort()).toEqual(["mine", "theirs", "two"]);
  });

  it("merges changes to different things without asking", () => {
    const mine = content(pair("question-q1", "mine"), pair("question-q2", "two"));
    const theirs = content(pair("question-q1", "one"), pair("question-q2", "theirs"), pair("question-q3", "new"));
    const done = rebase(start, mine, theirs);
    expect(done.clashes).toEqual([]);
    expect(prompts(done.content)).toEqual(["mine", "theirs", "new"]);
  });

  it("keeps a change over a removal, whichever side removed", () => {
    const without = content(pair("question-q2", "two"));
    const changed = content(pair("question-q1", "changed"), pair("question-q2", "two"));
    expect(prompts(rebase(start, without, changed).content)).toContain("changed");
    expect(prompts(rebase(start, changed, without).content)).toContain("changed");
    // Removed, and nobody changed it: gone.
    expect(prompts(rebase(start, without, start).content)).toEqual(["two"]);
  });

  it("asks about a title or a setting changed two ways", () => {
    const mine = { ...start, title: "Mine", settings: { ...start.settings, tries: 2 } };
    const theirs = { ...start, title: "Theirs", settings: { ...start.settings, tries: 3 } };
    const { content: merged, clashes } = rebase(start, mine, theirs);
    expect(merged).toMatchObject({ title: "Theirs", settings: { tries: 3 } });
    expect(clashes.map((c) => c.kind)).toEqual(["title", "setting"]);
    expect(resolve(resolve(merged, clashes[0]!, "other"), clashes[1]!, "other")).toMatchObject({
      title: "Mine",
      settings: { tries: 2 },
    });
  });

  it("asks when a stale tab saves over another's change", () => {
    const done = apply(content(pair("question-q1", "newer")), {
      kind: "question",
      id: "question-q1",
      was: pair("question-q1", "one"),
      now: pair("question-q1", "from a stale tab"),
    });
    expect(prompts(done.content)).toEqual(["newer"]);
    expect(done.clash).toMatchObject({ kind: "question" });
  });
});

describe("kept on the device", () => {
  it("is found again after the page closes, and goes at sign-out only once saved", async () => {
    const storage = memory();
    const { state, server } = fakeServer(content(pair("question-q1", "one")));
    takeIn(records("tess", "a1", storage), await server.fetch());
    state.offline = true;
    change(
      records("tess", "a1", storage),
      "question-q1",
      pair("question-q1", "one"),
      pair("question-q1", "not saved yet"),
    );
    expect(await save(records("tess", "a1", storage), server)).toBe("offline");
    expect(kept("tess", storage)).toHaveLength(1);
    expect(kept("someone else", storage)).toEqual([]);
    clearSaved("tess", storage);
    expect(prompts(records("tess", "a1", storage).read()!.mine)).toEqual(["not saved yet"]);
    state.offline = false;
    expect(await save(records("tess", "a1", storage), server)).toBe("saved");
    clearSaved("tess", storage);
    expect(records("tess", "a1", storage).read()).toBeNull();
  });

  it("knows its own save again when the answer was lost, and asks nothing", async () => {
    const storage = memory();
    const { state, server } = fakeServer(content(pair("question-q1", "one")));
    const rec = records("tess", "a1", storage);
    takeIn(rec, await server.fetch());
    change(rec, "question-q1", pair("question-q1", "one"), pair("question-q1", "two"));
    state.lose = 1;
    expect(await save(rec, server)).toBe("offline");
    change(rec, "question-q1", pair("question-q1", "two"), pair("question-q1", "three"));
    expect(await save(rec, server)).toBe("saved");
    expect(rec.read()!.clashes).toEqual([]);
    expect(prompts(state.content)).toEqual(["three"]);
  });
});

const step = fc.record({
  what: fc.constantFrom("look", "edit", "edit", "edit", "remove", "save", "save", "offline", "lose"),
  tab: fc.nat(3),
  q: fc.nat(2),
});

describe("through anything", () => {
  it("loses nothing a teacher wrote and didn't themselves replace", async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(step, { minLength: 5, maxLength: 40 }), async (steps) => {
        const start = content(pair("question-q0", "m0"), pair("question-q1", "m1"), pair("question-q2", "m2"));
        const { state, server } = fakeServer(start);
        const devices = [memory(), memory()];
        const tabs = [];
        for (let t = 0; t < 4; t++) {
          const rec = records("tess", "a1", devices[t >> 1]!);
          takeIn(rec, await server.fetch());
          tabs.push({ rec, view: rec.read()!.mine });
        }
        const written = new Set(["m0", "m1", "m2"]);
        const replaced = new Set<string>();
        let n = 2;
        for (const { what, tab, q } of steps) {
          const { rec, view } = tabs[tab]!;
          const id = `question-q${q}`;
          const was = view.items[id] ?? null;
          if (what === "look") {
            if (!state.offline) takeIn(rec, await server.fetch());
            tabs[tab]!.view = rec.read()!.mine;
          } else if (what === "edit" || (what === "remove" && was)) {
            const now = what === "edit" ? pair(id, `m${++n}`) : null;
            change(rec, id, was, now);
            if (was) replaced.add(was.question.prompt);
            if (now) written.add(now.question.prompt);
            tabs[tab]!.view = { ...view, items: { ...view.items, ...(now && { [id]: now }) } };
            if (!now) delete tabs[tab]!.view.items[id];
          } else if (what === "save") await save(rec, server);
          else if (what === "offline") state.offline = !state.offline;
          else if (what === "lose") state.lose++;
        }
        state.offline = false;
        state.lose = 0;
        for (let round = 0; round < 6; round++) {
          for (const { rec } of tabs) {
            while (rec.read()!.clashes.length) rec.settle(0, "both");
            await save(rec, server);
          }
        }
        const there = new Set(prompts(state.content));
        for (const marker of written) if (!replaced.has(marker)) expect(there).toContain(marker);
        for (const { rec } of tabs) expect(unsaved(rec.read()!)).toBe(false);
        expect(state.content.title).toBe("Lines");
      }),
      { numRuns: 300 },
    );
  });
});
