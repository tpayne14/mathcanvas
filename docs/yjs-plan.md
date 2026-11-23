# Moving the document to Yjs (0.4)

**Written:** 23 November 2026. **Roadmap item:** 0.4, "Make the document syncable: move the command log and document to Yjs. Keep local saving through IndexedDB." Yjs is decided (roadmap, Decisions).

This is the plan for 0.4, then the build split into steps of one to two hours. Each step leaves the app working and tested. Nothing here syncs over the network, encrypts or handles keys: that's Phase 3 and 4, after the security review (`docs/security-design.md`, section 11).

## 1. Today

- **The document** (`src/doc/types.ts`): `WorkspaceDocument` is `{ schemaVersion: 1, objects, order }`. `objects` maps an id to a plain, immutable object (text, shape, freehand, equation, graph, geometry, picture, frame). `order` lists every id once, bottom first, and is also the outline's reading order. Ids come from `nanoid(12)` (`src/doc/factories.ts`).
- **Commands** (`src/doc/commands.ts`): every change is a `Command`: `add`, `delete`, `update` (a patch of top-level fields, plus `clear` to remove optional ones), `setOrder`, `replace` or `batch`. `applyCommand` is pure: it returns the new document and the inverse command. It keeps unchanged objects as the same references.
- **Undo** (`src/doc/store.ts`): a Zustand store holds `doc`, `selection`, `past` and `future` (each a `HistoryEntry` with the command, its inverse and a spoken label), `lastEvent` (spoken after do, undo and redo) and an in-memory `log` of recent commands. Undo applies the inverse. Edits with the same `coalesce` key less than 1.5 s apart merge into one step (sliders). History is capped at 200 steps. `discard` takes back the last step for good (`dropEmptyGeometry` in `src/doc/actions.ts` uses it, and checks `past.at(-1).command`). `load` replaces the document with no history.
- **Who calls it:** everything goes through `createActions` (`src/doc/actions.ts`), which calls `store.getState().execute`. The canvas turns Excalidraw edits into `applyChanges` (`diffScene` in `src/canvas/excalidraw/mapping.ts`), and redraws from `doc`, skipping objects whose reference hasn't changed (`ExcalidrawCanvas.tsx`, `push`). `App.tsx` reads `past` and `future` labels for the undo and redo buttons and speaks `lastEvent`.
- **Autosave** (`src/persistence/autosave.ts`): Dexie database `mathcanvas`, version 1, table `documents`, one row `current` holding the whole document as JSON. It saves 400 ms after a change, and on `pagehide` or when the page is hidden it also writes the document synchronously to localStorage (`mathcanvas-unsaved`), since IndexedDB can be cut off. On start, the newer of the two is validated and loaded; a row that fails validation is moved to `unreadable-<savedAt>`, not deleted. `App.tsx` starts autosave only after loading, so an empty board never overwrites saved work.
- **Files** (`src/persistence/file.ts`): export writes `{ format: "mathcanvas", schemaVersion: 1, exportedAt, document }` as plain JSON. Import parses, runs `validateDocument` and applies a `replace` command, so it can be undone.
- **Validation** (`src/doc/validate.ts`): `validateDocument` turns untrusted data into a clean document or throws `DocumentFormatError`. It fills defaults, recomputes derived fields (line sizes, constructed geometry points) and drops a `frameId` whose frame is missing. It's fuzzed (`validate.fuzz.test.ts`).

## 2. The Yjs shape

One `Y.Doc` per board:

| Y type                         | Holds                                                                                                 |
| ------------------------------ | ----------------------------------------------------------------------------------------------------- |
| `meta`: `Y.Map`                | `schemaVersion: 1`                                                                                    |
| `objects`: `Y.Map` of `Y.Map`s | One `Y.Map` per object, keyed by its id. Each top-level field is one key, holding a plain JSON value. |
| each object's `z` key          | Its place in the stacking order: a fractional index string (see below). Not a field of `DocObject`.   |

**Top-level fields are separate keys; everything under them is atomic JSON, replaced whole.** So one person moving a picture while another changes its color both land. Two people changing the same field: the last write wins, which Yjs settles the same way on every device. Moving a picture writes only `position`, never its large `src` again.

Nested lists (`points`, `functions`, `plotPoints`, `geoPoints`, `figures`, `solving`, `parameters`, number-line pieces) stay atomic JSON, not nested `Y.Array`s:

- Commands already replace these fields whole (`ObjectPatch`), so the write is a plain `set`. Nested Y types would need a diff for every patch.
- Their parts depend on each other (a polygon's `vertexIds` name points in `geoPoints`; a figure's marks are by corner index). Merging inside them could produce something no one wrote and validation rejects.
- One exception: a geometry's **`geoPoints` and `figures` are stored together under one key** (`geoContent`), because a figure must name points that exist, and `validateDocument` refuses a figure whose point is missing. Writing them as one value keeps them consistent under concurrent edits.
- If live class (Phase 4) shows that two people often edit the same list at once (say, both adding functions to one graph), that one field can become a `Y.Array` of JSON values later, without changing the rest.

**Order as a fractional index, not a `Y.Array`.** Each object holds a `z` string, and `order` is the ids sorted by `z`, then by id. Moving an object writes only its own `z`. A `Y.Array` of ids would need an object's id removed and re-inserted to move it, so two people moving the same object at once would leave it in the list twice, and a delete plus a concurrent move would leave an id with no object. With `z` there's no second list to fall out of step with `objects`. `setOrder` writes new keys only for the objects that moved (those outside the longest run that kept its order). Keys come from `fractional-indexing` (section 6). A missing or malformed `z` sorts last.

**Ids** stay `nanoid(12)`, made on the device. Two devices adding the same id at once is practically impossible; if it happens, Yjs keeps one, the same on every device.

**Reading back, and where validation sits.** The store keeps today's plain `doc`, so every view stays the same. It's rebuilt from the `Y.Doc` after each transaction, and only for objects that changed (`observeDeep` gives their ids), so unchanged objects keep their references and the canvas skips them as it does now. Every object read out of the `Y.Doc` goes through validation, so views never see unchecked data:

- `fromYDoc` reads each object's keys into a plain object (dropping `z`; unknown keys are ignored by validation), sorts by `z`, and checks each object with `validateObject` (exported from `validate.ts`; `validateDocument` uses it too), then resolves frames with the same `keepFramesThatExist`. An object that fails is left out and reported to a callback, not thrown, so one bad object can't stop a board opening. Only a `Y.Doc` whose `meta.schemaVersion` isn't 1 throws `DocumentFormatError`.
- **Encoding JSON values** (checked with Yjs 13.6.33): Yjs keeps `-0`, nested arrays and nested `undefined` as they were, in memory and through an encoded update, so values are stored as they are. A top-level field that is `undefined` is left out rather than stored as a key. **Text must be well formed:** Yjs encodes strings as UTF-8, so a lone surrogate (half an emoji, possible in an imported file) becomes U+FFFD in the update but stays as it was in the `Y.Doc` that wrote it, and the two copies would differ. `toYDoc` (and `writeDiff` in step 2) replace lone surrogates with U+FFFD in every string and key before writing (`wellFormed` in `src/doc/ydoc.ts`).
- **Files** are validated before they reach Yjs, as today, then applied as a `replace` command.
- **Storage** is applied to a scratch `Y.Doc` first, inside `try` (bad bytes make `Y.applyUpdate` throw), read back and validated. Only then is it applied to the store's `Y.Doc`. If anything fails, the rows are set aside, as today.
- **The network** (later) goes through the same gate. Note that a CRDT update can't be half-accepted: section 8 lists this as a question for Phase 4.

## 3. Commands and undo

**Commands stay the way everything changes the document.** `actions.ts`, the canvas, voice and keyboard don't change. In `execute`:

1. `applyCommand(doc, command)` runs as today. It still throws `CommandError` for impossible commands and reports no-ops, so those rules stay in one tested place.
2. If it changed something, `writeDiff(ydoc, before, after, localOrigin)` (`src/doc/ydiff.ts`) writes the difference in one `ydoc.transact`: objects whose reference changed get only their changed keys set (or deleted; a change to `geoPoints` or `figures` rewrites `geoContent`), new objects get a new `Y.Map`, removed ones are deleted, and moved ones get a new `z`. Because `applyCommand` keeps references, this touches only what changed: an object with the same reference is skipped without a look, and a document that didn't change writes nothing, so no update is emitted.
   - **Stacking order:** `writeDiff` reads each object's current `z` from the `Y.Doc` (not recomputed) in the new order, keeps the longest run of them that's already strictly increasing (patience sorting, O(n log n)), and gives each gap between two kept keys fresh keys between them (`generateNKeysBetween`). New objects and any with a missing or malformed `z` are in the gaps. That's the fewest keys any write could change: an object outside an increasing run has to get a new key. So a single move writes one key, deleting writes none, and a whole new order writes one key per object outside the longest run that kept its order. Two objects with equal keys (possible only after concurrent edits) can't both be kept, so writing an order always leaves every key distinct.
   - **Key length:** after 1,000 random single moves on a 30-object board the longest key was 6 characters. Keys grow only when moves keep landing in the same gap: 1,000 moves all to just above the bottom object made a 169-character key (about one character per six moves). That's harmless (a few hundred bytes), but compaction (step 6) should re-key every object evenly (as `toYDoc` does) when the longest key passes, say, 50 characters, written with the compacted state so it isn't a burst of updates.
3. The store's `doc` is then rebuilt from the `Y.Doc` (section 2), which also proves the write.

One command is one transaction, so it is one Yjs update and one undo step.

**Undo with `Y.UndoManager`** on `objects`, with `trackedOrigins: new Set([localOrigin])`. `localOrigin` is an object each store makes, so a person undoes only their own changes. Changes from storage, from loading and (later) from other people use other origins and aren't recorded. By default the UndoManager never overwrites a field someone else changed after you, which is what a class needs.

- **One command, one step:** call `undoManager.stopCapturing()` before each transaction. For coalescing, skip that call when the last step has the same `coalesce` key, was less than `COALESCE_MS` ago, and nothing can be redone: the same rule as today, kept in `store.ts`. The UndoManager's own `captureTimeout` is set high so it never merges by itself.
- **Labels and selection:** each stack item's `meta` holds the label, the coalesce key, the time and the command (`stack-item-added` and `stack-item-updated` events). Undo and redo speak the label from there.
- **The store's API stays.** `execute`, `undo`, `redo`, `discard`, `select` and `load` keep their signatures. `past` and `future` become `HistoryEntry` lists kept in step with the UndoManager's stacks (label, coalesce, time, command; `inverse` goes). `discard` is `undo()` then `undoManager.clear(false, true)`. `load` applies with its own origin and clears both stacks. The cap of 200 drops the oldest stack item. `lastEvent` and `log` stay as they are.
- `applyCommand`'s inverse is no longer needed for undo. It stays for now (its tests are good), and can go once nothing uses it.

## 4. Saving locally

**Recommended: keep Dexie, and store Yjs updates in it. Don't add y-indexeddb.**

- **Encrypting local copies later.** Once classes exist, local copies of class work are encrypted with the device's storage key (`docs/security-design.md`, section 8, item 5). With our own table, each row's bytes can be encrypted on the way in. y-indexeddb writes plain rows to its own database with no hook for that, so we'd have to fork it.
- **Today's guarantees stay:** validate before adopting, set aside what can't be read, and the synchronous localStorage backup on `pagehide`. y-indexeddb applies stored updates straight into the live `Y.Doc` and has neither.
- **One database and one migration path** (Dexie `version(2)`), tested with `fake-indexeddb` as today. Dexie is already a dependency.
- y-indexeddb's last release is 9.0.12 (November 2023). Its core is about 200 lines; ours will be about the same.

**The shape:** Dexie version 2 adds a table `updates: "++seq, board"`. Each row is `{ seq, board: "current", bytes: Uint8Array, savedAt }`. The `documents` table stays, for migration (section 5).

- **Saving:** the store's `Y.Doc` emits an update per transaction. Autosave collects them for 400 ms (as today), merges them with `Y.mergeUpdates` and appends one row. Updates from storage itself aren't written back.
- **Page hide:** the pending merged update is written to localStorage (`mathcanvas-unsaved-updates`, base64) synchronously, as today. On start it's applied with the rest and then removed. Yjs updates can be applied twice with no effect, so there's no "which is newer" check.
- **Loading:** read every row for the board in `seq` order, plus the backup, apply them to a scratch `Y.Doc`, validate (section 2), then apply to the store's `Y.Doc` with a storage origin. The store's `Y.Doc` must take in the stored state itself, not a copy rebuilt from JSON, so that later updates from other devices refer to the same Yjs items.
- **Compaction:** after a good load, and whenever a board has more than 100 rows, replace its rows with one: `Y.encodeStateAsUpdate` of the loaded state, written in the same read-write Dexie transaction that deletes the old rows, so another tab can't slip a row in between. `Y.Doc` keeps its default `gc: true`, so deleted content (an old picture's data) is dropped from the compacted row. Section 8 notes what this means for replay.
- Two tabs on the same board both append rows, and their changes merge on the next load. That's already better than today, where the last tab to save wins. Live updates between tabs (a `BroadcastChannel`) aren't in this item.

## 5. Opening today's boards

- **Saved in this browser:** on start, if the board has no `updates` rows, run today's `loadSavedDocument` logic on `documents.current` and the old `mathcanvas-unsaved` backup: newest wins, validated, set aside if unreadable. A good document is written into the store's `Y.Doc` with `toYDoc` (a migration origin, not undoable) and saved as the first `updates` row. The old row is left where it is; it's read only while there are no `updates` rows, so migration runs once. Adding a table in Dexie `version(2)` keeps existing tables.
- **`main` keeps working:** `main` is the test link and still reads version 1. Preview links are other origins with their own storage, so the two never meet. When the redesign is merged into `main`, students' boards migrate on first open.
- **Exported files** stay plain JSON in today's format, so files made before and after the change open in both. Export reads the store's plain `doc` (`serializeDocument`, unchanged). Import stays `parseDocumentFile` → `validateDocument` → a `replace` command, undoable. No Yjs bytes ever go into a file.

## 6. Dependencies

Checked with `npm view` on 23 November 2026. Sizes are a minified, gzipped browser bundle built with esbuild.

| Package               | Version (pinned) | License | Size                         | Depends on                                             |
| --------------------- | ---------------- | ------- | ---------------------------- | ------------------------------------------------------ |
| `yjs`                 | 13.6.33 (latest) | MIT     | about 24 KB (80 KB minified) | `lib0` 0.2.120 (MIT), then `isomorphic.js` 0.2.5 (MIT) |
| `fractional-indexing` | 4.0.0            | CC0-1.0 | about 1.5 KB                 | nothing                                                |

- Both licenses fit AGPL-3.0-or-later (MIT is permissive; CC0 is a public-domain dedication).
- Neither is a security or cryptography library. Yjs reaches Web Crypto only through `lib0/random`, for `crypto.getRandomValues` to pick random client and document ids. It encrypts nothing and touches no keys.
- `yjs` 14 is in beta (`14.0.0-16`). Stay on 13.6 until 14 is released and has settled.
- **Asking the owner?** `yjs` isn't small, but the owner already decided Yjs, and it does a routine job here: no cryptography, no security role, a fitting license. So it's added without asking, under that decision. `fractional-indexing` is small and routine. Not added: `y-indexeddb` (section 4) and `y-protocols` (network sync, Phase 4).

## 7. Not in this item

- **Network sync, presence, live class** (Phase 3 and 4). The shape leaves room: everything that leaves a device is a Yjs update, which is opaque bytes. Later each update is encrypted with its record's key and signed by its device before it leaves (`docs/security-design.md`, section 5, Records), and the server stores and relays only ciphertext. Nothing in the Y shape has to change for that.
- **Encryption and keys:** none. Local rows stay unencrypted, as today, until classes exist.
- **Presence and cursors:** these are not document state and would use an awareness channel, not the `Y.Doc`.
- **Several boards in one browser:** rows already carry a `board` id, so it's ready for that, but the app keeps one board for now.

## 8. Risks and open questions

None of these changes a Decision. Two will need answers in later phases:

1. **Replay (3.7) needs history that compaction drops.** The roadmap says replay comes "from the command log", and the security design says replay relies on signed Yjs updates. Compacting with `gc: true` keeps only the current state. Options when 3.7 is designed: keep the signed updates (they'll be on the server, encrypted, for class work), or keep a separate replay log. Nothing is lost now that we'd need for that: today's `log` is in memory only.
2. **Rejecting a bad update from someone else** (Phase 4). A Yjs update can't be partly accepted, and later updates can build on it. Validating every object as it's read keeps bad data out of the views, but deciding what to do with an update that fails (drop it, or set its object aside) is part of the Phase 4 design. It goes with the security design's signing and size caps.
3. **Undo after someone else's change** works per field: if a classmate recolored a shape after you moved it, your undo moves it back and keeps their color. Undoing an add deletes the object even if others edited it since. That suits a class, but it's worth testing with teachers in Phase 4.
4. **Size and speed:** a long session writes many small rows; compaction keeps that bounded. Rebuilding only changed objects keeps the canvas as fast as today. Step 3 measures it on a large board.
5. **Doing this before the new canvas (1.0)** is the roadmap's order ("Doing it before the UI rewrite avoids doing it twice"). The work sits under `src/doc` and `src/persistence`, so it doesn't depend on D1 on the board.

## 9. Build steps

Each step ends with `npm run check` passing (lint, format, types, unit and end-to-end tests).

1. **Add `yjs` and the bridge.** Pin `yjs@13.6.33` and `fractional-indexing@4.0.0`. Add `src/doc/ydoc.ts` with `toYDoc(doc)` and `fromYDoc(ydoc)` (section 2), and export `validateObject` from `validate.ts`. Nothing uses them yet. **Tests:** fast-check round-trips any valid document (the fuzz test's sample objects and random variations) through `toYDoc` → encode → decode → `fromYDoc`, unchanged; a `Y.Doc` with junk values, missing or bad `z`, or unknown keys reads back as a clean document, with any object that fails validation left out and reported; only a `Y.Doc` that isn't a version 1 board throws `DocumentFormatError`. **Done** 23 November 2026: `src/doc/ydoc.ts`, tests in `src/doc/ydoc.test.ts`, random valid documents in `src/test/documents.ts`.
2. **Write commands into a `Y.Doc`, alongside.** Add `writeDiff(ydoc, before, after)` and `setOrder` keys that move only what moved. **Tests:** for random valid documents and random commands, `fromYDoc` after `writeDiff` equals `applyCommand`'s result; a move changes one `z`; moving a picture's position doesn't rewrite `src` (update size checked). The store isn't changed yet. **Done** 23 November 2026: `writeDiff` and `orderKeys` in `src/doc/ydiff.ts`, tests in `src/doc/ydiff.test.ts`, random valid commands (add, delete, update with `clear`, single moves and permutations, replace, batch) in `src/test/commands.ts` for step 3 to reuse. Also tested: an unchanged document emits no update; two copies editing different fields of one object both land; key length over 1,000 moves (section 3). `patchable` is now exported from `commands.ts` for the command generators.
3. **The store runs on the `Y.Doc`.** `execute` writes through `writeDiff`; `doc` is rebuilt from the `Y.Doc` for changed objects only; undo and redo use `Y.UndoManager` (section 3); `past` and `future` follow its stacks. **Tests:** every existing `store.test.ts`, `commands.test.ts` and action test passes unchanged, apart from `inverse` (coalescing, the 200-step cap, `discard`, `load`); unchanged objects keep their references; a 500-object board's edit time is measured against today's. All end-to-end tests pass.
4. **Undo is per person.** **Tests:** two `Y.Doc`s exchanging updates in a unit test: each undoes only its own changes; concurrent edits to different fields both land; same field converges on both; concurrent moves of one object never duplicate it in `order`; a frame deleted while something is put in it leaves that thing in no frame. No app change.
5. **Save updates through Dexie.** Dexie `version(2)` with the `updates` table; autosave appends merged updates; loading goes through the scratch `Y.Doc` and validation; unreadable rows are set aside. **Tests:** `persistence.test.ts` for save and load, a page closed before IndexedDB finishes (the localStorage backup), bad bytes set aside, two stores appending to one board and merging on load; the end-to-end reload test.
6. **Migrate today's saved boards, and compact.** First load moves `documents.current` (or the old backup) into Yjs once; compaction after load and past 100 rows, in one transaction. **Tests:** a version 1 database made with today's code opens with the same board and an empty undo history; a version 1 row that doesn't validate is set aside as today; compaction keeps the board the same and leaves one row; deleted pictures are gone from the compacted bytes. End-to-end: export, import and reload still round-trip.
7. **Tidy up and record it.** Remove what nothing uses (the old single-row save path once migration covers it, `inverse` if unused), update `docs/security-design.md` section 5 if anything changed, mark 0.4 Done in the roadmap and on the teacher page, and republish the teacher page.
